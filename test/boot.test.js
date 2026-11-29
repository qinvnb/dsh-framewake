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
    removeAttribute(key) { delete this.attributes[key]; }
    append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); this.removed = true; }
    addEventListener(type, listener) { if (!this.events.has(type)) this.events.set(type, new Set()); this.events.get(type).add(listener); }
    removeEventListener(type, listener) { this.events.get(type)?.delete(listener); }
    dispatch(type, extra = {}) { for (const listener of [...this.events.get(type) || []]) listener({ target: this, ...extra }); }
    focus() {}
    pause() { this.paused = true; }
    play() { this.playCount++; return rejectPlayback ? Promise.reject(new Error('unsupported media')) : Promise.resolve(); }
  }
  const root = new Element('html'); const head = new Element('head'); const window = new Element('window');
  const context = vm.createContext({ window, performance: { now: () => clock }, document: { documentElement: root, head, activeElement: null, createElement: tag => new Element(tag) },
    setTimeout: (callback, delay) => { const id = ++timerID; timers.set(id, { callback, delay }); return id; }, clearTimeout: id => timers.delete(id),
  });
  const config = { enabled: true, muted: true, volume: 0.7, fit: 'cover', media: { url: '/framewake/media/test.mp4' } };
  const run = (options = {}) => { context.config = config; context.options = options; return vm.runInContext(`(${runEarlyBoot.toString()})(config,options)`, context); };
  return { context, config, root, head, window, all, timers, run, advance: milliseconds => { clock += milliseconds; }, video: () => all.find(item => item.tag === 'video'), fade: () => { for (const [id, timer] of [...timers]) if (timer.delay === 350) { timers.delete(id); timer.callback(); } } };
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
  assert.equal(f.root.children.length, 0); assert.equal(f.head.children.length, 0);
  assert.equal(f.window.events.get('click').size, 0);
});
test('Escape and failed playback remove the early cover and release input', async () => {
  const f = harness(); f.run();
  f.window.dispatch('keydown', { key: 'Escape', preventDefault() {}, stopPropagation() {} }); f.fade();
  assert.equal(f.root.children.length, 0); assert.equal(f.context.__FRAMEWAKE_EARLY__.active, false);
  const g = harness({ rejectPlayback: true }); g.run();
  await new Promise(resolve => setImmediate(resolve)); g.fade();
  assert.equal(g.video().playCount, 2); assert.equal(g.root.children.length, 0);
  assert.equal(g.window.events.get('pointerdown').size, 0);
});
test('first-frame timeout releases the interface even if the client module never loads', () => {
  const f = harness(); f.run();
  const timeout = [...f.timers.values()].find(timer => timer.delay === 10000);
  timeout.callback(); f.fade();
  assert.equal(f.root.children.length, 0); assert.equal(f.video().paused, true);
  assert.equal(f.window.events.get('keydown').size, 0);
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
  const remaining = [...f.timers.values()].find(timer => timer.delay === 3000);
  assert.ok(remaining); remaining.callback(); f.fade();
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
  preview.run(); assert.equal(preview.context.__FRAMEWAKE_EARLY__.active, true);
});
