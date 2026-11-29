// Copies shared/ into the two targets, which can't reach outside their own folders:
//   extension/shared/   (Chrome only loads files inside the extension directory)
//   web/public/shared/  (static assets served by the Worker; server code is bundled, not served)
// Usage: node scripts/build.mjs [--watch]
import { cpSync, rmSync, watch } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const shared = join(root, 'shared');
const targets = [
  { dir: join(root, 'extension/shared'), filter: () => true },
  { dir: join(root, 'web/public/shared'), filter: (src) => !src.startsWith(join(shared, 'server')) },
];

const skip = (src) => /\.DS_Store$/.test(src);

const build = () => {
  for (const t of targets) {
    rmSync(t.dir, { recursive: true, force: true });
    cpSync(shared, t.dir, { recursive: true, filter: (src) => !skip(src) && t.filter(src) });
  }
  console.log(`[build] shared/ → extension/shared, web/public/shared (${new Date().toLocaleTimeString()})`);
};

build();

if (process.argv.includes('--watch')) {
  let timer;
  watch(shared, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(build, 100);
  });
  console.log('[build] watching shared/ for changes…');
}
