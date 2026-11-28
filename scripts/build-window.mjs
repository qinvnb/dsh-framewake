import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
if (process.platform !== 'win32') throw new Error('Build the Windows helper on Windows before packing.');
const compiler = join(process.env.SystemRoot || 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
execFileSync(compiler, ['/nologo', '/optimize+', '/target:exe', '/platform:anycpu', '/reference:System.Management.dll',
  '/out:' + fileURLToPath(new URL('../windows/framewake-window.exe', import.meta.url)),
  fileURLToPath(new URL('../windows/WindowSize.cs', import.meta.url))], { windowsHide: true, stdio: 'inherit' });
console.log('Built the local Windows window-size helper.');
