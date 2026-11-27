/**
 * Build: esbuild bundles the service worker and the popup, copies static
 * assets, and writes a clean `dist/` that can be loaded unpacked.
 *
 *   npm run build     → dist/
 *   npm run package   → dist/ + veil-<version>.zip (Chrome Web Store upload)
 */

import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const dist = join(root, 'dist');
const watch = process.argv.includes('--watch');

const manifest = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'));
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));

if (manifest.version !== pkg.version) {
  throw new Error(
    `Version mismatch: manifest.json ${manifest.version} vs package.json ${pkg.version}`,
  );
}

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

const common = {
  bundle: true,
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  target: ['chrome110'],
  legalComments: 'none',
  logLevel: 'info',
  define: {
    'process.env.NODE_ENV': '"production"',
  },
};

const entries = [
  {
    entryPoints: [join(root, 'src/background/service-worker.ts')],
    outfile: join(dist, 'background/service-worker.js'),
    format: 'iife',
  },
  {
    entryPoints: [join(root, 'src/popup/popup.ts')],
    outfile: join(dist, 'popup/popup.js'),
    format: 'esm',
  },
];

const copyStatic = async () => {
  await cp(join(root, 'src/popup/popup.css'), join(dist, 'popup/popup.css'));
  await cp(join(root, 'src/popup/popup.html'), join(dist, 'popup/popup.html'));
  if (!existsSync(join(dist, 'icons'))) {
    await mkdir(join(dist, 'icons'), { recursive: true });
  }
  await cp(join(root, 'icons'), join(dist, 'icons'), { recursive: true });
  await writeFile(join(dist, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
};

await copyStatic();

if (watch) {
  for (const entry of entries) {
    const ctx = await context({ ...common, ...entry });
    await ctx.watch();
  }
  console.log('watching…');
} else {
  for (const entry of entries) {
    await build({ ...common, ...entry });
  }
  console.log(`built → ${dist}`);
}
