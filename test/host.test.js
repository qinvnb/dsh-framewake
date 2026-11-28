import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHandlers, BASE, guardRequest } from '../index.js';

const mp4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.alloc(96, 5)]);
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
    const handler = route === BASE + '/config' ? handlers.settings : route === BASE + '/upload' ? handlers.upload : route === BASE + '/clear' ? handlers.clear : route === BASE + '/remove' ? handlers.remove : route === BASE + '/window/apply' ? handlers.windowApply : route.startsWith(BASE + '/media/') ? handlers.media : null;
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
