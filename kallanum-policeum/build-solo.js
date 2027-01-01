// Bundles practice mode into one HTML file that opens without a server: dist/kallanum-policeum-solo.html
import { build } from 'esbuild';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const js = (await build({
  entryPoints: ['public/main.js'], bundle: true, minify: true, write: false, format: 'iife', charset: 'utf8',
  alias: { engine: './shared/engine.js', haunt: './shared/haunt.js' },
})).outputFiles[0].text.replaceAll('</script', '<\\/script');
let fonts = await readFile('public/fonts.css', 'utf8');
for (const [, p] of fonts.matchAll(/url\(\/vendor\/fonts\/(.+?)\)/g))
  fonts = fonts.replace(`/vendor/fonts/${p}`, `data:font/woff2;base64,${(await readFile(`node_modules/@fontsource/${p}`)).toString('base64')}`);
const css = fonts + await readFile('public/style.css', 'utf8');
const html = (await readFile('public/index.html', 'utf8'))
  .replace(/<link rel="(icon|stylesheet)".*\n/g, '').replace(/<script type="importmap">.*\n/, '')
  .replace('</head>', () => `<style>${css}</style>\n</head>`)
  .replace(/<script type="module".*<\/script>/, () => `<script>window.KP_SOLO=1</script>\n<script>${js}</script>`);
await mkdir('dist', { recursive: true });
await writeFile('dist/kallanum-policeum-solo.html', html);
console.log(`dist/kallanum-policeum-solo.html ${(html.length / 1024).toFixed(0)} KB`);
