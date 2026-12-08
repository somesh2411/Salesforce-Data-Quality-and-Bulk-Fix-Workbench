import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const api = spawn(process.execPath, [fileURLToPath(new URL('../server/index.mjs', import.meta.url)), '--dev-api'], {
  stdio: 'inherit',
  env: { ...process.env, PORT: process.env.API_PORT || '4174' },
});
const vite = spawn(process.execPath, [fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url)), '--host', '127.0.0.1', '--port', '5173', '--strictPort'], { stdio: 'inherit' });

let stopping = false;
function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  api.kill('SIGTERM');
  vite.kill('SIGTERM');
  setTimeout(() => process.exit(code), 250).unref();
}
api.on('error', (error) => { process.stderr.write(`Local API could not start: ${error.message}\n`); stop(1); });
vite.on('error', (error) => { process.stderr.write(`Vite could not start: ${error.message}\n`); stop(1); });
api.on('exit', (code) => { if (!stopping) stop(code || 0); });
vite.on('exit', (code) => { if (!stopping) stop(code || 0); });
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
