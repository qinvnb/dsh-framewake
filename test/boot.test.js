import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { runEarlyBoot } from '../boot.js';
import { earlyBootRows } from '../index.js';

function harness({ rejectPlayback = false } = {}) {
  const timers = new Map(); let timerID = 0;
  let clock = 0;
  const all = [];
  class Element {
    constructor(tag) { this.tag = tag; this.style = {}; this.dataset = {}; this.attributes = {}; this.events = new Map(); this.children = []; this.currentTime = 0; this.duration = 4; this.playCount = 0; all.push(this); }
    setAttribute(key, value) { this.attributes[key] = value; }
    removeAttribute(key) { delete this.attributes[key]; if (key === 'src') delete this.src; }
    load() { this.loads = (this.loads || 0) + 1; }
    append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.removed = true; }
    addEventListener(type, listener) { if (!this.events.has(type)) this.events.set(type, new Set()); this.events.get(type).add(listener); }
    removeEventListener(type, listener) { this.events.get(type)?.delete(listener); }
    dispatch(type, extra = {}) { for (const listener of [...this.events.get(type) || []]) listener({ target: this, ...extra }); }
    focus() {}
    pause() { this.paused = true; this.pauseCount = (this.pauseCount || 0) + 1; }
    play() { this.playCount++; return rejectPlayback ? Promise.reject(new Error('unsupported media')) : Promise.resolve(); }
  }
  const root = new Element('html'); const head = new Element('head'); const window = new Element('window');
  const context = vm.createContext({ window, performance: { now: () => clock }, document: { documentElement: root, head, activeElement: null, createElement: tag => new Element(tag) },
    setTimeout: (callback, delay) => { const id = ++timerID; timers.set(id, { callback, delay, at: clock + delay }); return id; }, clearTimeout: id => timers.delete(id),
  });
  const config = { enabled: true, muted: true, volume: 0.7, fit: 'cover', media: { url: '/framewake/media/test.mp4' } };
  const run = (options = {}) => { context.config = config; context.options = options; return vm.runInContext(`(${runEarlyBoot.toString()})(config,options)`, context); };
  function advance(milliseconds) {
    const until = clock + milliseconds;
    while (timers.size) {
      const [id, next] = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (next.at > until) break;
      clock = Math.max(clock, next.at);
      timers.delete(id);
      next.callback();
    }
    clock = until;
  }
  return {
    context, config, root, head, window, all, timers, run, advance,
    jump: milliseconds => { clock += milliseconds; }, // Simulate a delayed timer task.
    scheduled: () => timerID, video: () => all.find(item => item.tag === 'video'), fade: () => advance(350),
  };
}
test('boot script starts a cover video before React and a second boot injection does not create another player', () => {
  const f = harness(); f.run();
  assert.equal(f.video().playCount, 1);
  assert.match(f.video().style.cssText, /object-fit:cover/);
  assert.equal(f.context.__FRAMEWAKE_EARLY__.active, true);
  f.run(); assert.equal(f.all.filter(item => item.tag === 'video').length, 1);
  f.video().dispatch('playing'); assert.equal(f.video().style.opacity, '1');
  f.video().dispatch('ended'); f.fade();
  assert.equal(f.context.__FRAMEWAKE_EARLY__.done, true);
  assert.equal(f.context.__FRAMEWAKE_EARLY__.dismiss, undefined);
  assert.equal(f.video().src, undefined);
  assert.equal(f.video().loads, 1);
  f.run(); assert.equal(f.all.filter(item => item.tag === 'video').length, 1);
  assert.equal(f.root.children.length, 0); assert.equal(f.head.children.length, 0);
  assert.equal(f.window.events.get('click').size, 0);
});
test('Escape and failed playback remove the early cover and release input', async () => {
  const f = harness(); f.run();
  f.window.dispatch('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(f.timers.size, 0);
  assert.equal(f.root.children.length, 0); assert.equal(f.context.__FRAMEWAKE_EARLY__.active, false);
  const g = harness({ rejectPlayback: true }); g.run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(g.timers.size, 0); assert.equal(g.video().src, undefined);
  assert.equal(g.video().playCount, 2); assert.equal(g.root.children.length, 0);
  assert.equal(g.window.events.get('pointerdown').size, 0);
});
test('skipping pauses immediately and retains the last frame only for the normal fade', () => {
  const f = harness(); f.config.muted = false; f.run();
  const video = f.video();
  video.dispatch('playing');
  f.window.dispatch('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} });
  assert.equal(video.muted, true);
  assert.equal(video.pauseCount, 1);
  assert.equal(video.src, f.config.media.url);
  assert.equal(video.style.opacity, '1');
  assert.equal(f.root.children[0].style.opacity, '0');
  assert.equal(f.root.children[0].style.pointerEvents, 'none');
  assert.equal(f.window.events.get('keydown').size, 0);
  assert.deepEqual([...f.timers.values()].map(timer => timer.delay), [350]);
  f.fade();
  assert.equal(video.pauseCount, 1);
  assert.equal(video.src, undefined);
  assert.equal(video.loads, 1);
  assert.equal(f.window.events.get('pagehide').size, 0);
  assert.equal(f.timers.size, 0);
});
test('reduced motion skips the fade and releases both startup and preview immediately', () => {
  for (const preview of [false, true]) {
    const f = harness(); let closed = 0;
    f.window.matchMedia = query => ({ matches: query === '(prefers-reduced-motion: reduce)' });
    f.run({ preview, onClose: () => closed++ });
    f.video().dispatch('playing');
    f.video().dispatch('ended');
    assert.equal(closed, 1);
    assert.equal(f.video().src, undefined);
    assert.equal(f.root.children.length, 0);
    assert.equal(f.timers.size, 0);
    assert.equal(f.context.__FRAMEWAKE_EARLY__?.done, preview ? undefined : true);
  }
});
test('pagehide or unmount during a preview fade cancels the remaining timer and closes once', () => {
  for (const pageHide of [false, true]) {
    const f = harness(); let closed = 0;
    const player = f.run({ preview: true, onClose: () => closed++ });
    f.video().dispatch('playing');
    player.dismiss();
    assert.equal(closed, 0);
    if (pageHide) f.window.dispatch('pagehide');
    else player.dismiss(true);
    assert.equal(closed, 1);
    assert.equal(f.timers.size, 0);
    assert.equal(f.root.children.length, 0);
    assert.equal(f.window.events.get('pagehide').size, 0);
    player.dismiss(true);
    assert.equal(closed, 1);
    assert.equal(f.video().loads, 1);
  }
});
test('first-frame timeout releases the interface even if the client module never loads', () => {
  const f = harness(); f.run();
  f.advance(10000);
  assert.equal(f.timers.size, 0);
  assert.equal(f.root.children.length, 0); assert.equal(f.video().paused, true);
  assert.equal(f.window.events.get('keydown').size, 0);
});
test('initial waiting and pause events cannot extend the first 10 seconds or allocate more timers', () => {
  for (const preview of [false, true]) {
    const f = harness(); let closed = 0;
    if (preview) f.config.durationSeconds = 5;
    const state = f.run({ preview, onClose: () => closed++ });
    const initial = f.scheduled();
    for (let i = 0; i < 9; i++) {
      f.advance(1000);
      f.video().dispatch('waiting');
      f.video().dispatch('pause');
    }
    f.advance(999);
    assert.equal(state.active, true);
    f.advance(1);
    assert.equal(state.active, false);
    assert.equal(f.scheduled(), initial);
    assert.equal(closed, 1);
    assert.equal(f.video().loads, 1);
    assert.equal(f.timers.size, 0);
    assert.equal(f.window.events.get('pointerdown').size, 0);
    assert.equal(f.root.children.length, 0);
    f.video().dispatch('playing');
    assert.equal(closed, 1);
  }
});
test('each uninterrupted buffering interval has one 12 second deadline and recovery resets it', () => {
  for (const duration of [0, 5]) {
    const f = harness(); f.config.durationSeconds = duration;
    const state = f.run();
    const video = f.video();
    video.dispatch('playing');
    f.advance(1000);
    video.dispatch('waiting');
    f.advance(11000);
    video.dispatch('playing');
    f.advance(1000);
    video.dispatch('waiting');
    const before = f.scheduled();
    for (let i = 0; i < 11; i++) {
      f.advance(1000);
      video.dispatch('waiting');
      video.dispatch('pause');
    }
    f.advance(999);
    assert.equal(state.active, true);
    assert.equal(f.scheduled(), before);
    f.advance(1);
    assert.equal(state.active, false);
    assert.equal(video.pauseCount, 1);
    assert.equal(f.window.events.get('click').size, 0);
    f.fade();
    assert.equal(f.timers.size, 0);
    assert.equal(video.loads, 1);
  }
});
test('late media events cannot cancel an expired startup, buffering or playback timer', () => {
  for (const phase of ['startup', 'buffering', 'playback']) {
    const f = harness(); f.config.durationSeconds = 5;
    const state = f.run();
    const video = f.video();
    if (phase !== 'startup') video.dispatch('playing');
    if (phase === 'buffering') video.dispatch('waiting');
    f.jump(({ startup: 10001, buffering: 12001, playback: 5001 })[phase]);
    video.dispatch(phase === 'playback' ? 'waiting' : 'playing');
    assert.equal(state.active, false, phase);
    f.fade();
    assert.equal(f.timers.size, 0);
    assert.equal(f.root.children.length, 0);
  }
});
test('loop fallback excludes the restart gap and duplicate playing events do not reset timers', () => {
  const f = harness(); f.config.durationSeconds = 5;
  const state = f.run();
  const video = f.video();
  video.dispatch('playing');
  const before = f.scheduled();
  f.advance(1000); video.dispatch('playing');
  assert.equal(f.scheduled(), before);
  f.advance(1000); video.currentTime = 2; video.dispatch('ended');
  assert.equal(video.playCount, 2);
  assert.equal(video.currentTime, 0);
  f.advance(2000); video.dispatch('playing');
  f.advance(2999); assert.equal(state.active, true);
  f.advance(1); assert.equal(state.active, false);
  f.fade();
  assert.equal(f.timers.size, 0);
});
test('successive recoveries cannot bypass the overall startup limit', () => {
  const f = harness(); f.config.durationSeconds = 5;
  const state = f.run();
  f.advance(8000);
  for (let i = 0; i < 3; i++) {
    f.video().dispatch('playing');
    f.advance(500);
    f.video().dispatch('waiting');
    f.advance(8000);
  }
  // At 33.5s, the current stall is still within its 12s allowance.
  f.advance(1499);
  assert.equal(state.active, true);
  f.advance(1);
  assert.equal(state.active, false);
  f.fade();
  assert.equal(f.timers.size, 0);
});
test('full playback retains its end guard when a duplicate playing event arrives', () => {
  const f = harness();
  const state = f.run();
  f.video().dispatch('playing');
  f.advance(3000);
  f.video().dispatch('playing');
  // Simulate a stuck four-second video with no "ended" notification.
  f.advance(5999);
  assert.equal(state.active, true);
  f.advance(1);
  assert.equal(state.active, false);
  f.fade();
  assert.equal(f.timers.size, 0);
});
test('boot injection uses only validated existing media and never exposes a filename as executable markup', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'framewake-boot-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  assert.deepEqual(earlyBootRows(directory), []);
  const id = 'a2b482f7-7014-4268-b14c-21d330a841ac.mp4';
  await mkdir(join(directory, 'videos'));
  await writeFile(join(directory, 'videos', id), 'fixture');
  await writeFile(join(directory, 'settings.json'), JSON.stringify({ enabled: true, fit: 'cover', media: { id, name: '</script><script>evil()</script>', bytes: 7 } }));
  const rows = earlyBootRows(directory);
  assert.equal(rows.length, 1); assert.equal(rows[0].placement, 'head');
  assert.ok(rows[0].text.includes('/framewake/media/' + id)); assert.ok(!rows[0].text.includes('evil()'));
  await writeFile(join(directory, 'settings.json'), JSON.stringify({ enabled: false, media: { id, name: 'fixture' } }));
  assert.deepEqual(earlyBootRows(directory), []);
});
test('fixed playback seconds start only when playing, pause for buffering, and loop a shorter video', () => {
  const f = harness(); f.config.durationSeconds = 5; f.run();
  assert.equal(f.video().loop, true);
  assert.ok(![...f.timers.values()].some(timer => timer.delay === 5000));
  f.video().dispatch('playing');
  assert.ok([...f.timers.values()].some(timer => timer.delay === 5000));
  f.advance(2000); f.video().dispatch('waiting');
  assert.ok(![...f.timers.values()].some(timer => timer.delay === 5000));
  f.advance(8000); f.video().dispatch('playing');
  f.advance(2999);
  assert.equal(f.context.__FRAMEWAKE_EARLY__.active, true);
  f.advance(1); f.fade();
  assert.equal(f.context.__FRAMEWAKE_EARLY__.done, true); assert.equal(f.root.children.length, 0);
});
test('preview uses identical fitting, timing, sound and controls without consuming the real startup run', () => {
  const boot = harness(); boot.config.durationSeconds = 8; boot.run();
  const preview = harness(); preview.config.durationSeconds = 8; let closed = 0;
  const controller = preview.run({ preview: true, onClose: () => { closed++; } });
  assert.equal(preview.context.__FRAMEWAKE_EARLY__, undefined);
  for (const key of ['muted', 'volume', 'loop', 'src']) assert.equal(preview.video()[key], boot.video()[key]);
  assert.equal(preview.video().style.cssText, boot.video().style.cssText);
  assert.equal(boot.all.filter(item => item.tag === 'button').length, 0);
  assert.equal(preview.all.filter(item => item.tag === 'button').length, 0);
  const notes = preview.all.filter(item => item.tag === 'span' && item.dataset.framewakeAction === 'skip');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].textContent, 'Esc 跳过');
  controller.dismiss(true); assert.equal(closed, 1);
  controller.dismiss(true); assert.equal(closed, 1);
  assert.equal(preview.video().loads, 1);
  assert.equal(preview.timers.size, 0);
  preview.run(); assert.equal(preview.context.__FRAMEWAKE_EARLY__.active, true);
});
