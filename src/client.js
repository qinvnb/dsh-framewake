window.__ModuleLoader__.load({
  id: 'dsh-framewake',
  factory(require) {
    const React = require('react');
    const { Menu, IconChevronDownOutlineRegular } = require('@deepseek-ai/dsh-client-ui-primitives');
    const createPlayer = /*__FRAMEWAKE_PLAYER__*/;
    const h = React.createElement;
    const BASE = '/framewake';
    const VERSION = '0.4.7';
    const LIMIT = 256 * 1024 * 1024;
    let launchClaimed = false;
    let launchRequest;
    let settingsRequest;
    const css = `
      .qs-page{--fw-accent:#a394ed;max-width:760px;margin:0 auto;padding:12px 0 28px;color:var(--dsw-alias-label-primary,inherit);font:14px/1.6 system-ui,sans-serif}
      .qs-page *{box-sizing:border-box}.qs-page h2{font-size:23px;font-weight:650;margin:0 0 4px;letter-spacing:-.6px}
      .fw-heading{display:flex;align-items:center;gap:14px;margin-bottom:24px}.fw-brand{width:54px;height:54px;flex:none;border-radius:15px;background:linear-gradient(145deg,#393052,#1c1c30);box-shadow:inset 0 0 0 1px #c6b7fa22;display:grid;place-items:center;color:#ded4ff}
      .fw-eyebrow{font-size:10px;letter-spacing:2.4px;color:var(--fw-accent);font-weight:650;margin-bottom:1px}.fw-heading h2{margin:0}.fw-status{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:11px;border:1px solid #9c97ac33;border-radius:20px;padding:5px 10px;white-space:nowrap;opacity:.75}.fw-dot{width:5px;height:5px;border-radius:50%;background:#8f8a9c}.fw-status[data-ready=true] .fw-dot{background:#83c9ad}
      .qs-sub{margin:6px 0 0;opacity:.58;font-size:12px}.qs-card{border:1px solid var(--dsw-alias-border-l4,#8884);border-radius:18px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,transparent)}

      .qs-drop{border:1.5px dashed #7d99bd65;margin:18px;border-radius:12px;padding:20px;text-align:center;transition:background .15s}
      .qs-drop.qs-drag{background:#b59aff17;border-color:#b59aff}.qs-drop p{margin:9px 0 0;font-size:12px;opacity:.6}
      .qs-actions{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:0 20px 18px}.qs-file{font-size:13px;min-width:0;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .qs-btn{font:inherit;line-height:1.25;padding:10px 16px;border-radius:9px;border:1px solid #8995a63c;color:inherit;background:transparent;cursor:pointer}
      .qs-btn:hover{background:#8a9cbb15}.qs-btn:focus-visible,.qs-page select:focus-visible{outline:2px solid #80aefa;outline-offset:3px}
      .qs-btn.qs-primary{background:#b7a7f0;color:#251e3f;border-color:transparent;font-weight:650}.qs-btn:disabled{opacity:.4;cursor:default}
      .qs-progress{height:4px;background:#b29ce920;border-radius:4px;margin:12px 0 0;overflow:hidden}.qs-progress span{display:block;height:100%;background:#b7a7f0;transition:width .15s}
      .qs-options{margin-top:27px}.fw-section-title{font-size:12px;font-weight:650;margin:0;padding-bottom:10px;border-bottom:1px solid #8995a62b}.qs-row{display:flex;gap:20px;justify-content:space-between;align-items:center;padding:16px 2px;border-bottom:1px solid #8995a61f}
      .qs-row strong{font-size:14px;font-weight:550}.qs-row small{display:block;opacity:.55;font-size:12px;margin-top:2px}
      .fw-native-trigger{display:inline-flex;align-items:center;justify-content:space-between;gap:18px;min-width:130px;max-width:220px;padding:8px 11px;border:1px solid var(--dsw-alias-border-l4,#8995a640);border-radius:9px;background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit;cursor:pointer;text-align:left}.fw-native-trigger:disabled{opacity:.4;cursor:default}.fw-native-trigger:focus-visible{outline:2px solid #b7a7f0;outline-offset:3px}.fw-duration{display:flex;align-items:center;justify-content:flex-end;gap:8px;flex-wrap:wrap}.fw-seconds{display:flex;align-items:center;gap:6px;font-size:12px;opacity:.8}.fw-seconds input{width:64px;padding:8px;border:1px solid var(--dsw-alias-border-l4,#8885);border-radius:8px;font:inherit;color:inherit;background:transparent}.fw-field-error{font-size:11px;color:#e67676;flex-basis:100%;text-align:right}
      .fw-library{min-width:0;border:0;padding:0;margin:24px 0 0}.fw-library-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.fw-library-head h3{font-size:13px;font-weight:650;margin:0}.fw-library-head span{font-size:11px;opacity:.5}.fw-clips{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.fw-clip{min-width:0;overflow:hidden;border:1px solid var(--dsw-alias-border-l4,#8884);border-radius:12px;background:var(--dsw-alias-bg-layer-1,transparent)}.fw-clip[data-selected=true]{border-color:#b6a5efaa;box-shadow:0 0 0 1px #b6a5ef33}.fw-clip-preview{aspect-ratio:16/9;background:#101118;overflow:hidden;cursor:pointer}.fw-clip-preview video{width:100%;height:100%;display:block;object-fit:cover;pointer-events:none;opacity:0;transition:opacity .22s ease,transform .35s ease}.fw-clip-preview[data-ready=true] video{opacity:1}.fw-clip-preview:hover video{transform:scale(1.02)}.fw-clip-unavailable{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#b9b4c5;font-size:12px;cursor:default}.fw-clip-details{padding:13px}.fw-clip-text{min-width:0}.fw-clip-text strong{display:block;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}.fw-clip-text small{display:block;font-size:11px;opacity:.6;margin-top:3px}.fw-clip-actions{display:flex;align-items:center;gap:7px;flex-wrap:wrap;margin-top:12px}.fw-clip-select{font-size:12px;white-space:nowrap;padding:7px 9px}.fw-remove{font:11px system-ui;background:none;border:0;color:inherit;opacity:.55;padding:7px;cursor:pointer;margin-left:auto}.fw-remove:disabled{cursor:default;opacity:.2}.fw-library-empty{font-size:12px;opacity:.5;margin:0;padding:22px;border:1px dashed #8884;border-radius:10px}
      .qs-row input[type=checkbox]{appearance:none;width:34px;height:20px;margin:0;border-radius:20px;background:#85839466;position:relative;flex:none;cursor:pointer;transition:background .15s}.qs-row input[type=checkbox]:after{content:'';position:absolute;top:3px;left:3px;width:14px;height:14px;background:#fff;border-radius:50%;box-shadow:0 1px 3px #0003;transition:transform .15s}.qs-row input[type=checkbox]:checked{background:#a394d9}.qs-row input[type=checkbox]:checked:after{transform:translateX(14px)}.qs-row input[type=checkbox]:focus-visible{outline:2px solid #b7a7f0;outline-offset:3px}.qs-row input[type=checkbox]:disabled{opacity:.4;cursor:default}.qs-row select{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1,#8881);border:1px solid #8995a63c;border-radius:8px;padding:7px 10px}
      .qs-message{font-size:13px;margin:14px 0 0;min-height:21px;overflow-wrap:anywhere}.qs-message[data-error=true]{color:#e67676}
      .qs-help{font-size:12px;opacity:.5;margin:14px 0 0}.fw-footer{display:flex;justify-content:space-between;gap:12px;font-size:11px;opacity:.38;margin-top:22px}
      .fw-window{margin-top:28px}.fw-window-body{display:flex;flex-wrap:wrap;align-items:center;gap:12px;padding-top:16px}.fw-window-body>.qs-help,.fw-window-body>.fw-field-error{flex-basis:100%;margin:0}.fw-window-fields{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.fw-window-fields label{display:flex;align-items:center;gap:6px;font-size:12px}.fw-window-fields input{font:inherit;color:inherit;background:var(--dsw-alias-bg-layer-1,#8881);border:1px solid #8995a640;border-radius:8px;padding:8px;width:88px}.fw-window-fields input:focus-visible{outline:2px solid #b7a7f0;outline-offset:2px}
      @media(max-width:560px){.fw-clips{grid-template-columns:1fr}.fw-heading{gap:10px}.fw-brand{width:44px;height:44px;border-radius:12px}.fw-status{padding:4px 7px}.qs-page h2{font-size:21px}.qs-actions{gap:8px}.qs-file{flex-basis:100%}.qs-row{gap:12px}.qs-row small{max-width:230px}.fw-footer{flex-wrap:wrap}}
      @media(prefers-reduced-motion:reduce){.qs-row input[type=checkbox],.qs-row input[type=checkbox]:after{transition:none}}`;
    function FramewakeIcon({ size = 18, active = false } = {}) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', 'aria-hidden': true, focusable: false, style: { display: 'block', flexShrink: 0 }, 'data-framewake-icon': true },
        h('path', { d: 'M8 4H5a2 2 0 0 0-2 2v3m0 6v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3M12 4h2', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round' }),
        h('path', { d: 'M9 8.1a.8.8 0 0 1 1.2-.7l6 3.9a.8.8 0 0 1 0 1.4l-6 3.9a.8.8 0 0 1-1.2-.7V8.1Z', fill: 'currentColor', opacity: active ? 1 : 0.85 }),
        h('path', { d: 'm19 1 1.15 3.1L23 5.2l-2.85 1.1L19 9.4l-1.15-3.1L15 5.2l2.85-1.1L19 1Z', fill: 'currentColor' }));
    }
    async function api(suffix, options = {}) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(BASE + suffix, { credentials: 'same-origin', ...options, signal: controller.signal });
        const value = await response.json();
        if (!response.ok) throw new Error(value.error || '操作失败，请重试');
        return value;
      } finally { clearTimeout(timer); }
    }
    // A full response also works with older hosts or a library changed elsewhere.
    function mergeLibrary(library, response) {
      if (!response.libraryDelta) return response;
      const { libraryDelta: { added, removedId }, ...next } = response;
      if (removedId) library = library.filter(item => item.id !== removedId);
      if (added) library = [...library, added];
      if (next.selectedId) {
        const selected = library.find(item => item.id === next.selectedId);
        if (selected && (selected.available !== Boolean(next.media) || (next.media && selected.bytes !== next.media.bytes))) {
          library = library.map(item => item !== selected ? item : next.media ?? { ...item, available: false });
        }
      }
      return { ...next, library };
    }
    function uploadVideo(file, revision, progress) {
      return new Promise((resolve, reject) => {
        const request = new XMLHttpRequest();
        request.open('POST', BASE + '/upload');
        request.setRequestHeader('Content-Type', 'application/octet-stream');
        request.setRequestHeader('X-Video-Name', encodeURIComponent(file.name));
        if (revision) request.setRequestHeader('X-Framewake-Library', revision);
        request.timeout = 180000;
        request.upload.onprogress = event => { if (event.lengthComputable) progress(Math.round(event.loaded * 100 / event.total)); };
        request.onload = () => {
          try {
            const value = JSON.parse(request.responseText);
            if (request.status !== 200) reject(new Error(value.error || '视频导入失败'));
            else resolve(value);
          } catch { reject(new Error('视频导入失败，请重试')); }
        };
        request.onerror = () => reject(new Error('连接中断，原来的视频没有改变'));
        request.ontimeout = () => reject(new Error('导入超时，请换一个小一些的视频'));
        request.onabort = () => reject(new Error('已取消导入'));
        request.send(file);
      });
    }
    function validateVideo(file) {
      if (!file || !/\.(mp4|webm)$/i.test(file.name)) return Promise.reject(new Error('请选择 MP4 或 WebM 视频'));
      if (!file.size || file.size > LIMIT) return Promise.reject(new Error('请选择不超过 256 MB 的视频'));
      return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const video = document.createElement('video');
        video.preload = 'metadata';
        const timer = setTimeout(() => finish(new Error('读取视频超时，请使用 H.264 编码的 MP4 视频')), 10000);
        function finish(error) {
          clearTimeout(timer);
          video.onloadedmetadata = video.onerror = null;
          video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url);
          error ? reject(error) : resolve();
        }
        video.onloadedmetadata = () => {
          if (!Number.isFinite(video.duration) || video.duration <= 0 || video.duration > 300) return finish(new Error('请选择 5 分钟以内的视频'));
          finish();
        };
        video.onerror = () => finish(new Error('DSH 无法播放这段视频，建议使用 H.264 编码的 MP4'));
        video.src = url;
      });
    }
    function Player({ config, onClose, preview = false }) {
      React.useEffect(() => {
        let mounted = true;
        // Let StrictMode finish its synchronous mount/cleanup replay before
        // claiming the one-shot startup player or allocating a preview decoder.
        let player;
        Promise.resolve().then(() => {
          if (mounted) player = createPlayer(config, { preview, onClose: () => { if (mounted) onClose(); } });
        });
        return () => { mounted = false; player?.dismiss(true); };
      }, []);
      return null;
    }
    function NativeDropdown({ label, value, items, onChange, disabled, valueLabel }) {
      const [open, setOpen] = React.useState(false);
      const trigger = React.useRef(null);
      return h(Menu, {
        open: open && !disabled, onClose: () => setOpen(false), items,
        selectedId: String(value), portal: true, autoFocus: true, minWidthFromAnchor: true, align: 'end',
        onSelect: id => { setOpen(false); trigger.current?.focus({ preventScroll: true }); if (id !== String(value)) onChange(id); },
        anchor: h('button', { type: 'button', ref: trigger, className: 'fw-native-trigger', disabled,
          'aria-label': label, 'aria-haspopup': 'menu', 'aria-expanded': open && !disabled, onClick: () => setOpen(!open) },
          h('span', null, valueLabel || items.find(item => item.id === String(value))?.label || ''),
          h(IconChevronDownOutlineRegular, { size: 14 })),
      });
    }
    function DurationControl({ value, onChange, disabled }) {
      const presets = [0, 3, 5, 8, 10, 15, 20, 30, 60];
      const [custom, setCustom] = React.useState(!presets.includes(value));
      const [draft, setDraft] = React.useState(String(value || 10));
      const [invalid, setInvalid] = React.useState(false);
      const items = [...presets.map(seconds => ({ id: String(seconds), label: seconds ? `${seconds} 秒` : '播放完整视频' })), { id: 'custom', label: '自定义时长…' }];
      const commit = () => {
        const seconds = Number(draft);
        if (!/^\d+$/.test(draft) || !Number.isInteger(seconds) || seconds < 1 || seconds > 300) { setInvalid(true); return; }
        setInvalid(false); if (seconds !== value) onChange(seconds);
      };
      return h('div', { className: 'fw-duration' },
        h(NativeDropdown, { label: '播放时长', value: custom ? 'custom' : String(value), items, disabled,
          valueLabel: custom ? '自定义时长' : undefined,
          onChange: id => { setInvalid(false); if (id === 'custom') { setCustom(true); setDraft(String(value || 10)); } else { setCustom(false); onChange(Number(id)); } } }),
        custom ? h('label', { className: 'fw-seconds' }, h('input', { type: 'number', min: 1, max: 300, step: 1, value: draft, disabled,
          'aria-label': '自定义播放秒数', 'aria-invalid': invalid, onChange: event => setDraft(event.target.value), onBlur: commit,
          onKeyDown: event => { if (event.key === 'Enter') event.currentTarget.blur(); } }), '秒') : null,
        invalid ? h('span', { className: 'fw-field-error', role: 'alert' }, '请输入 1–300 秒') : null);
    }
    function WindowSizeControl({ value = { enabled: false, width: 1280, height: 820 }, supported, result, disabled, onSave, onApply }) {
      const presets = [[1024, 768], [1280, 820], [1440, 900], [1600, 900], [1920, 1080]];
      const selected = presets.some(([w, h]) => w === value.width && h === value.height) ? `${value.width}x${value.height}` : 'custom';
      const [custom, setCustom] = React.useState(selected === 'custom');
      const [width, setWidth] = React.useState(String(value.width));
      const [height, setHeight] = React.useState(String(value.height));
      const [invalid, setInvalid] = React.useState(false);
      const dirty = Number(width) !== value.width || Number(height) !== value.height;
      const save = () => {
        if (!/^\d+$/.test(width) || !/^\d+$/.test(height) || Number(width) < 520 || Number(width) > 7680 || Number(height) < 600 || Number(height) > 4320) { setInvalid(true); return; }
        setInvalid(false); onSave({ ...value, width: Number(width), height: Number(height) });
      };
      return h('section', { className: 'fw-window', 'aria-label': '启动窗口尺寸' },
        h('h3', { className: 'fw-section-title' }, '启动窗口尺寸'),
        h('div', { className: 'qs-row' }, h('div', null, h('strong', null, '自定义启动尺寸'),
          h('small', null, supported ? 'Windows 专用。保存后，下次打开 DSH 时应用。' : '此功能仅支持 Windows 桌面版 DSH。')),
          h('input', { type: 'checkbox', checked: value.enabled, disabled: disabled || !supported, 'aria-label': '自定义启动尺寸', onChange: event => onSave({ ...value, enabled: event.target.checked }) })),
        supported && value.enabled ? h('div', { className: 'fw-window-body' },
          h(NativeDropdown, { label: '窗口尺寸预设', disabled, value: custom ? 'custom' : selected,
            items: [...presets.map(([w, h]) => ({ id: `${w}x${h}`, label: `${w} × ${h}` })), { id: 'custom', label: '自定义尺寸…' }],
            onChange: id => {
              setInvalid(false); setCustom(id === 'custom');
              if (id !== 'custom') { const [w, h] = id.split('x').map(Number); setWidth(String(w)); setHeight(String(h)); onSave({ ...value, width: w, height: h }); }
            } }),
          custom ? h('div', { className: 'fw-window-fields' },
            h('label', null, '宽度', h('input', { type: 'number', min: 520, max: 7680, step: 1, value: width, disabled, 'aria-label': '启动窗口宽度', onChange: event => setWidth(event.target.value) })),
            h('span', null, '×'),
            h('label', null, '高度', h('input', { type: 'number', min: 600, max: 4320, step: 1, value: height, disabled, 'aria-label': '启动窗口高度', onChange: event => setHeight(event.target.value) })),
            h('button', { type: 'button', className: 'qs-btn', disabled: disabled || !dirty, onClick: save }, '保存尺寸')) : null,
          invalid ? h('p', { role: 'alert', className: 'fw-field-error' }, '宽度请输入 520–7680，高度请输入 600–4320。') : null,
          h('button', { type: 'button', className: 'qs-btn', disabled: disabled || (custom && dirty), onClick: onApply }, '立即应用窗口尺寸'),
          h('p', { className: 'qs-help' }, '尺寸按 Windows 显示缩放计算，超出当前屏幕时自动缩小并居中。取消最大化后应用；不会改变显示器分辨率。'),
          h('p', { className: 'qs-help' }, '在插件加载后调整，最早的加载窗口可能仍先使用 DSH 默认尺寸。'),
          result ? h('p', { className: 'qs-help', role: 'status' }, result.ok ? `已应用 ${result.width} × ${result.height}${result.clamped ? '（已适配屏幕）' : ''}` : result.error) : null) : null);
    }
    function Startup() {
      const [config, setConfig] = React.useState(null);
      const close = React.useCallback(() => setConfig(null), []);
      React.useEffect(() => {
        if (launchClaimed) return;
        if (globalThis.__FRAMEWAKE_EARLY__) { launchClaimed = true; return; }
        let alive = true;
        launchRequest ??= api('/startup').finally(() => { launchRequest = null; });
        launchRequest.then(value => {
          if (!alive || launchClaimed || globalThis.__FRAMEWAKE_EARLY__) return;
          launchClaimed = true;
          if (value.enabled && value.media) setConfig(value);
        }).catch(() => {});
        return () => { alive = false; };
      }, []);
      return config ? h(Player, { config, onClose: close }) : null;
    }
    // One observer per plugin instance, released when the last card unmounts.
    const previewTargets = new Map();
    let previewObserver;
    function observePreview(target, onChange) {
      previewObserver ??= new IntersectionObserver(entries => {
        for (const entry of entries) previewTargets.get(entry.target)?.(entry.isIntersecting);
      }, { rootMargin: '120px 0px' });
      previewTargets.set(target, onChange);
      previewObserver.observe(target);
      return () => {
        previewObserver.unobserve(target);
        previewTargets.delete(target);
        if (!previewTargets.size) {
          previewObserver.disconnect();
          previewObserver = null;
        }
      };
    }
    function playClip(video) {
      Promise.resolve(video.play()).catch(() => {});
    }
    function ClipPreview({ item, onPreview }) {
      const [failed, setFailed] = React.useState(false);
      const [ready, setReady] = React.useState(false);
      const [nearby, setNearby] = React.useState(typeof IntersectionObserver !== 'function');
      const cardRef = React.useRef(null);
      const videoRef = React.useRef(null);
      const hovered = React.useRef(false);
      const unavailable = item.available === false || failed;
      const loadVideo = nearby && !unavailable;
      React.useEffect(() => {
        if (unavailable || typeof IntersectionObserver !== 'function') return;
        return observePreview(cardRef.current, visible => {
          setNearby(visible);
          if (!visible) {
            hovered.current = false;
            setReady(false);
          }
        });
      }, [unavailable]);
      React.useEffect(() => {
        if (!loadVideo) return;
        const video = videoRef.current;
        video.src = item.url;
        if (hovered.current) playClip(video);
        return () => {
          video.pause();
          video.removeAttribute('src');
          video.load();
        };
      }, [loadVideo, item.url]);
      return h('div', {
        ref: cardRef,
        className: 'fw-clip-preview',
        'data-ready': ready ? 'true' : undefined,
        onMouseEnter: () => {
          if (unavailable) return;
          hovered.current = true;
          if (videoRef.current) playClip(videoRef.current);
          else setNearby(true);
        },
        onMouseLeave: () => {
          hovered.current = false;
          videoRef.current?.pause();
        },
        onClick: () => {
          hovered.current = false;
          videoRef.current?.pause();
          if (!unavailable) onPreview?.();
        },
      }, unavailable
        ? h('div', { className: 'fw-clip-unavailable' }, h(FramewakeIcon, { size: 26 }), h('span', null, item.available === false ? '视频文件不存在' : '视频暂时无法预览'))
        : nearby && h('video', {
          ref: videoRef,
          playsInline: true,
          preload: 'auto',
          muted: true,
          loop: true,
          disablePictureInPicture: true,
          'aria-label': `素材预览 ${item.name}`,
          onLoadedData: () => setReady(true),
          onError: () => setFailed(true),
        }));
    }
    const ClipCard = React.memo(function ClipCard({ item, selected, onPreview, change, write }) {
      const unavailable = item.available === false;
      const preview = () => onPreview(item);
      return h('li', { className: 'fw-clip', 'data-selected': selected },
        h(ClipPreview, { item, onPreview: preview }),
        h('div', { className: 'fw-clip-details' },
          h('div', { className: 'fw-clip-text' },
            h('strong', { title: item.name }, item.name),
            h('small', null, `${(item.bytes / 1048576).toFixed(1)} MB · ${unavailable ? '文件不存在' : selected ? '当前启动片' : '已导入'}`)),
          h('div', { className: 'fw-clip-actions' },
            h('button', { type: 'button', className: 'qs-btn fw-clip-select', disabled: unavailable, 'aria-label': `预览启动效果 ${item.name}`, onClick: preview }, '预览启动效果'),
            h('button', { type: 'button', className: 'qs-btn fw-clip-select', disabled: unavailable || selected, onClick: () => change({ selectedId: item.id }) }, selected ? '已选用' : '设为开场'),
            h('button', { type: 'button', className: 'fw-remove', 'aria-label': `移出 ${item.name}`, onClick: () => write('/remove', { id: item.id }, '已从素材库移出，原视频不受影响。') }, '移出'))));
    });
    function Settings() {
      const [config, setConfig] = React.useState(null);
      // Keep card callbacks stable across insertions and removals. Actions
      // must send the revision belonging to the latest accepted response.
      const latestConfig = React.useRef(null);
      const acceptConfig = React.useCallback(value => {
        latestConfig.current = value;
        setConfig(value);
      }, []);
      const [busy, setBusy] = React.useState(false);
      const busyRef = React.useRef(false);
      const inputRef = React.useRef(null);
      const [progress, setProgress] = React.useState(null);
      const [drag, setDrag] = React.useState(false);
      const [message, setMessage] = React.useState('');
      const [error, setError] = React.useState(false);
      const [preview, setPreview] = React.useState(null);
      const closePreview = React.useCallback(() => setPreview(null), []);
      React.useEffect(() => {
        let alive = true;
        settingsRequest ??= api('/config').finally(() => { settingsRequest = null; });
        settingsRequest.then(value => { if (alive) acceptConfig(value); }).catch(() => { if (alive) { setError(true); setMessage('读取失败，请关闭设置后重试'); } });
        return () => { alive = false; };
      }, [acceptConfig]);
      const run = React.useCallback(async (task, success) => {
        if (busyRef.current) return;
        busyRef.current = true; setBusy(true); setError(false); setMessage('');
        try { const value = await task(); acceptConfig(value); setMessage(typeof success === 'function' ? success() : success); }
        catch (failure) { setError(true); setMessage(failure.message || '操作失败，请重试'); }
        finally { busyRef.current = false; setBusy(false); setProgress(null); }
      }, [acceptConfig]);
      const choose = files => {
        if (!latestConfig.current || !files?.length || busyRef.current) return;
        let imported = 0;
        const failures = [];
        return run(async () => {
          let latest = latestConfig.current;
          for (let i = 0; i < files.length; i++) {
            const file = files[i];
            try {
              setMessage(`正在导入 ${i + 1}/${files.length}：${file.name}`);
              await validateVideo(file);
              const response = await uploadVideo(file, latest.libraryRevision, value => setProgress(Math.round((i + value / 100) * 100 / files.length)));
              latest = mergeLibrary(latest.library, response);
              imported++;
            } catch (failure) { failures.push(`${file.name}：${failure.message}`); }
          }
          if (!imported) throw new Error(failures[0] || '没有导入视频');
          setError(failures.length > 0);
          return latest;
        }, () => failures.length ? `已导入 ${imported} 个，${failures.length} 个失败。${failures[0]}` : `已导入 ${imported} 个视频，已自动保存。`);
      };
      const library = config?.library;
      const selectedId = config?.selectedId;
      const write = React.useCallback((suffix, body, success) => run(async () => {
        const { library, libraryRevision } = latestConfig.current;
        const headers = {};
        if (libraryRevision) headers['X-Framewake-Library'] = libraryRevision;
        if (body) headers['Content-Type'] = 'application/json';
        const response = await api(suffix, {
          method: suffix === '/config' ? 'PATCH' : 'POST', headers, body: JSON.stringify(body),
        });
        return mergeLibrary(library, response);
      }, success), [run]);
      const change = React.useCallback(patch => write('/config', patch, '已保存。'), [write]);
      const drop = event => {
        event.preventDefault(); event.stopPropagation(); setDrag(false);
        choose(Array.from(event.dataTransfer?.files || []));
      };
      // Reuse the same children through progress, drag and preference updates.
      // A fieldset disables its buttons as a group while a request is pending.
      const previewClip = React.useCallback(item => {
        if (!busyRef.current && item.available !== false) setPreview(item);
      }, []);
      const clips = React.useMemo(() => library?.map(item => h(ClipCard, {
        key: item.id, item, selected: selectedId === item.id, onPreview: previewClip, change, write,
      })), [library, selectedId, previewClip, change, write]);
      const row = (title, description, control) => h('div', { className: 'qs-row' }, h('div', null, h('strong', null, title), h('small', null, description)), control);
      return h('section', { className: 'qs-page', 'aria-busy': busy },
        h('style', null, css),
        h('header', { className: 'fw-heading' },
          h('div', { className: 'fw-brand' }, h(FramewakeIcon, { size: 31, active: true })),
          h('div', null, h('div', { className: 'fw-eyebrow' }, 'DSH'), h('h2', null, '启动设置'), h('p', { className: 'qs-sub' }, '设置启动视频、播放时长和窗口大小。')),
          h('span', { className: 'fw-status', 'data-ready': Boolean(config?.media && config.enabled) }, h('span', { className: 'fw-dot' }), !config ? '读取中' : !config.media ? '待选视频' : config.enabled ? '已就绪' : '已暂停')),
        h('div', { className: 'qs-card' },
          h('div', { className: 'qs-drop' + (drag ? ' qs-drag' : ''), onDragOver: event => { event.preventDefault(); if (!busy) setDrag(true); }, onDragLeave: () => setDrag(false), onDrop: drop },
            h('input', { type: 'file', accept: 'video/mp4,video/webm,.mp4,.webm', multiple: true, ref: inputRef, hidden: true, disabled: busy || !config, 'aria-label': '导入启动视频', onChange: event => { const files = Array.from(event.target.files || []); event.target.value = ''; choose(files); } }),
            h('button', { type: 'button', className: 'qs-btn qs-primary', disabled: busy || !config, onClick: () => inputRef.current?.click() }, busy ? '正在导入…' : '导入视频'),
            h('p', null, '支持多选或拖入多个视频 · MP4 / WebM · 每个最大 256 MB'),
            progress !== null ? h('div', { className: 'qs-progress', role: 'progressbar', 'aria-label': '视频导入进度', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': progress }, h('span', { style: { width: `${progress}%` } })) : null),
          h('div', { className: 'qs-actions' },
            h('span', { className: 'qs-file', title: config?.media?.name || '' }, config?.media ? `${config.media.name} · ${(config.media.bytes / 1048576).toFixed(1)} MB` : '还没有选择视频'),
            h('button', { type: 'button', className: 'qs-btn', disabled: busy || !config?.media, onClick: () => setPreview(config.media) }, '预览启动效果'),
            h('button', { type: 'button', className: 'qs-btn', disabled: busy || !config?.media, onClick: () => write('/clear', undefined, '已取消选择，启动时不会播放。') }, '取消选择'))),
        config ? h('fieldset', { className: 'fw-library', disabled: busy, 'aria-label': '视频素材库' },
          h('div', { className: 'fw-library-head' }, h('h3', null, '视频素材库'), h('span', null, `${clips?.length || 0} 个视频`)),
          clips?.length ? h('ul', { className: 'fw-clips' }, clips)
            : h('p', { className: 'fw-library-empty' }, '导入的视频会保存在这里。首次导入自动选用第一段，之后可以随时切换。')) : null,
        config ? h('div', { className: 'qs-options' }, h('h3', { className: 'fw-section-title' }, '播放偏好'),
          row('启动时播放', '每次打开 DSH 播放一次，随时可以跳过。', h('input', { type: 'checkbox', checked: config.enabled, disabled: busy, 'aria-label': '启动时播放', onChange: event => change({ enabled: event.target.checked }) })),
          row('播放声音', '默认静音；系统限制自动有声播放时会自动回退静音。', h('input', { type: 'checkbox', checked: !config.muted, disabled: busy, 'aria-label': '播放声音', onChange: event => change({ muted: !event.target.checked }) })),
          row('播放时长', '从视频开始播放计时，缓冲时暂停；短片循环至设定秒数。', h(DurationControl, { value: config.durationSeconds || 0, disabled: busy, onChange: value => change({ durationSeconds: value }) })),
          row('画面比例', '完整显示保留全画面；铺满窗口会裁掉部分边缘。', h(NativeDropdown, { label: '画面比例', value: config.fit, disabled: busy, items: [{ id: 'cover', label: '铺满窗口' }, { id: 'contain', label: '完整显示' }], onChange: value => change({ fit: value }) }))) : null,
        config ? h(WindowSizeControl, { value: config.windowSize, supported: config.windowSupported, result: config.windowResult, disabled: busy,
          onSave: value => change({ windowSize: value }),
          onApply: () => write('/window/apply', undefined, '已应用窗口尺寸。') }) : null,
        h('p', { className: 'qs-message', 'data-error': error, role: error ? 'alert' : 'status', 'aria-live': 'polite' }, message),
        h('p', { className: 'qs-help' }, '选择后自动保存，视频仅保存在本机。'),
        h('footer', { className: 'fw-footer' }, h('span', null, `启动设置 ${VERSION}`), h('span', null, 'MP4 / WebM · 最长 5 分钟')),
        preview && config ? h(Player, { config: { ...config, media: preview }, onClose: closePreview, preview: true }) : null);
    }
    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id: 'framewake', order: 45, label: () => '启动设置' }, Settings));
        ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id: 'framewake' }, FramewakeIcon));
        ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'framewake', order: 950 }, Startup));
      },
    };
  },
});
