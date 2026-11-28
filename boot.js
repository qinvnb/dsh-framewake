// This function is serialized into DSH's structured boot injection table.
// Keep it self-contained: it also runs before React and the plugin client load.
export function runEarlyBoot(config, options = {}) {
  const preview = options.preview === true;
  if ((!preview && (!config?.enabled || globalThis.__FRAMEWAKE_EARLY__)) || !config?.media?.url) return;
  const state = { active: true, done: false };
  if (!preview) globalThis.__FRAMEWAKE_EARLY__ = state;
  const root = document.documentElement;
  const overlay = document.createElement('div');
  overlay.id = preview ? 'framewake-preview' : 'framewake-early';
  overlay.dataset.framewakePlayer = '';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '启动视频');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#080b10;opacity:1;transition:opacity .35s ease;';
  const style = document.createElement('style');
  style.textContent = 'html[data-framewake-early] [data-dsh-boot]:has([data-dsh-boot-spinner]){visibility:hidden!important}[data-framewake-player] button{font:14px system-ui;color:#fff;background:#10151bd9;border:1px solid #ffffff40;border-radius:24px;padding:11px 18px;cursor:pointer}[data-framewake-player] button:focus-visible{outline:2px solid #c4b4f2;outline-offset:3px}@media(prefers-reduced-motion:reduce){[data-framewake-player]{transition:none!important}}';
  const video = document.createElement('video');
  video.style.cssText = `width:100%;height:100%;display:block;object-fit:${config.fit === 'contain' ? 'contain' : 'cover'};opacity:0;`;
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = config.muted !== false;
  video.volume = Number.isFinite(config.volume) ? config.volume : 0.7;
  const duration = Number.isInteger(config.durationSeconds) && config.durationSeconds > 0 ? Math.min(300, config.durationSeconds) : 0;
  video.loop = duration > 0;
  const controls = document.createElement('div');
  controls.style.cssText = 'position:absolute;right:24px;bottom:24px;display:flex;gap:10px';
  const sound = document.createElement('button');
  sound.type = 'button';
  sound.dataset.framewakeAction = 'sound';
  const soundLabel = () => { sound.textContent = video.muted ? '开启声音' : '静音'; };
  soundLabel();
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.dataset.framewakeAction = 'skip';
  skip.textContent = '跳过';
  controls.append(sound, skip);
  const note = document.createElement('span');
  note.textContent = 'Esc 跳过';
  note.style.cssText = 'position:absolute;left:24px;bottom:32px;color:#ffffff99;font:12px system-ui';
  overlay.append(video, controls, note);
  let watchdog;
  let hardLimit;
  let removal;
  let durationTimer;
  let playedMilliseconds = 0;
  let startedAt = null;
  let disposed = false;
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  function pauseClock() {
    if (startedAt !== null) playedMilliseconds += Math.max(0, now() - startedAt);
    startedAt = null;
    clearTimeout(durationTimer);
  }
  const previousFocus = document.activeElement;
  const events = [];
  function listen(target, type, handler, capture = false) {
    target.addEventListener(type, handler, capture);
    events.push(() => target.removeEventListener(type, handler, capture));
  }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    clearTimeout(watchdog); clearTimeout(hardLimit); clearTimeout(removal); pauseClock();
    for (const dispose of events.splice(0)) dispose();
    video.pause();
    overlay.remove(); style.remove(); root.removeAttribute('data-framewake-early');
    state.active = false; state.done = true;
    if (previousFocus?.isConnected) previousFocus.focus();
    options.onClose?.();
  }
  function finish(immediate = false) {
    if (!state.active) return;
    state.active = false; state.done = true;
    clearTimeout(watchdog); clearTimeout(hardLimit); pauseClock();
    for (const dispose of events.splice(0)) dispose();
    root.removeAttribute('data-framewake-early');
    video.muted = true;
    overlay.style.opacity = '0'; overlay.style.pointerEvents = 'none';
    if (immediate) cleanup();
    else removal = setTimeout(cleanup, 350);
  }
  state.dismiss = immediate => { if (immediate) cleanup(); else finish(); };
  function play() {
    try {
      Promise.resolve(video.play()).catch(() => {
        if (!state.active) return;
        video.muted = true; soundLabel();
        Promise.resolve(video.play()).catch(() => finish());
      });
    } catch { finish(); }
  }
  listen(video, 'playing', () => {
    if (!state.active) return;
    video.style.opacity = '1';
    clearTimeout(watchdog);
    if (duration > 0 && startedAt === null) {
      startedAt = now();
      durationTimer = setTimeout(() => finish(), Math.max(0, duration * 1000 - playedMilliseconds));
    }
    const seconds = duration > 0 ? Math.max(0, duration - playedMilliseconds / 1000)
      : Number.isFinite(video.duration) ? Math.max(1, Math.min(300, video.duration - video.currentTime)) : 300;
    watchdog = setTimeout(() => finish(), (seconds + 5) * 1000);
  });
  listen(video, 'waiting', () => { pauseClock(); clearTimeout(watchdog); watchdog = setTimeout(() => finish(), 12000); });
  listen(video, 'pause', pauseClock);
  listen(video, 'ended', () => { if (duration > 0 && state.active) { video.currentTime = 0; play(); } else finish(); });
  listen(video, 'error', () => finish());
  listen(window, 'pointerdown', event => event.stopPropagation(), true);
  listen(window, 'click', event => {
    event.stopPropagation();
    const action = event.target?.closest?.('[data-framewake-action]')?.dataset.framewakeAction;
    if (action === 'skip') finish();
    if (action === 'sound') { video.muted = !video.muted; soundLabel(); play(); }
  }, true);
  listen(window, 'keydown', event => {
    if (event.key === 'Escape' || ((event.key === 'Enter' || event.key === ' ') && event.target?.dataset?.framewakeAction === 'skip')) {
      event.preventDefault(); event.stopPropagation(); finish();
    }
  }, true);
  listen(window, 'pagehide', () => finish(true));
  try {
    root.setAttribute('data-framewake-early', '');
    (document.head || root).append(style);
    root.append(overlay);
    skip.focus();
    watchdog = setTimeout(() => finish(), 10000);
    hardLimit = setTimeout(() => finish(), duration > 0 ? (duration + 30) * 1000 : 310000);
    video.src = config.media.url;
    play();
  } catch { cleanup(); }
  return state;
}
