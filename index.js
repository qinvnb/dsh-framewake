import { createReadStream } from 'node:fs';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, readFile, writeFile, rename, stat, open, unlink } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { runEarlyBoot } from './boot.js';
import { DEFAULT_WINDOW, validWindowSize, resizeDesktop } from './window-size.js';

export const name = 'dsh-framewake';
export const inject = ['webServer'];
export const BASE = '/framewake';
export const MAX_BYTES = 256 * 1024 * 1024;
const DEFAULTS = { version: 2, enabled: true, muted: true, fit: 'cover', volume: 0.7, durationSeconds: 0, library: [], selectedId: null, windowSize: DEFAULT_WINDOW };
const ID = /^[a-f0-9-]{36}\.(mp4|webm)$/;
const mime = id => id.endsWith('.webm') ? 'video/webm' : 'video/mp4';
const fileVersion = info => [info.dev, info.ino, info.size, info.mtimeNs, info.ctimeNs].join(':');
// Include directory changes so a file moved or restored outside the plugin
// refreshes the whole list. Playback and window preferences don't invalidate it.
const libraryRevision = (library, stamp) => stamp === null ? null
  : createHash('sha256').update(stamp).update(JSON.stringify(library)).digest('base64url');

class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
function send(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(payload));
}
const candidates = value => Array.isArray(value.library) ? value.library : value.media ? [value.media] : [];
const selection = value => Object.hasOwn(value, 'selectedId') ? value.selectedId : value.media?.id;
const validItem = item => typeof item?.id === 'string' && ID.test(item.id) && typeof item.name === 'string';
function playbackOptions(value) {
  return {
    enabled: typeof value.enabled === 'boolean' ? value.enabled : true,
    muted: typeof value.muted === 'boolean' ? value.muted : true,
    fit: ['contain', 'cover'].includes(value.fit) ? value.fit : 'cover',
    volume: Number.isFinite(value.volume) ? Math.max(0, Math.min(1, value.volume)) : 0.7,
    durationSeconds: Number.isInteger(value.durationSeconds) && value.durationSeconds >= 0 && value.durationSeconds <= 300 ? value.durationSeconds : 0,
  };
}
function normalise(value) {
  const seen = new Set();
  const library = candidates(value).filter(item => validItem(item) && !seen.has(item.id) && seen.add(item.id))
    .map(item => ({ id: item.id, name: item.name.slice(0, 180), bytes: Number(item.bytes) || 0 }));
  const selectedId = selection(value);
  return {
    version: 2,
    ...playbackOptions(value),
    windowSize: validWindowSize(value.windowSize) ? { ...value.windowSize } : { ...DEFAULT_WINDOW },
    library,
    selectedId: seen.has(selectedId) ? selectedId : null,
  };
}
// Both the injected script and the React fallback need only the selected video.
function startupConfig(value) {
  const options = playbackOptions(value);
  const id = selection(value);
  if (!options.enabled || !id || !candidates(value).some(item => item?.id === id && validItem(item))) return null;
  return { ...options, media: { url: `${BASE}/media/${id}` } };
}
export function parseRange(header, size) {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header);
  if (!match || (!match[1] && !match[2])) throw new RequestError(416, '无效的视频范围');
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] ? (match[2] ? Math.min(Number(match[2]), size - 1) : size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || start > end || start >= size) throw new RequestError(416, '视频范围超出文件大小');
  return { start, end };
}
export function validSignature(bytes, extension) {
  return extension === 'mp4' ? bytes.length >= 12 && bytes.toString('ascii', 4, 8) === 'ftyp'
    : bytes.length >= 4 && bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
}
export function createHandlers(directory, { maxBytes = MAX_BYTES, resize = resizeDesktop, windowSupported = process.platform === 'win32' } = {}) {
  const configPath = join(directory, 'settings.json');
  const videoDir = join(directory, 'videos');
  let mediaIndex;
  let mutation = Promise.resolve();
  let windowBusy = false;
  let windowResult = null;
  const serial = task => { const result = mutation.then(task); mutation = result.catch(() => {}); return result; };
  const readSettings = async () => {
    try { return JSON.parse(await readFile(configPath, 'utf8')) ?? DEFAULTS; }
    catch { return DEFAULTS; }
  };
  const config = async () => normalise(await readSettings());
  const save = async value => {
    await mkdir(directory, { recursive: true });
    const temporary = configPath + '.' + randomUUID() + '.tmp';
    try {
      await writeFile(temporary, JSON.stringify(value, null, 2), { mode: 0o600 });
      await rename(temporary, configPath);
      mediaIndex = null;
    } catch (error) { await unlink(temporary).catch(() => {}); throw error; }
  };
  const update = transform => serial(async () => {
    const current = await config();
    const value = transform(current);
    await save(value);
    return { value, previous: current.library };
  });
  const describe = async item => {
    const info = await stat(join(videoDir, item.id)).catch(() => null);
    return { ...item, available: Boolean(info?.isFile() && info.size), bytes: info?.size ?? item.bytes, url: `${BASE}/media/${item.id}`, mime: mime(item.id) };
  };
  const directoryStamp = async () => {
    try { return fileVersion(await stat(videoDir, { bigint: true })); }
    catch (error) { return error.code === 'ENOENT' ? 'absent' : null; }
  };
  const state = async (req, { value, previous, added, removedId, beforeUpload } = {}) => {
    const { library: items, ...settings } = value ?? await config();
    const stamp = await directoryStamp();
    const revision = libraryRevision(items, stamp);
    const result = { ...settings, libraryRevision: revision, maxBytes, windowSupported, windowResult };
    const known = req?.headers?.['x-framewake-library'];
    // An old client or a concurrent change in a second window needs a full list.
    const base = known && previous && previous !== items
      ? libraryRevision(previous, added ? beforeUpload : stamp) : revision;
    if (known && revision && known === base) {
      const selected = items.find(item => item.id === settings.selectedId);
      const clip = selected && await describe(selected);
      const appended = added && (added === selected ? clip : await describe(added));
      return { ...result, media: clip?.available ? clip : null, libraryDelta: { added: appended, removedId } };
    }
    // Keep large initial reads from filling the filesystem queue with thousands
    // of outstanding requests. Assign by index to preserve import order.
    const library = new Array(items.length);
    let cursor = 0;
    const worker = async () => {
      while (cursor < items.length) {
        const i = cursor++;
        library[i] = await describe(items[i]);
      }
    };
    await Promise.all(Array.from({ length: Math.min(16, items.length) }, worker));
    const media = library.find(item => item.id === settings.selectedId && item.available) || null;
    return { ...result, library, media };
  };
  const startup = async (req, res) => {
    if (req.method !== 'GET') return send(res, 405, { error: '不支持的操作' });
    const value = await readSettings();
    const playback = startupConfig(value);
    if (playback) {
      const info = await stat(join(videoDir, selection(value))).catch(() => null);
      if (info?.isFile() && info.size) return send(res, 200, playback);
    }
    send(res, 200, { enabled: false, media: null });
  };
  const settings = async (req, res) => {
    if (req.method === 'GET') return send(res, 200, await state());
    if (req.method !== 'PATCH') return send(res, 405, { error: '不支持的操作' });
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (Buffer.byteLength(text) > 4096) throw new RequestError(413, '设置内容太大');
    }
    let patch;
    try { patch = JSON.parse(text); } catch { throw new RequestError(400, '设置格式不正确'); }
    if (!patch || Array.isArray(patch) || typeof patch !== 'object') throw new RequestError(400, '设置格式不正确');
    for (const [key, value] of Object.entries(patch)) {
      if (!['enabled', 'muted', 'fit', 'volume', 'durationSeconds', 'selectedId', 'windowSize'].includes(key)
        || (['enabled', 'muted'].includes(key) && typeof value !== 'boolean')
        || (key === 'fit' && !['contain', 'cover'].includes(value))
        || (key === 'volume' && (!Number.isFinite(value) || value < 0 || value > 1))
        || (key === 'durationSeconds' && (!Number.isInteger(value) || value < 0 || value > 300))
        || (key === 'windowSize' && !validWindowSize(value))
        || (key === 'selectedId' && value !== null && (typeof value !== 'string' || !ID.test(value)))) throw new RequestError(400, '设置值不正确');
    }
    const saved = await update(current => {
      if (patch.selectedId && !current.library.some(item => item.id === patch.selectedId)) throw new RequestError(404, '这段视频不在素材库中');
      return { ...current, ...patch };
    });
    send(res, 200, await state(req, saved));
  };
  let uploading = false;
  const upload = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { error: '请使用上传操作' });
    if (uploading) throw new RequestError(409, '已有视频正在导入，请稍候');
    let filename;
    try { filename = decodeURIComponent(String(req.headers['x-video-name'] || '')); } catch { throw new RequestError(400, '视频名称无效'); }
    const extension = /\.(mp4|webm)$/i.exec(filename)?.[1]?.toLowerCase();
    if (!extension) throw new RequestError(415, '请选择 MP4 或 WebM 视频');
    const length = Number(req.headers['content-length']);
    if (Number.isFinite(length) && length > maxBytes) throw new RequestError(413, '视频不能超过 256 MB');
    const id = `${randomUUID()}.${extension}`;
    const temporary = join(videoDir, id + '.upload');
    const destination = join(videoDir, id);
    let handle;
    let renamed = false;
    let committed = false;
    uploading = true;
    try {
      // Creating the temporary upload changes the directory stamp itself.
      const beforeUpload = req.headers['x-framewake-library'] ? await directoryStamp() : undefined;
      await mkdir(videoDir, { recursive: true });
      handle = await open(temporary, 'wx', 0o600);
      let size = 0;
      let signature = Buffer.alloc(0);
      for await (const data of req) {
        const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
        size += chunk.length;
        if (size > maxBytes) throw new RequestError(413, '视频不能超过 256 MB');
        if (signature.length < 16) signature = Buffer.concat([signature, chunk.subarray(0, 16 - signature.length)]);
        await handle.writeFile(chunk);
      }
      await handle.close(); handle = null;
      if (!validSignature(signature, extension)) throw new RequestError(415, '文件内容不是有效的 MP4 或 WebM 视频');
      await rename(temporary, destination);
      renamed = true;
      const safeName = filename.split(/[\\/]/).at(-1).replace(/[\x00-\x1f]/g, '').slice(0, 180);
      const added = { id, name: safeName, bytes: size };
      const saved = await update(current => ({
        ...current, library: [...current.library, added], selectedId: current.selectedId || id,
      }));
      committed = true;
      send(res, 200, await state(req, { ...saved, added, beforeUpload }));
    } finally {
      if (handle) await handle.close().catch(() => {});
      if (!committed) await unlink(renamed ? destination : temporary).catch(() => {});
      uploading = false;
    }
  };
  const clear = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { error: '不支持的操作' });
    const saved = await update(current => ({ ...current, selectedId: null }));
    send(res, 200, await state(req, saved));
  };
  const remove = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { error: '不支持的操作' });
    let text = '';
    for await (const chunk of req) { text += chunk; if (Buffer.byteLength(text) > 1024) throw new RequestError(413, '请求太大'); }
    let id;
    try { id = JSON.parse(text).id; } catch { throw new RequestError(400, '视频编号无效'); }
    if (typeof id !== 'string' || !ID.test(id)) throw new RequestError(400, '视频编号无效');
    const saved = await update(current => {
      if (!current.library.some(item => item.id === id)) throw new RequestError(404, '视频不在素材库中');
      return { ...current, library: current.library.filter(item => item.id !== id), selectedId: current.selectedId === id ? null : current.selectedId };
    });
    send(res, 200, await state(req, { ...saved, removedId: id }));
  };
  // A video can trigger many HEAD and range requests. Reuse only the ID set
  // for the same settings file, including across overlapping reads. The files
  // themselves survive removal from the library, so never rely on a time limit.
  const hasMedia = async id => {
    try {
      const version = fileVersion(await stat(configPath, { bigint: true }));
      if (mediaIndex?.version !== version) {
        const ids = readFile(configPath, 'utf8').then(text => {
          const items = candidates(JSON.parse(text));
          return new Set(items.filter(validItem).map(item => item.id));
        });
        mediaIndex = { version, ids };
      }
      return (await mediaIndex.ids).has(id);
    } catch {
      mediaIndex = null;
      return false;
    }
  };
  const media = async (req, res) => {
    if (!['GET', 'HEAD'].includes(req.method)) return send(res, 405, { error: '不支持的操作' });
    const requested = String(req.url || '').split('?')[0].slice(`${BASE}/media/`.length);
    if (!ID.test(requested) || !await hasMedia(requested)) return send(res, 404, { error: '视频不存在' });
    const file = join(videoDir, requested);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile() || !info.size) return send(res, 404, { error: '视频不存在' });
    let range;
    try { range = parseRange(req.headers.range, info.size); }
    catch { res.writeHead(416, { 'Content-Range': `bytes */${info.size}` }); res.end(); return; }
    const headers = { 'Content-Type': mime(requested), 'Content-Length': range ? range.end - range.start + 1 : info.size, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
    if (range) headers['Content-Range'] = `bytes ${range.start}-${range.end}/${info.size}`;
    res.writeHead(range ? 206 : 200, headers);
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(file, range || {});
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  };
  const applyWindow = async ({ startup = false, isActive = () => true } = {}) => {
    if (startup && !windowSupported) return;
    if (!windowSupported) throw new RequestError(400, '此功能仅支持 Windows 桌面版');
    if (windowBusy) throw new RequestError(409, '正在调整窗口，请稍候');
    windowBusy = true;
    try {
      const { windowSize } = await readSettings();
      if (!isActive()) return;
      if (!validWindowSize(windowSize) || !windowSize.enabled) {
        if (startup) return;
        throw new RequestError(400, '请先启用自定义启动尺寸');
      }
      try { windowResult = await resize(windowSize); }
      catch (error) { windowResult = { ok: false, error: error.message }; throw new RequestError(400, error.message); }
      return windowResult;
    } finally { windowBusy = false; }
  };
  const windowApply = async (req, res) => {
    if (req.method !== 'POST') return send(res, 405, { error: '不支持的操作' });
    await applyWindow();
    send(res, 200, await state(req));
  };
  return { startup, settings, upload, clear, remove, media, state, applyWindow, windowApply };
}
export function guardRequest(ctx, req, peer) {
  try {
    // DSH 0.4 authenticates required routes before dispatch. Older hosts pass only req and res.
    if (peer !== undefined) {
      if (peer?.signal?.aborted !== false) return 401;
    } else {
      const connection = ctx.get('connection');
      if (typeof connection?.requestRejection !== 'function') return 503;
      const rejected = connection.requestRejection(req);
      if (rejected !== undefined) {
        return Number.isInteger(rejected) && rejected >= 400 && rejected <= 599 ? rejected : 503;
      }
    }
  } catch {
    return 503;
  }
  if (['GET', 'HEAD'].includes(req.method)) return;
  if (req.headers['sec-fetch-site'] === 'cross-site') return 403;
  const origin = req.headers.origin;
  if (!origin || origin === 'dsh-app://app') return;
  try {
    const parsed = new URL(origin);
    if (parsed.host === req.headers.host && ['http:', 'https:'].includes(parsed.protocol)) return;
  } catch {
    // Reject malformed origins below.
  }
  return 403;
}
export function earlyBootRows(directory) {
  try {
    const value = JSON.parse(readFileSync(join(directory, 'settings.json'), 'utf8'));
    const config = startupConfig(value);
    if (!config) return [];
    const info = statSync(join(directory, 'videos', selection(value)));
    if (!info.isFile() || !info.size) return [];
    const serialised = JSON.stringify(config).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
    return [{ kind: 'script', placement: 'head', text: `;(${runEarlyBoot.toString()})(${serialised});` }];
  } catch { return []; }
}
export function apply(ctx) {
  const directory = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'storages', 'dsh-framewake');
  const handlers = createHandlers(directory);
  // Apply once when the host plugin starts. Saving preferences never resizes a window.
  ctx.effect(() => {
    let active = true;
    handlers.applyWindow({ startup: true, isActive: () => active }).catch(() => {});
    return () => { active = false; };
  });
  ctx.on('webserver/index-inject', table => {
    if (!Array.isArray(table)) return;
    if (!table.some(row => row.kind === 'script' && row.text?.includes('framewake-early'))) table.push(...earlyBootRows(directory));
  });
  const routes = [['exact', '/startup', 'startup'], ['exact', '/config', 'settings'], ['exact', '/upload', 'upload'], ['exact', '/clear', 'clear'], ['exact', '/remove', 'remove'], ['exact', '/window/apply', 'windowApply'], ['prefix', '/media', 'media']];
  for (const [kind, suffix, handler] of routes) {
    ctx.effect(() => ctx.webServer.register({ kind, path: BASE + suffix, auth: 'required', handler: async (req, res, peer) => {
      const rejection = guardRequest(ctx, req, peer);
      if (rejection !== undefined) return send(res, rejection, { error: '请从 DSH 内打开此页面' });
      try { await handlers[handler](req, res); }
      catch (error) {
        if (!res.headersSent && !res.destroyed) send(res, error.status || 500, { error: error.status ? error.message : '保存失败，请重试' });
        else if (!res.destroyed) res.destroy();
      }
    } }));
  }
}
