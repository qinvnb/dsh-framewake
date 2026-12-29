import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const initial = () => ({ enabled: true, muted: true, fit: 'cover', volume: 0.7, durationSeconds: 0, media: null, library: [], selectedId: null });
const tick = () => new Promise(resolve => setImmediate(resolve));
test('Windows size controls validate drafts and require saving before immediate application', async () => {
  const f = harness(); const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  const entry = nodes(page.tree, n => typeof n.type === 'function' && n.props.onApply)[0];
  const saved = []; let applied = 0;
  const control = f.mount(entry.type, { value: { enabled: true, width: 1280, height: 820 }, supported: true, onSave: value => saved.push(value), onApply: () => applied++ });
  nodes(control.tree, n => n.props.label === '窗口尺寸预设')[0].props.onChange('custom'); control.render();
  nodes(control.tree, n => n.props['aria-label'] === '启动窗口宽度')[0].props.onChange({ target: { value: '12' } }); control.render();
  nodes(control.tree, n => n.type === 'button' && n.children.includes('保存尺寸'))[0].props.onClick(); control.render();
  assert.equal(saved.length, 0); assert.ok(nodes(control.tree, n => n.props.role === 'alert').length);
  nodes(control.tree, n => n.props['aria-label'] === '启动窗口宽度')[0].props.onChange({ target: { value: '1500' } }); control.render();
  assert.equal(nodes(control.tree, n => n.children.includes('立即应用窗口尺寸'))[0].props.disabled, true);
  nodes(control.tree, n => n.children.includes('保存尺寸'))[0].props.onClick();
  assert.equal(saved[0].width, 1500); assert.equal(applied, 0);
  const unavailable = f.mount(entry.type, { supported: false, onSave() {}, onApply() {} });
  assert.equal(nodes(unavailable.tree, n => n.props['aria-label'] === '自定义启动尺寸')[0].props.disabled, true);
});
function harness({ playbackFails = false, earlyBoot = false, IntersectionObserver, deltas = false } = {}) {
  let stored = initial();
  let revision = 0;
  if (deltas) stored.libraryRevision = String(revision);
  function response(headers, changes = {}) {
    if (!deltas) return stored;
    const current = stored.libraryRevision;
    if (changes.added || changes.removedId) stored.libraryRevision = String(++revision);
    if (headers?.['X-Framewake-Library'] !== current) return stored;
    const { library, ...rest } = stored;
    return { ...rest, libraryDelta: changes };
  }
  const uploads = [];
  const requests = [];
  const events = new Map();
  const timers = new Map();
  let timerIndex = 0;
  const components = {};
  let module;
  let current;
  let playerVideo;
  const NativeMenu = function NativeMenu() {};
  class Element {
    constructor(tag) { this.tag = tag; this.style = {}; this.dataset = {}; this.children = []; this.attributes = {}; this.listeners = new Map(); this.duration = 3; this.currentTime = 0; this.plays = 0; this.pauses = 0; }
    append(...children) { for (const child of children) { child.parent = this; this.children.push(child); } }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(child => child !== this); }
    setAttribute(key, value) { this.attributes[key] = value; }
    removeAttribute(key) { delete this.attributes[key]; if (key === 'src') delete this.source; }
    addEventListener(type, callback) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(callback); }
    removeEventListener(type, callback) { this.listeners.get(type)?.delete(callback); }
    focus() {}
    load() { this.loads = (this.loads || 0) + 1; }
    set src(value) { this.source = value; queueMicrotask(() => this.onloadedmetadata?.()); }
    get src() { return this.source; }
    play() { this.plays++; if (!playbackFails) queueMicrotask(() => { for (const listener of this.listeners.get('playing') || []) listener(); }); return playbackFails ? Promise.reject(new Error('decode failure')) : Promise.resolve(); }
    pause() { this.pauses++; }
  }
  const input = { clicks: 0, click() { this.clicks++; } };
  const React = {
    memo: render => ({ render }),
    createElement(type, props, ...children) {
      if (type?.render) return type.render(props);
      if (props?.ref && typeof type === 'string') props.ref.current ??= type === 'input' ? input : new Element(type);
      return { type, props: props || {}, children: children.flat().filter(value => value !== null && value !== false && value !== undefined) };
    },
    useState(value) {
      const i = current.cursor++;
      if (!(i in current.values)) current.values[i] = value;
      const owner = current;
      return [owner.values[i], next => { owner.values[i] = typeof next === 'function' ? next(owner.values[i]) : next; }];
    },
    useRef(value) { const i = current.cursor++; return current.values[i] ||= { current: value }; },
    useMemo(make, deps) {
      const i = current.cursor++;
      const previous = current.values[i];
      if (!previous || deps.some((value, j) => value !== previous.deps[j])) current.values[i] = { deps, value: make() };
      return current.values[i].value;
    },
    useCallback(callback, deps) { return React.useMemo(() => callback, deps); },
    useEffect(callback, deps) {
      const i = current.cursor++;
      const previous = current.effects[i];
      if (!previous || deps.some((value, j) => value !== previous.deps[j])) current.pending.push({ i, callback, deps });
    },
  };
  class XHR {
    constructor() { this.upload = {}; this.headers = {}; }
    open(method, url) { this.method = method; this.url = url; }
    setRequestHeader(key, value) { this.headers[key] = value; }
    send(file) {
      uploads.push({ file, headers: this.headers, method: this.method, url: this.url });
      const id = `test-${uploads.length}.mp4`;
      const item = { id, name: file.name, bytes: file.size, url: '/framewake/media/' + id, available: true };
      const selectedId = stored.selectedId || id;
      const library = [...stored.library, item];
      stored = { ...stored, library, selectedId, media: library.find(entry => entry.id === selectedId) };
      this.status = 200; this.responseText = JSON.stringify(response(this.headers, { added: item }));
      queueMicrotask(() => { this.upload.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size }); this.onload(); });
    }
  }
  const window = {
    __ModuleLoader__: { load(value) { module = value; } },
    addEventListener(type, callback) { if (!events.has(type)) events.set(type, new Set()); events.get(type).add(callback); },
    removeEventListener(type, callback) { events.get(type)?.delete(callback); },
  };
  const document = {
    body: {}, documentElement: new Element('html'), head: new Element('head'), activeElement: { isConnected: true, focus() {} },
    createElement(type) {
      const node = new Element(type);
      if (type === 'video') playerVideo = node;
      return node;
    },
  };
  const context = vm.createContext({ window, document, IntersectionObserver, XMLHttpRequest: XHR, ...(earlyBoot ? { __FRAMEWAKE_EARLY__: { active: false, done: true } } : {}),
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    setTimeout(callback, delay) { const id = ++timerIndex; timers.set(id, { callback, delay }); return id; }, clearTimeout(id) { timers.delete(id); },
    fetch: async (url, options) => {
      requests.push(url);
      if (options.method === 'PATCH') { stored = { ...stored, ...JSON.parse(options.body) }; stored.media = stored.library.find(item => item.id === stored.selectedId) || null; }
      if (url.endsWith('/clear')) { stored.media = null; stored.selectedId = null; }
      const changes = {};
      if (url.endsWith('/remove')) {
        changes.removedId = JSON.parse(options.body).id;
        stored.library = stored.library.filter(item => item.id !== changes.removedId);
        if (stored.selectedId === changes.removedId) { stored.selectedId = null; stored.media = null; }
      }
      const value = structuredClone(response(options.headers, changes));
      return { ok: true, json: async () => value };
    }, AbortController, console,
  });
  vm.runInContext(code, context);
  const face = module.factory(name => name === 'react' ? React : { Menu: NativeMenu, IconChevronDownOutlineRegular: function Chevron() {} });
  face.apply({ slots: { inject: (_slot, run) => run(), register: (entry, component) => { components[entry.name] = component; } } });
  function mount(Component, props = {}) {
    const instance = { cursor: 0, values: [], effects: [], pending: [], tree: null };
    instance.render = () => { current = instance; instance.cursor = 0; instance.tree = Component(props); current = null; return instance.tree; };
    instance.flush = () => {
      for (const item of instance.pending.splice(0)) {
        instance.effects[item.i]?.cleanup?.();
        instance.effects[item.i] = { deps: item.deps, callback: item.callback, cleanup: item.callback() };
      }
    };
    instance.unmount = () => instance.effects.forEach(effect => effect?.cleanup?.());
    instance.render(); return instance;
  }
  return { components, mount, uploads, requests, input, events, timers, NativeMenu, get playerVideo() { return playerVideo; }, stored: () => stored };
}
function nodes(tree, predicate) {
  if (!tree || typeof tree !== 'object') return [];
  return [...(predicate(tree) ? [tree] : []), ...(tree.children || []).flatMap(child => nodes(child, predicate))];
}
test('choosing a Chinese video opens the actual input, uploads the File and displays the automatically saved result', async () => {
  const f = harness();
  const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  const choose = nodes(page.tree, n => n.type === 'button' && n.children.includes('导入视频'))[0];
  choose.props.onClick(); assert.equal(f.input.clicks, 1);
  const fileInput = nodes(page.tree, n => n.type === 'input' && n.props.type === 'file')[0];
  assert.match(fileInput.props.accept, /\.mp4/);
  const file = { name: '我的片头.mp4', size: 2000 };
  const target = { files: [file], value: 'C:\\fakepath\\我的片头.mp4' };
  fileInput.props.onChange({ target }); await tick(); await tick(); page.render();
  assert.equal(target.value, ''); assert.equal(f.uploads.length, 1); assert.equal(f.uploads[0].file, file);
  assert.equal(decodeURIComponent(f.uploads[0].headers['X-Video-Name']), file.name);
  assert.equal(f.stored().media.name, file.name);
  assert.ok(nodes(page.tree, n => n.type === 'p' && n.children.includes('已导入 1 个视频，已自动保存。')).length);
  assert.equal(nodes(page.tree, n => n.props.className === 'qs-screen').length, 0);
  const clip = nodes(page.tree, n => typeof n.type === 'function' && n.props.item?.name === file.name)[0];
  const preview = f.mount(clip.type, clip.props);
  preview.flush();
  const video = nodes(preview.tree, n => n.type === 'video')[0];
  assert.ok(!video.props.controls && !video.props.onLoadedMetadata && video.props.muted && video.props.loop);
  assert.equal(video.props.ref.current.src, f.stored().media.url, 'fallback without IntersectionObserver');
  preview.unmount();
});
test('library previews share one observer and release media when leaving the viewport', async () => {
  const targets = new Set();
  let notify, observers = 0, disconnected = 0;
  const f = harness({ IntersectionObserver: class {
    constructor(cb) { notify = cb; observers++; }
    observe(el) { targets.add(el); }
    unobserve(el) { targets.delete(el); }
    disconnect() { disconnected++; }
  } });
  const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  const files = ['a.mp4', 'b.mp4'].map(name => ({ name, size: 100 }));
  nodes(page.tree, n => n.props.type === 'file')[0].props.onChange({ target: { files } });
  await tick(); page.render();
  const cards = nodes(page.tree, n => n.props.item).map(n => f.mount(n.type, n.props));
  for (const card of cards) {
    card.flush();
    assert.equal(nodes(card.tree, n => n.type === 'video').length, 0);
  }
  assert.equal(observers, 1); assert.equal(targets.size, 2);
  const [first, second] = cards;
  const show = (card, isIntersecting) => {
    notify([{ target: card.tree.props.ref.current, isIntersecting }]);
    card.render(); card.flush();
  };
  show(first, true);
  const video = first.tree.children[0].props.ref.current;
  assert.equal(video.src, f.stored().library[0].url);
  first.tree.children[0].props.onLoadedData();
  first.render(); assert.equal(first.tree.props['data-ready'], 'true');
  first.tree.props.onMouseEnter(); assert.equal(video.plays, 1);
  first.tree.props.onMouseLeave(); assert.equal(video.pauses, 1);
  show(first, false);
  assert.equal(video.src, undefined); assert.equal(video.loads, 1);
  assert.equal(first.tree.children.length, 0);
  assert.equal(first.tree.props['data-ready'], undefined);
  first.unmount(); assert.equal(targets.size, 1); assert.equal(disconnected, 0);
  second.tree.props.onMouseEnter(); second.render(); second.flush();
  const other = second.tree.children[0].props.ref.current;
  assert.equal(other.plays, 1, 'hover before the intersection callback starts playback');
  second.tree.props.onClick(); assert.equal(other.pauses, 1);
  second.unmount();
  assert.equal(other.src, undefined); assert.equal(disconnected, 1); assert.equal(targets.size, 0);
});
test('multiple-file import and a partial failure preserve the existing selection', async () => {
  const f = harness(); const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  const drop = nodes(page.tree, n => n.props.onDrop)[0];
  drop.props.onDrop({ preventDefault() {}, stopPropagation() {}, dataTransfer: { files: [{ name: 'one.mp4', size: 100 }, { name: 'two.mp4', size: 120 }] } });
  await tick(); await tick(); page.render(); assert.equal(f.uploads.length, 2);
  assert.equal(f.stored().library.length, 2); assert.equal(f.stored().media.name, 'one.mp4');
  const secondPreview = nodes(page.tree, n => n.props['aria-label'] === '预览启动效果 two.mp4')[0];
  secondPreview.props.onClick(); page.render();
  const player = nodes(page.tree, n => typeof n.type === 'function' && n.props.preview === true)[0];
  assert.equal(player.props.config.media.name, 'two.mp4');
  assert.equal(f.stored().media.name, 'one.mp4');
  player.props.onClose(); page.render();
  const input = nodes(page.tree, n => n.props.type === 'file')[0];
  input.props.onChange({ target: { files: [{ name: 'three.mp4', size: 110 }, { name: 'document.txt', size: 20 }], value: '' } });
  await tick(); await tick(); page.render(); assert.equal(f.uploads.length, 3);
  assert.equal(f.stored().media.name, 'one.mp4');
  assert.ok(nodes(page.tree, n => n.props.role === 'alert').some(n => n.children.some(text => String(text).includes('1 个失败'))));
});
test('settings share only a pending read and reuse unchanged library cards during unrelated updates', async () => {
  const f = harness({ deltas: true });
  const page = f.mount(f.components['settings.section']);
  page.flush();
  for (const effect of page.effects) { effect?.cleanup?.(); if (effect) effect.cleanup = effect.callback(); }
  await tick(); page.render();
  assert.deepEqual(f.requests, ['/framewake/config']);
  const find = test => nodes(page.tree, test)[0];
  const cards = () => nodes(page.tree, n => n.props.className === 'fw-clip');
  const files = ['one.mp4', 'bad.txt', 'two.mp4'].map(name => ({ name, size: 100 }));
  find(n => n.props.type === 'file').props.onChange({ target: { files } });
  page.render();
  assert.equal(find(n => n.type === 'fieldset').props.disabled, true);
  await tick(); page.render();
  assert.equal(find(n => n.type === 'fieldset').props.disabled, false);
  assert.deepEqual(f.uploads.map(entry => entry.headers['X-Framewake-Library']), ['0', '1']);
  assert.equal(cards().length, 2);
  assert.ok(find(n => n.props.role === 'alert'));
  const original = cards()[0];
  find(n => n.props.onDragOver).props.onDragOver({ preventDefault() {} }); page.render();
  assert.equal(cards()[0], original);
  find(n => n.props.onDragLeave).props.onDragLeave(); page.render();
  find(n => n.props['aria-label'] === '播放声音').props.onChange({ target: { checked: true } });
  page.render(); assert.equal(cards()[0], original);
  await tick(); page.render();
  assert.equal(cards()[0], original);
  assert.equal(find(n => n.props['aria-label'] === '播放声音').props.checked, true);
  find(n => n.children.includes('设为开场')).props.onClick(); await tick(); page.render();
  assert.equal(cards()[1].props['data-selected'], true);
  find(n => n.props['aria-label'] === '移出 one.mp4').props.onClick(); await tick(); page.render();
  assert.equal(cards().length, 1);
  assert.equal(cards()[0].props['data-selected'], true);
  find(n => n.children.includes('取消选择')).props.onClick(); await tick(); page.render();
  assert.equal(cards()[0].props['data-selected'], false);
  // Another window has replaced the list. The next full response must win.
  f.stored().libraryRevision = 'different';
  f.stored().library = [];
  find(n => n.props['aria-label'] === '启动时播放').props.onChange({ target: { checked: false } });
  await tick(); page.render();
  assert.equal(cards().length, 0);
  page.unmount();
  const previousRequests = f.requests.length;
  const reopened = f.mount(f.components['settings.section']);
  reopened.flush(); await tick();
  assert.equal(f.requests.length, previousRequests + 1);
  assert.equal(f.requests.at(-1), '/framewake/config');
});
test('startup player is skipped when no video is selected and a StrictMode effect retry can still play a selected video', async () => {
  const f = harness();
  const first = f.mount(f.components['shell.overlay']); first.flush(); await tick(); assert.equal(first.render(), null); first.unmount();
  const g = harness();
  const page = g.mount(g.components['settings.section']); page.flush(); await tick(); page.render();
  const fileInput = nodes(page.tree, n => n.props.type === 'file')[0];
  fileInput.props.onChange({ target: { files: [{ name: 'intro.mp4', size: 100 }], value: '' } }); await tick(); await tick();
  const startup = g.mount(g.components['shell.overlay']); startup.flush();
  for (const effect of startup.effects) { effect?.cleanup?.(); if (effect) effect.cleanup = effect.callback(); }
  await tick(); const player = startup.render(); assert.equal(typeof player.type, 'function');
  assert.equal(g.requests.filter(url => url === '/framewake/startup').length, 1);
  let closed = false;
  const instance = g.mount(player.type, { ...player.props, onClose: () => { closed = true; } }); instance.flush();
  for (const effect of instance.effects) { effect?.cleanup?.(); if (effect) effect.cleanup = effect.callback(); }
  await tick();
  assert.equal(g.playerVideo.plays, 1);
  assert.equal(g.events.get('keydown').size, 1);
  assert.ok(g.playerVideo.src);
  for (const callback of g.events.get('keydown')) callback({ key: 'Escape', preventDefault() {}, stopPropagation() {} });
  instance.render(); instance.flush();
  assert.equal(g.events.get('click').size, 0);
  for (const timer of g.timers.values()) if (timer.delay === 350) timer.callback();
  assert.equal(closed, true); instance.unmount(); assert.ok(g.playerVideo.pauses > 0);
});
test('two rejected play attempts automatically release the overlay rather than block DSH', async () => {
  const f = harness({ playbackFails: true });
  const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  nodes(page.tree, n => n.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'intro.mp4', size: 100 }], value: '' } }); await tick(); await tick();
  const startup = f.mount(f.components['shell.overlay']); startup.flush(); await tick(); const player = startup.render();
  let closed = false;
  const instance = f.mount(player.type, { ...player.props, onClose: () => { closed = true; } }); instance.flush(); await tick();
  instance.render(); instance.flush();
  assert.equal(f.playerVideo.plays, 2);
  assert.equal(f.timers.size, 0);
  assert.equal(f.playerVideo.src, undefined);
  assert.equal(closed, true); assert.equal(f.events.get('click').size, 0); instance.unmount();
});
test('client does not replay a video already owned or completed by the early boot player', async () => {
  const f = harness({ earlyBoot: true });
  const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  nodes(page.tree, n => n.props.type === 'file')[0].props.onChange({ target: { files: [{ name: 'intro.mp4', size: 100 }], value: '' } }); await tick(); await tick();
  const startup = f.mount(f.components['shell.overlay']); startup.flush(); await tick();
  assert.equal(startup.render(), null);
  assert.ok(!f.requests.includes('/framewake/startup'));
});
test('fitting control uses the DSH Menu component and custom seconds save only valid values', async () => {
  const f = harness(); const page = f.mount(f.components['settings.section']); page.flush(); await tick(); page.render();
  assert.equal(nodes(page.tree, n => n.type === 'select').length, 0);
  const fitting = nodes(page.tree, n => typeof n.type === 'function' && n.props.label === '画面比例')[0];
  const native = f.mount(fitting.type, fitting.props);
  assert.equal(native.tree.type, f.NativeMenu);
  assert.equal(native.tree.props.portal, true); native.tree.props.onSelect('contain'); await tick();
  assert.equal(f.stored().fit, 'contain');
  const duration = nodes(page.tree, n => typeof n.type === 'function' && typeof n.props.onChange === 'function' && n.props.value === 0)[0];
  const control = f.mount(duration.type, duration.props);
  const dropdown = nodes(control.tree, n => n.props.label === '播放时长')[0];
  dropdown.props.onChange('custom'); control.render();
  let input = nodes(control.tree, n => n.props['aria-label'] === '自定义播放秒数')[0];
  input.props.onChange({ target: { value: '12' } }); control.render();
  input = nodes(control.tree, n => n.props['aria-label'] === '自定义播放秒数')[0]; input.props.onBlur(); await tick();
  assert.equal(f.stored().durationSeconds, 12);
  input.props.onChange({ target: { value: '0' } }); control.render();
  nodes(control.tree, n => n.props['aria-label'] === '自定义播放秒数')[0].props.onBlur(); await tick();
  assert.equal(f.stored().durationSeconds, 12);
});
