/**
 * Packs dist/ into veil-<version>.zip (Chrome Web Store / manual sharing).
 * Uses the system `zip` when present, otherwise falls back to a minimal
 * stored+deflated ZIP writer implemented with node:zlib.
 */

import { execFile } from 'node:child_process';
import { readFile, readdir, stat, writeFile, mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const run = promisify(execFile);
const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, 'dist');
const pkg = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
const target = join(root, `veil-${pkg.version}.zip`);

const hasZip = await run('bash', ['-lc', 'command -v zip']).then(
  () => true,
  () => false,
);

if (hasZip) {
  await run('zip', ['-r', '-9', target, '.'], { cwd: dist });
  console.log(`packaged → ${target} (zip)`);
} else {
  const files = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) await walk(full);
      else if (entry.isFile()) files.push(full);
    }
  };
  await walk(dist);
  await mkdir(dirname(target), { recursive: true });

  const entries = [];
  for (const file of files.sort()) {
    const data = await readFile(file);
    const name = relative(dist, file).split('\\').join('/');
    entries.push({
      name: Buffer.from(name, 'utf8'),
      crc: crc32(data),
      compressed: deflateRawSync(data, { level: 9 }),
      size: data.length,
      mtime: (await stat(file)).mtime,
    });
  }

  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const nameLen = entry.name.length;
    const dosTime = ((entry.mtime.getHours() << 11) | (entry.mtime.getMinutes() << 5) | (entry.mtime.getSeconds() / 2)) & 0xffff;
    const dosDate = (((entry.mtime.getFullYear() - 1980) << 9) | ((entry.mtime.getMonth() + 1) << 5) | entry.mtime.getDate()) & 0xffff;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6);
    local.writeUInt16LE(8, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(entry.crc, 14);
    local.writeUInt32LE(entry.compressed.length, 18);
    local.writeUInt32LE(entry.size, 22);
    local.writeUInt16LE(nameLen, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, entry.name, entry.compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(entry.crc, 16);
    central.writeUInt32LE(entry.compressed.length, 20);
    central.writeUInt32LE(entry.size, 24);
    central.writeUInt16LE(nameLen, 28);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, entry.name);

    offset += 30 + nameLen + entry.compressed.length;
  }

  const centralSize = centralParts.reduce((n, b) => n + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);

  await writeFile(target, Buffer.concat([...localParts, ...centralParts, end]));
  console.log(`packaged → ${target} (built-in zip)`);
}

function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    crc32.table = table;
  }
  let c = 0xffffffff;
  for (const byte of buf) c = table[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
