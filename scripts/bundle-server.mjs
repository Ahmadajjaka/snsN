import esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve('dist-server');
fs.mkdirSync(outDir, { recursive: true });

await esbuild.build({
  entryPoints: ['server.ts'],
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  outfile: path.join(outDir, 'server.cjs'),
  external: ['vite', 'esbuild', 'fsevents', 'node:sqlite'],
  sourcemap: false,
  minify: true,
  define: {
    'process.env.NODE_ENV': '"production"',
  },
  logLevel: 'info',
});

console.log('Server bundled successfully to dist-server/server.cjs');
