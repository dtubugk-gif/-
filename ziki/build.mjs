// Bundles everything (code, three.js, fonts, audio) into one offline HTML file: dist/index.html
import { build } from 'esbuild';
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs';
const b64 = f => readFileSync(f).toString('base64');
const js = (await build({ entryPoints: ['src/app.js'], bundle: true, minify: true, format: 'iife', target: 'es2020', write: false, legalComments: 'none' })).outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = readFileSync('src/style.css', 'utf8').replace(/url\(fonts\/([\w-]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${b64('src/fonts/' + f)})`);
const audio = JSON.stringify(Object.fromEntries(readdirSync('src/audio').filter(f => f.endsWith('.ogg')).map(f => [f.slice(0, -4), b64('src/audio/' + f)])));
const notice = '<!-- Ziki. Includes three.js (MIT, threejs.org), Fredoka and Noto Color Emoji (SIL Open Font License 1.1). Voice generated with Kokoro-82M (Apache-2.0). -->';
let html = readFileSync('src/index.html', 'utf8');
for (const [k, v] of Object.entries({ '/*CSS*/': css, '/*AUDIO*/': audio, '/*JS*/': js, '<!--NOTICE-->': notice })) html = html.replace(k, () => v);
mkdirSync('dist', { recursive: true }); writeFileSync('dist/index.html', html); console.log('dist/index.html', (html.length / 1e6).toFixed(2), 'MB');
