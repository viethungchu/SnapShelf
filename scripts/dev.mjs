import { spawn } from 'node:child_process';
import path from 'node:path';
import net from 'node:net';

const root = process.cwd();
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function waitForPort(port, timeoutMs = 30000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tryOnce = () => {
      const socket = net.connect(port, '127.0.0.1');
      socket.once('connect', () => {
        socket.destroy();
        resolve();
      });
      socket.once('error', () => {
        socket.destroy();
        if (Date.now() - start > timeoutMs) reject(new Error('Vite dev server did not start'));
        else setTimeout(tryOnce, 250);
      });
    };
    tryOnce();
  });
}

const vite = spawn(npm, ['exec', 'vite', '--', '--host', '127.0.0.1'], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
await waitForPort(5173);

const build = spawn(process.execPath, [path.join(root, 'scripts/build-electron.mjs')], {
  cwd: root,
  stdio: 'inherit',
});
await new Promise((resolve, reject) => build.on('exit', (code) => (code === 0 ? resolve() : reject(new Error('Electron build failed')))));

const electron = spawn(npm, ['exec', 'electron', '--', '.', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])], {
  cwd: root,
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env: { ...process.env, VITE_DEV_SERVER_URL: 'http://127.0.0.1:5173' },
});
electron.on('exit', () => {
  vite.kill();
  process.exit(0);
});
