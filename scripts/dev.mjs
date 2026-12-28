/** Runs the server and the web app together, reloading both as files change. */
import { spawn } from 'node:child_process';
const run = (args, cwd = '.') => spawn(process.execPath, args, { stdio: 'inherit', cwd });
const all = [run(['--disable-warning=ExperimentalWarning', '--watch', 'apps/server/src/main.ts']), run(['../../node_modules/vite/bin/vite.js'], 'apps/web')];
for (const p of all) p.on('exit', () => all.forEach((x) => x.kill()));
