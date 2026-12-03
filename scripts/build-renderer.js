// 打包渲染进程：esbuild 把 renderer.ts 及其引用的 shared 模块打成单个 IIFE，
// 并把 index.html / styles.css 复制到 dist/renderer。
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

fs.mkdirSync(path.join('dist', 'renderer'), { recursive: true });

esbuild.buildSync({
  entryPoints: [path.join('src', 'renderer', 'renderer.ts')],
  bundle: true,
  outfile: path.join('dist', 'renderer', 'renderer.js'),
  format: 'iife',
  platform: 'browser',
  target: 'chrome120',
});

for (const f of ['index.html', 'styles.css']) {
  fs.copyFileSync(path.join('src', 'renderer', f), path.join('dist', 'renderer', f));
}

console.log('renderer built -> dist/renderer/');
