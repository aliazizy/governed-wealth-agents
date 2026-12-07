/** Disposable loopback-only demo. Never loads an existing workspace or calls Gemini. */
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createApp} from '../server.mjs';
import {installDemo} from '../lib/demo.mjs';

process.env.GEMINI_API_KEY = '';
const dir = await mkdtemp(join(tmpdir(), 'wealth-portfolio-preview-'));
const {server, store} = await createApp({dataDir: dir, fetchImpl: async () => {
  throw new Error('Live providers are disabled in the portfolio preview.');
}});
await installDemo(store);
server.listen(8315, '127.0.0.1', () => {
  console.log('Fictional portfolio preview: http://127.0.0.1:8315');
  console.log('Demo login: principal@kelvin.example / KelvinDemo!2026');
  console.log('No existing workspace is used. Live Gemini requests are disabled.');
});
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  await new Promise(resolve => server.close(resolve));
  await rm(dir, {recursive: true, force: true});
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
