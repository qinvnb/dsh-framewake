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
  overlay.tabIndex = -1;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-label', '启动视频');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#080b10;opacity:1;outline:none;transition:opacity .35s ease;';
  const style = document.createElement('style');
  style.textContent = 'html[data-framewake-early] [data-dsh-boot]:has([data-dsh-boot-spinner]){visibility:hidden!important}@media(prefers-reduced-motion:reduce){[data-framewake-player]{transition:none!important}}';
  const video = document.createElement('video');
  video.style.cssText = `width:100%;height:100%;display:block;object-fit:${config.fit === 'contain' ? 'contain' : 'cover'};opacity:0;`;
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = config.muted !== false;
  video.volume = Number.isFinite(config.volume) ? config.volume : 0.7;
  const duration = Number.isInteger(config.durationSeconds) && config.durationSeconds > 0 ? Math.min(300, config.durationSeconds) : 0;
  video.loop = duration > 0;
  const note = document.createElement('span');
  note.dataset.framewakeAction = 'skip';
  note.textContent = 'Esc 跳过';
  note.style.cssText = 'position:absolute;left:24px;bottom:32px;color:#ffffff99;font:12px system-ui;cursor:pointer';
  overlay.append(video, note);
  let phase = 'loading';
  let deadline;
  let phaseTimer;
  let hardLimit;
  let removal;
  let remaining = duration * 1000;
  let disposed = false;
  const now = () => globalThis.performance?.now?.() ?? Date.now();
  // One timer for the current phase, plus the independent overall limit.
  // A media event can run before an already-due timer on a busy renderer.
  function enter(next, milliseconds, at = now()) {
    clearTimeout(phaseTimer);
    phase = next;
    deadline = at + milliseconds;
    phaseTimer = setTimeout(() => finish(), Math.ceil(milliseconds));
  }
  const previousFocus = document.activeElement;
  const events = [];
  function listen(target, type, handler, capture = false) {
    target.addEventListener(type, handler, capture);
    events.push(() => target.removeEventListener(type, handler, capture));
  }
  function onPageHide() { finish(true); }
  function cleanup() {
    if (disposed) return;
    disposed = true;
    clearTimeout(removal);
    window.removeEventListener('pagehide', onPageHide);
    // Abort any pending range requests and release the decoder after the fade.
    try {
      video.removeAttribute('src');
      video.load();
    } catch { /* Cleanup must still release the overlay and input. */ }
    overlay.remove(); style.remove();
    // The global marker outlives the player. Don't retain its dismiss closure.
    if (!preview && globalThis.__FRAMEWAKE_EARLY__ === state) {
      globalThis.__FRAMEWAKE_EARLY__ = { active: false, done: true };
    }
    if (previousFocus?.isConnected) previousFocus.focus();
    options.onClose?.();
  }
  function finish(immediate = false) {
    if (!state.active) {
      if (immediate) cleanup();
      return;
    }
    state.active = false; state.done = true;
    clearTimeout(phaseTimer); clearTimeout(hardLimit);
    for (const dispose of events.splice(0)) dispose();
    root.removeAttribute('data-framewake-early');
    video.muted = true;
    // Freeze the last frame while fading instead of decoding another 350 ms.
    try { video.pause(); } catch { /* Still release the media source below. */ }
    if (immediate || phase === 'loading' || window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      cleanup();
      return;
    }
    overlay.style.opacity = '0'; overlay.style.pointerEvents = 'none';
    removal = setTimeout(cleanup, 350);
  }
  state.dismiss = finish;
  function play() {
    try {
      Promise.resolve(video.play()).catch(() => {
        if (!state.active) return;
        video.muted = true;
        Promise.resolve(video.play()).catch(() => finish());
      });
    } catch { finish(); }
  }
  listen(video, 'playing', () => {
    if (!state.active || phase === 'playing') return;
    const at = now();
    if (at >= deadline) return finish();
    if (phase === 'loading') video.style.opacity = '1';
    if (duration > 0) return enter('playing', remaining, at);
    // Normal full playback ends on "ended". Allow five seconds of slack.
    const seconds = Number.isFinite(video.duration) ? Math.max(1, Math.min(300, video.duration - video.currentTime)) : 300;
    enter('playing', (seconds + 5) * 1000, at);
  });
  function suspendPlayback() {
    // "waiting" also fires before the first frame and may repeat during a stall.
    if (!state.active || phase !== 'playing') return;
    const at = now();
    if (at >= deadline) return finish();
    if (duration > 0) remaining = Math.min(remaining, deadline - at);
    enter('buffering', 12000, at);
  }
  listen(video, 'waiting', suspendPlayback);
  listen(video, 'pause', suspendPlayback);
  listen(video, 'ended', () => {
    if (!duration) return finish();
    // A fallback restart can arrive without an intervening pause event.
    suspendPlayback();
    if (!state.active) return;
    video.currentTime = 0;
    play();
  });
  listen(video, 'error', () => finish());
  listen(window, 'pointerdown', event => event.stopPropagation(), true);
  listen(window, 'click', event => {
    event.stopPropagation();
    const action = event.target?.closest?.('[data-framewake-action]')?.dataset.framewakeAction;
    if (action === 'skip') finish();
  }, true);
  listen(window, 'keydown', event => {
    if (event.key === 'Escape') {
      event.preventDefault(); event.stopPropagation(); finish();
    }
  }, true);
  // Keep this listener during the fade, when the removal timer can be suspended.
  window.addEventListener('pagehide', onPageHide);
  try {
    root.setAttribute('data-framewake-early', '');
    (document.head || root).append(style);
    root.append(overlay);
    overlay.focus();
    enter('loading', 10000);
    hardLimit = setTimeout(() => finish(), duration > 0 ? (duration + 30) * 1000 : 310000);
    video.src = config.media.url;
    play();
  } catch { finish(true); }
  return state;
}
