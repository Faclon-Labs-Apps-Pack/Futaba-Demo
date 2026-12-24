// Runs backend services and the Vite dev server together.
import { spawn } from 'node:child_process';
const a = spawn(process.execPath, ['scripts/dev-services.mjs'], { stdio: 'inherit' });
const b = spawn('npm', ['run', 'dev', '-w', '@f360/web'], { stdio: 'inherit', shell: process.platform === 'win32' });
const stop = () => { a.kill(); b.kill(); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
