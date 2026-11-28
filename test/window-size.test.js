import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_WINDOW, validWindowSize, resizeDesktop } from '../window-size.js';

test('window dimensions reject malformed values before any native helper runs', async () => {
  let calls = 0;
  const run = () => { calls++; };
  for (const value of [null, [], { ...DEFAULT_WINDOW, width: 519 }, { ...DEFAULT_WINDOW, height: 599 },
    { ...DEFAULT_WINDOW, width: 7681 }, { ...DEFAULT_WINDOW, height: 4321 },
    { ...DEFAULT_WINDOW, width: '1280; whoami' }, { ...DEFAULT_WINDOW, width: 1280.5 },
    { ...DEFAULT_WINDOW, enabled: 'true' }, { ...DEFAULT_WINDOW, command: 'anything' }]) {
    assert.ok(!validWindowSize(value));
    await assert.rejects(resizeDesktop(value, { platform: 'win32', run }));
  }
  await assert.rejects(resizeDesktop({ ...DEFAULT_WINDOW, enabled: true }, { platform: 'linux', run }), /Windows/);
  await assert.rejects(resizeDesktop(DEFAULT_WINDOW, { platform: 'win32', run }), /启用/);
  assert.equal(calls, 0);
});
test('native helper receives separate numeric arguments, stays hidden and reports clamped dimensions', async () => {
  const output = await resizeDesktop({ enabled: true, width: 1920, height: 1080 }, {
    platform: 'win32', hostPid: 1234,
    run(executable, args, options, callback) {
      assert.match(executable, /framewake-window\.exe$/);
      assert.ok(!args.includes('-ExecutionPolicy'));
      assert.deepEqual(args.slice(-6), ['-HostProcessId', '1234', '-Width', '1920', '-Height', '1080']);
      assert.equal(options.windowsHide, true); assert.equal(options.timeout, 12000);
      assert.ok(!options.shell);
      callback(null, '{"ok":true,"width":1600,"height":900,"clamped":true}');
    },
  });
  assert.equal(output.width, 1600); assert.equal(output.clamped, true);
  await assert.rejects(resizeDesktop({ ...DEFAULT_WINDOW, enabled: true }, {
    platform: 'win32', run(_exe, _args, _options, callback) { callback(new Error('blocked')); },
  }), /未能调整窗口/);
});
