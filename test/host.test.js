import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { apply, createHandlers, BASE, guardRequest } from '../index.js';

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(96, 5)]);
test('DSH 0.4 routes require a live peer for settings, playback and window operations', async t => {
  const home = await mkdtemp(join(tmpdir(), 'framewake-peer-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const routes = new Map();
  const previous = process.env.DSH_HOME;
  let lookups = 0;
  try {
    process.env.DSH_HOME = home;
    apply({
      effect(fn) { const dispose = fn(); if (dispose) t.after(dispose); },
      on() {},
      get() { lookups++; return {}; },
      webServer: { register(route) { routes.set(route.path, route); } },
    });
  } finally {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  }
  const controller = new AbortController();
  const peer = { signal: controller.signal };
  const request = async (suffix, method, headers = {}, body) => {
    const url = BASE + suffix;
    const route = routes.get(suffix.startsWith('/media/') ? BASE + '/media' : url);
    let status;
    const req = { url, method, headers, async *[Symbol.asyncIterator]() { if (body) yield body; } };
    await route.handler(req, { writeHead(code) { status = code; }, end() {} }, peer);
    return status;
  };
  assert.equal(await request('/startup', 'GET'), 200);
  assert.equal(await request('/config', 'PATCH', {}, '{"muted":true}'), 200);
  assert.equal(await request('/config', 'PATCH', { origin: 'https://other.example', host: 'localhost' }), 403);
  assert.equal(await request('/clear', 'POST', { 'sec-fetch-site': 'cross-site' }), 403);
  assert.equal(await request('/clear', 'POST', { origin: 'dsh-app://app' }), 200);
  assert.equal(await request('/window/apply', 'POST'), 400); // No native resize when disabled.
  assert.equal(await request('/media/missing', 'GET', { range: 'bytes=0-3' }), 404);
  assert.equal(routes.size, 7);
  controller.abort();
  for (const [path, route] of routes) {
    assert.equal(route.auth, 'required', path);
    assert.equal(await request(path.slice(BASE.length), 'GET'), 401, path);
  }
  assert.equal(lookups, 0);
});

test('legacy host authentication fails closed and cannot override an invalid peer', () => {
  const req = { method: 'GET', headers: {} };
  const ctx = { get: () => ({ requestRejection: () => undefined }) };
  assert.equal(guardRequest(ctx, req), undefined);
  for (const peer of [null, {}, { signal: {} }, { signal: AbortSignal.abort() }]) {
    assert.equal(guardRequest(ctx, req, peer), 401);
  }
  for (const requestRejection of [undefined, true, () => 200, () => 600, () => null, () => { throw new Error('offline'); }]) {
    assert.equal(guardRequest({ get: () => ({ requestRejection }) }, req), 503);
  }
  assert.equal(guardRequest({ get: () => ({ requestRejection: () => 403 }) }, req), 403);
});

test('window preferences persist without resizing; applying requires an authenticated explicit POST', async t => {
  let calls = 0;
  const f = await fixture(t, { windowSupported: true, resize: async value => { calls++; return { ok: true, width: value.width, height: value.height }; } });
  const patch = windowSize => f.request('/config', { method: 'PATCH', body: JSON.stringify({ windowSize }) });
  const initial = await (await f.request('/config')).json();
  assert.equal(initial.windowSize.enabled, false);
  assert.equal((await f.request('/window/apply', { method: 'POST' })).status, 400);
  assert.equal((await patch({ enabled: true, width: 1440, height: 900 })).status, 200);
  assert.equal(calls, 0);
  assert.equal((await createHandlers(f.directory).state()).windowSize.width, 1440);
  for (const invalid of [{ enabled: true, width: 1, height: 900 }, { enabled: true, width: '1440', height: 900 }, { enabled: true, width: 1440, height: 900, script: 'x' }]) {
    assert.equal((await patch(invalid)).status, 400);
  }
  assert.equal((await f.request('/window/apply')).status, 405);
  assert.equal((await fetch(f.base + BASE + '/window/apply', { method: 'POST' })).status, 401);
  assert.equal((await f.request('/window/apply', { method: 'POST', headers: { origin: 'https://other.example' } })).status, 403);
  const applied = await (await f.request('/window/apply', { method: 'POST' })).json();
  assert.equal(calls, 1); assert.equal(applied.windowResult.width, 1440);
});
test('unsupported or failed window helpers leave video settings usable', async t => {
  const f = await fixture(t, { windowSupported: false });
  assert.equal((await f.request('/window/apply', { method: 'POST' })).status, 400);
  assert.equal((await f.upload()).status, 200);
  const g = await fixture(t, { windowSupported: true, resize: async () => { throw new Error('No desktop'); } });
  await g.request('/config', { method: 'PATCH', body: JSON.stringify({ windowSize: { enabled: true, width: 1280, height: 820 } }) });
  assert.equal((await g.request('/window/apply', { method: 'POST' })).status, 400);
  assert.equal((await (await g.request('/config')).json()).windowResult.ok, false);
  assert.equal((await g.upload()).status, 200);
});
async function fixture(t, options) {
  const directory = await mkdtemp(join(tmpdir(), 'framewake-test-'));
  const handlers = createHandlers(directory, options);
  const server = createServer(async (req, res) => {
    const rejection = guardRequest({ get: () => ({ requestRejection: request => request.headers.authorization === 'local-test' ? undefined : 401 }) }, req);
    if (rejection !== undefined) { res.writeHead(rejection); res.end(); return; }
    const route = new URL(req.url, 'http://localhost').pathname;
    const handler = route === BASE + '/startup' ? handlers.startup : route === BASE + '/config' ? handlers.settings : route === BASE + '/upload' ? handlers.upload : route === BASE + '/clear' ? handlers.clear : route === BASE + '/remove' ? handlers.remove : route === BASE + '/window/apply' ? handlers.windowApply : route.startsWith(BASE + '/media/') ? handlers.media : null;
    if (!handler) { res.writeHead(404); res.end(); return; }
    try { await handler(req, res); }
    catch (error) { if (!res.headersSent) { res.writeHead(error.status || 500, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: error.message })); } }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); await rm(directory, { recursive: true, force: true }); });
  const request = (suffix, options = {}) => fetch(base + BASE + suffix, { ...options, headers: { authorization: 'local-test', ...options.headers } });
  const upload = (body = mp4, name = '我的开场.mp4') => request('/upload', { method: 'POST', headers: { 'x-video-name': encodeURIComponent(name) }, body });
  return { directory, request, upload, base };
}
test('startup returns only playback options and the selected playable URL, including legacy settings', async t => {
  const f = await fixture(t);
  const startup = async () => (await f.request('/startup')).json();
  const skipped = { enabled: false, media: null };
  assert.equal((await fetch(f.base + BASE + '/startup')).status, 401);
  assert.equal((await f.request('/startup', { method: 'POST' })).status, 405);
  assert.deepEqual(await startup(), skipped);
  const first = await (await f.upload()).json();
  const second = await (await f.upload(mp4, 'second.mp4')).json();
  const options = { enabled: true, fit: 'contain', durationSeconds: 9, muted: false, volume: 0.4 };
  const expected = { ...options, media: { url: first.media.url } };
  const save = value => writeFile(join(f.directory, 'settings.json'), JSON.stringify(value));
  await save({ ...options, library: second.library, selectedId: first.selectedId });
  assert.deepEqual(await startup(), expected);
  await save({ ...options, media: first.media });
  assert.deepEqual(await startup(), expected);
  await save({ ...options, media: first.media, selectedId: null });
  assert.deepEqual(await startup(), skipped);
  await save({ ...options, media: first.media, enabled: false });
  assert.deepEqual(await startup(), skipped);
  await save({ ...options, library: [], selectedId: first.selectedId });
  assert.deepEqual(await startup(), skipped);
  await save({ ...options, media: first.media });
  await rm(join(f.directory, 'videos', first.selectedId));
  assert.deepEqual(await startup(), skipped);
});
test('automatic window sizing skips disabled or disposed hosts and shares the manual resize lock', async t => {
  const f = await fixture(t);
  const started = Promise.withResolvers();
  const finish = Promise.withResolvers();
  let calls = 0;
  const resize = async value => { calls++; started.resolve(value); return finish.promise; };
  const host = createHandlers(f.directory, { windowSupported: true, resize });
  const startup = { startup: true };
  await host.applyWindow(startup);
  const windowSize = { enabled: true, width: 1440, height: 900 };
  await writeFile(join(f.directory, 'settings.json'), JSON.stringify({ windowSize }));
  await createHandlers(f.directory, { windowSupported: false, resize }).applyWindow(startup);
  let active = true;
  const disposed = host.applyWindow({ ...startup, isActive: () => active });
  active = false;
  await disposed;
  assert.equal(calls, 0);
  const pending = host.applyWindow(startup);
  assert.deepEqual(await started.promise, windowSize);
  await assert.rejects(host.applyWindow(), { status: 409 });
  finish.resolve({ ok: true });
  await pending;
  assert.equal(calls, 1);
  assert.equal((await host.state()).windowResult.ok, true);
});
test('upload automatically saves a Chinese filename and serves a playable byte-range resource', async t => {
  const f = await fixture(t);
  const initial = await (await f.request('/config')).json();
  assert.equal(initial.media, null);
  const response = await f.upload();
  assert.equal(response.status, 200);
  const value = await response.json();
  assert.equal(value.media.name, '我的开场.mp4');
  assert.equal(value.media.bytes, mp4.length);
  assert.equal(value.enabled, true);
  const partial = await f.request('/media/' + value.media.id, { headers: { range: 'bytes=4-11' } });
  assert.equal(partial.status, 206);
  assert.equal(partial.headers.get('content-range'), `bytes 4-11/${mp4.length}`);
  assert.equal(Buffer.from(await partial.arrayBuffer()).toString(), 'ftypisom');
  const suffix = await f.request('/media/' + value.media.id, { headers: { range: 'bytes=-5' } });
  assert.equal(Buffer.from(await suffix.arrayBuffer()).length, 5);
  const head = await f.request('/media/' + value.media.id, { method: 'HEAD' });
  assert.equal(head.status, 200); assert.equal(head.headers.get('content-length'), String(mp4.length));
  const badRange = await f.request('/media/' + value.media.id, { headers: { range: 'bytes=9999-' } });
  assert.equal(badRange.status, 416);
  const traversal = await f.request('/media/..%2Fsettings.json');
  assert.equal(traversal.status, 404);
});
test('invalid or oversized replacement preserves the existing video and removes temporary files', async t => {
  const f = await fixture(t, { maxBytes: 150 });
  const first = await (await f.upload()).json();
  assert.equal((await f.upload(Buffer.from('not a video'))).status, 415);
  assert.equal((await f.upload(Buffer.alloc(151))).status, 413);
  assert.equal((await f.upload(mp4, 'script.html')).status, 415);
  const current = await (await f.request('/config')).json();
  assert.equal(current.media.id, first.media.id);
  assert.deepEqual(await readdir(join(f.directory, 'videos')), [first.media.id]);
});
test('preferences persist, reject unexpected fields and survive plugin remount; clearing keeps originals', async t => {
  const f = await fixture(t);
  const first = await (await f.upload()).json();
  const response = await f.request('/config', { method: 'PATCH', body: JSON.stringify({ enabled: false, muted: false, fit: 'cover', volume: 0.3 }) });
  assert.equal(response.status, 200);
  const remounted = await createHandlers(f.directory).state();
  assert.equal(remounted.enabled, false); assert.equal(remounted.fit, 'cover'); assert.equal(remounted.volume, 0.3);
  assert.equal((await f.request('/config', { method: 'PATCH', body: JSON.stringify({ media: { id: '../secret' } }) })).status, 400);
  assert.equal((await f.request('/config', { method: 'PATCH', body: JSON.stringify({ muted: 'false' }) })).status, 400);
  assert.equal((await f.request('/config', { method: 'PATCH', body: JSON.stringify({ volume: 2 }) })).status, 400);
  assert.equal((await f.request('/clear', { method: 'GET' })).status, 405);
  assert.equal((await f.request('/clear', { method: 'POST' })).status, 200);
  assert.equal((await createHandlers(f.directory).state()).media, null);
  assert.deepEqual(await readFile(join(f.directory, 'videos', first.media.id)), mp4);
});
test('broken settings fail open, missing media does not block startup, and remote mutation is rejected', async t => {
  const f = await fixture(t);
  await writeFile(join(f.directory, 'settings.json'), 'broken');
  assert.equal((await createHandlers(f.directory).state()).media, null);
  await f.upload();
  const files = await readdir(join(f.directory, 'videos'));
  await rm(join(f.directory, 'videos', files[0]));
  assert.equal((await createHandlers(f.directory).state()).media, null);
  assert.equal((await fetch(f.base + BASE + '/config')).status, 401);
  assert.equal((await f.request('/clear', { method: 'POST', headers: { origin: 'https://unrelated.example' } })).status, 403);
  assert.equal((await f.request('/clear', { method: 'POST', headers: { origin: 'dsh-app://app' } })).status, 200);
  assert.equal(guardRequest({ get: () => null }, { method: 'GET', headers: {} }), 503);
});
test('multiple imports keep the selected clip; selecting and removing library items never overwrite another video', async t => {
  const f = await fixture(t);
  const first = await (await f.upload(mp4, '第一段.mp4')).json();
  const second = await (await f.upload(mp4, '第二段.mp4')).json();
  assert.equal(second.library.length, 2);
  assert.equal(second.selectedId, first.media.id);
  const secondId = second.library[1].id;
  const selected = await (await f.request('/config', { method: 'PATCH', body: JSON.stringify({ selectedId: secondId }) })).json();
  assert.equal(selected.media.name, '第二段.mp4');
  assert.equal((await f.request('/media/' + first.media.id)).status, 200);
  const removed = await (await f.request('/remove', { method: 'POST', body: JSON.stringify({ id: first.media.id }) })).json();
  assert.equal(removed.media.id, secondId); assert.equal(removed.library.length, 1);
  assert.equal((await f.request('/media/' + first.media.id)).status, 404);
  const cleared = await (await f.request('/remove', { method: 'POST', body: JSON.stringify({ id: secondId }) })).json();
  assert.equal(cleared.media, null); assert.equal(cleared.library.length, 0);
  assert.equal((await readdir(join(f.directory, 'videos'))).length, 2);
});
test('a matching library revision returns only the changes, with full fallback after a concurrent import', async t => {
  const f = await fixture(t, { windowSupported: true, resize: async size => ({ ok: true, ...size }) });
  const load = async () => (await f.request('/config')).json();
  const change = async (route, base, body, options = {}) => {
    const response = await f.request(route, {
      method: route === '/config' ? 'PATCH' : 'POST',
      headers: { 'x-framewake-library': base.libraryRevision, ...options },
      body: Buffer.isBuffer(body) ? body : JSON.stringify(body),
    });
    assert.equal(response.status, 200);
    return response.json();
  };
  const empty = await load();
  const first = await change('/upload', empty, mp4, { 'x-video-name': 'first.mp4' });
  assert.equal(first.library, undefined);
  assert.deepEqual(first.libraryDelta.added, first.media);
  assert.notEqual(first.libraryRevision, empty.libraryRevision);
  const second = await change('/upload', first, mp4, { 'x-video-name': 'second.mp4' });
  assert.equal(second.libraryDelta.added.name, 'second.mp4');
  assert.equal(second.selectedId, first.selectedId);
  const patch = await change('/config', second, {
    selectedId: second.libraryDelta.added.id, windowSize: { enabled: true, width: 1280, height: 820 },
  });
  assert.equal(patch.media.name, 'second.mp4');
  assert.equal(patch.libraryRevision, second.libraryRevision);
  assert.equal(patch.library, undefined);
  const applied = await change('/window/apply', patch);
  assert.equal(applied.library, undefined);
  assert.equal(applied.windowResult.width, 1280);
  const cleared = await change('/clear', applied);
  assert.equal(cleared.media, null);
  assert.deepEqual(cleared.libraryDelta, {});
  const removed = await change('/remove', cleared, { id: first.selectedId });
  assert.deepEqual(removed.libraryDelta, { removedId: first.selectedId });
  assert.notEqual(removed.libraryRevision, cleared.libraryRevision);
  const other = await (await f.upload(mp4, 'other.mp4')).json();
  assert.deepEqual(other.library.map(item => item.name), ['second.mp4', 'other.mp4']);
  const stale = await change('/config', removed, { muted: false });
  assert.deepEqual(stale.library, other.library);
  assert.equal(stale.libraryDelta, undefined);
  const unselected = join(f.directory, 'videos', stale.library[0].id);
  await rm(unselected);
  const moved = await change('/config', stale, { volume: 0.2 });
  assert.equal(moved.library[0].available, false);
  assert.equal(moved.media.id, stale.selectedId);
  await writeFile(unselected, mp4);
  const restored = await change('/config', moved, { volume: 0.4 });
  assert.equal(restored.library[0].available, true);
  await rm(join(f.directory, 'videos', stale.selectedId));
  const missing = await change('/config', restored, { enabled: false });
  assert.equal(missing.media, null);
  const fresh = await load();
  assert.equal(fresh.library[1].available, false);
  assert.equal(fresh.libraryRevision, missing.libraryRevision);
  assert.equal(JSON.parse(await readFile(join(f.directory, 'settings.json'), 'utf8')).libraryRevision, undefined);
});
test('concurrent media requests observe removals, external settings changes and failed reads', async t => {
  const f = await fixture(t);
  const first = await (await f.upload()).json();
  const id = first.selectedId;
  const head = async () => (await f.request('/media/' + id, { method: 'HEAD' })).status;
  assert.deepEqual(await Promise.all(Array.from({ length: 12 }, head)), Array(12).fill(200));
  await f.request('/remove', { method: 'POST', body: JSON.stringify({ id }) });
  assert.equal(await head(), 404);
  assert.deepEqual(await readFile(join(f.directory, 'videos', id)), mp4);
  const save = text => writeFile(join(f.directory, 'settings.json'), text);
  await save(JSON.stringify({ media: first.media }));
  assert.equal(await head(), 200);
  await save('broken');
  assert.equal(await head(), 404);
  await save(JSON.stringify({ library: first.library }));
  assert.equal(await head(), 200);
  await rm(join(f.directory, 'settings.json'));
  assert.equal(await head(), 404);
});
test('legacy single-video settings migrate to a library and playback seconds are validated and persisted', async t => {
  const f = await fixture(t);
  const first = await (await f.upload()).json();
  await writeFile(join(f.directory, 'settings.json'), JSON.stringify({ enabled: false, fit: 'contain', muted: false, media: first.media }));
  const migrated = await (await f.request('/config')).json();
  assert.equal(migrated.version, 2); assert.equal(migrated.library.length, 1); assert.equal(migrated.selectedId, first.media.id);
  assert.equal(migrated.enabled, false); assert.equal(migrated.durationSeconds, 0);
  const changed = await (await f.request('/config', { method: 'PATCH', body: JSON.stringify({ durationSeconds: 12 }) })).json();
  assert.equal(changed.durationSeconds, 12); assert.equal(changed.media.id, first.media.id);
  const disk = JSON.parse(await readFile(join(f.directory, 'settings.json'), 'utf8'));
  assert.equal(disk.version, 2); assert.equal(disk.durationSeconds, 12); assert.equal(disk.library.length, 1);
  for (const value of [-1, 301, 1.5, '5']) assert.equal((await f.request('/config', { method: 'PATCH', body: JSON.stringify({ durationSeconds: value }) })).status, 400);
  assert.equal((await f.request('/config', { method: 'PATCH', body: JSON.stringify({ selectedId: 'b1d1d114-6dbd-4211-bfc1-419af328024e.mp4' }) })).status, 404);
});
