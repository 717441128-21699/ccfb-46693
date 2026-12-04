/**
 * 构建脚本:用 esbuild 打包主进程 / preload / 四个渲染窗口 / 自检脚本,
 * 并把 HTML 与 CSS 复制到 dist/renderer。
 * 用法: node scripts/build.mjs
 */
import { build } from 'esbuild';
import { cpSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dist = join(root, 'dist');
mkdirSync(join(dist, 'main'), { recursive: true });
mkdirSync(join(dist, 'renderer'), { recursive: true });

const nodeCommon = {
  bundle: true,
  platform: 'node',
  format: 'cjs',
  target: 'node20',
  logLevel: 'info',
  sourcemap: false,
};

const browser = {
  bundle: true,
  platform: 'browser',
  format: 'iife',
  target: ['chrome120'],
  logLevel: 'info',
  sourcemap: false,
  legalComments: 'none',
};

await build({
  ...nodeCommon,
  entryPoints: [join(root, 'src/main/main.ts')],
  outfile: join(dist, 'main/main.cjs'),
  external: ['electron'],
});

await build({
  ...nodeCommon,
  entryPoints: [join(root, 'src/main/preload.ts')],
  outfile: join(dist, 'main/preload.cjs'),
  external: ['electron'],
});

await build({
  ...nodeCommon,
  entryPoints: [join(root, 'src/core/selftest.ts')],
  outfile: join(dist, 'selftest.cjs'),
});

for (const page of ['materials', 'formula', 'firings', 'print']) {
  await build({
    ...browser,
    entryPoints: [join(root, `src/renderer/${page}.ts`)],
    outfile: join(dist, `renderer/${page}.js`),
  });
}

// 复制静态资源(html / css / 可能的图片)
const srcRenderer = join(root, 'src/renderer');
for (const name of readdirSync(srcRenderer)) {
  if (extname(name) === '.html' || extname(name) === '.css') {
    cpSync(join(srcRenderer, name), join(dist, 'renderer', name));
  }
}

// 确保数据目录说明文件存在(运行时主进程也会创建)
if (!existsSync(join(dist, 'renderer', 'styles.css'))) {
  console.warn('styles.css 复制异常');
}
console.log('✓ build complete → dist/');
