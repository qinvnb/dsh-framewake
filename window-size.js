import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const DEFAULT_WINDOW = Object.freeze({ enabled: false, width: 1280, height: 820 });
export function validWindowSize(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key => ['enabled', 'width', 'height'].includes(key))
    && typeof value.enabled === 'boolean'
    && Number.isInteger(value.width) && value.width >= 520 && value.width <= 7680
    && Number.isInteger(value.height) && value.height >= 600 && value.height <= 4320;
}
export function resizeDesktop(value, { platform = process.platform, hostPid = process.pid, run = execFile } = {}) {
  if (!validWindowSize(value)) return Promise.reject(new Error('窗口宽度应为 520–7680，高度应为 600–4320'));
  if (platform !== 'win32') return Promise.reject(new Error('此功能仅支持 Windows 桌面版'));
  if (!value.enabled) return Promise.reject(new Error('请先启用自定义启动尺寸'));
  // Fixed local helper and numeric arguments only. No shell command interpolation.
  const executable = fileURLToPath(new URL('./windows/framewake-window.exe', import.meta.url));
  const args = ['-HostProcessId', String(hostPid), '-Width', String(value.width), '-Height', String(value.height)];
  return new Promise((resolve, reject) => {
    run(executable, args, { windowsHide: true, timeout: 12000, maxBuffer: 16384, encoding: 'utf8' }, (error, stdout) => {
      if (error) return reject(new Error('未能调整窗口：请在 Windows 版 DSH 内操作；系统也可能限制了辅助功能'));
      try {
        const result = JSON.parse(stdout.trim());
        if (!result.ok) throw new Error();
        resolve(result);
      } catch { reject(new Error('未找到本次 DSH 启动的主窗口，窗口尺寸保持不变')); }
    });
  });
}
