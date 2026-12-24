import esbuild from '../drpy3/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
const OUT_DIR = new URL('./dist/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
fs.mkdirSync(OUT_DIR, {recursive: true});
const r = await esbuild.build({
  entryPoints: [new URL('./entry.mjs', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')],
  bundle: true, format: 'iife', globalName: 'REXDRPY3', platform: 'browser', target: 'es2020',
  minify: true, legalComments: 'none', outfile: OUT_DIR + 'bundle.js', logLevel: 'info'
});
const st = fs.statSync(OUT_DIR + 'bundle.js');
console.log('bundle.js', st.size, 'bytes');
