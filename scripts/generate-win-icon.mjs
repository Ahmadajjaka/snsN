import fs from 'node:fs';
import path from 'node:path';

const buildDir = path.resolve('build');
const icoPath = path.join(buildDir, 'icon.ico');
const pngPath = path.join(buildDir, 'icon.png');

fs.mkdirSync(buildDir, { recursive: true });

if (fs.existsSync(icoPath) && fs.existsSync(pngPath)) {
  const icoSize = fs.statSync(icoPath).size;
  const pngSize = fs.statSync(pngPath).size;
  if (icoSize > 1024 && pngSize > 1024) {
    console.log(`Verified desktop icons: icon.png (${pngSize} B), icon.ico (${icoSize} B)`);
    process.exit(0);
  }
}

// Fallback: wrap icon.png into a valid single-entry PNG-based .ico container if missing
if (fs.existsSync(pngPath)) {
  const pngBuf = fs.readFileSync(pngPath);
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(1, 4); // count: 1 image

  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0); // width (0 = 256)
  entry.writeUInt8(0, 1); // height (0 = 256)
  entry.writeUInt8(0, 2); // color count
  entry.writeUInt8(0, 3); // reserved
  entry.writeUInt16LE(1, 4); // planes
  entry.writeUInt16LE(32, 6); // bit count
  entry.writeUInt32LE(pngBuf.length, 8); // bytes in res
  entry.writeUInt32LE(22, 12); // image offset

  fs.writeFileSync(icoPath, Buffer.concat([header, entry, pngBuf]));
  console.log(`Generated fallback build/icon.ico from build/icon.png (${pngBuf.length} B)`);
  process.exit(0);
}

console.error('Missing build/icon.png and build/icon.ico. Cannot package Windows EXE.');
process.exit(1);
