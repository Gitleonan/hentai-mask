import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHELL_ASSETS = join(ROOT, 'src/shell/assets');
const VD_ASSETS = join(ROOT, 'src/upstream/video-downloader/app/src/main/assets');
const VD_RES = join(ROOT, 'src/upstream/video-downloader/app/src/main/res');
const PATCH_DIR = join(ROOT, 'src/patches');

const MASK_JS = readFileSync(join(SHELL_ASSETS, 'js/mask.js'), 'utf8');
const TRANSITION_JS = readFileSync(join(SHELL_ASSETS, 'js/transition.js'), 'utf8');
const MASK_CSS = readFileSync(join(SHELL_ASSETS, 'css/mask.css'), 'utf8');
const UPDATE_JS = readFileSync(join(SHELL_ASSETS, 'js/shell-update.js'), 'utf8');
const UPDATE_CSS = readFileSync(join(SHELL_ASSETS, 'css/shell-update.css'), 'utf8');
const PATCH_0006 = readFileSync(join(PATCH_DIR, '0006-shell-page-overlay.patch'), 'utf8');
const VD_HTML = readFileSync(join(VD_ASSETS, 'index.html'), 'utf8');
const VD_APP_JS = readFileSync(join(VD_ASSETS, 'js/app.js'), 'utf8');
const VD_DOWNLOAD_JS = readFileSync(join(VD_ASSETS, 'js/download.js'), 'utf8');

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

test('壳叠加层只包含面具转场脚本与样式，不再替换原页面与图标', () => {
  assert.deepEqual(listFiles(SHELL_ASSETS), [
    'css/mask.css',
    'css/shell-update.css',
    'js/mask.js',
    'js/shell-update.js',
    'js/transition.js',
  ]);
  assert.equal(existsSync(join(ROOT, 'src/shell/res')), false, '不再维护自定义图标资源');
  assert.equal(existsSync(join(ROOT, 'src/shell/tools')), false, '不再维护图标生成脚本');
  for (const rel of ['index.html', 'css/style.css', 'js/app.js', 'js/core.js']) {
    assert.equal(existsSync(join(SHELL_ASSETS, rel)), false, `不应覆盖原页面文件：${rel}`);
  }
});

test('复用 video-downloader 原页面、logo 与启动图标（作者自有项目）', () => {
  assert.match(VD_HTML, /<title>Video Downloader<\/title>/);
  assert.match(VD_HTML, /id="link-input"/);
  assert.match(VD_HTML, /id="btn-parse"/);
  assert.match(VD_HTML, /<img src="img\/logo\.png" alt="Video Downloader">/);
  assert.match(VD_HTML, /js\/shared\.js/);
  assert.match(VD_HTML, /js\/download\.js/);
  assert.match(VD_HTML, /js\/app\.js/);

  // 核心下载器功能保持上游原样
  const scripts = VD_APP_JS + '\n' + VD_DOWNLOAD_JS;
  for (const marker of [
    'PLATFORM_META', 'updateDetectUI', 'startParse', 'renderResult', 'renderHistory',
    'fetchNoteHtml', '__nativeDownload', 'saveLivePhoto', 'resolveRedirect',
    'syncSystemBars', 'openDownloadDir', 'appVersion', 'toggleTheme',
    'doDownloadImage', 'doDownloadAllImages', 'App.doDownload',
  ]) {
    assert.equal(scripts.includes(marker), true, `原页面脚本缺少功能标记：${marker}`);
  }
  assert.equal(existsSync(join(VD_ASSETS, 'img/logo.png')), true, '上游缺少原始 logo');
  for (const rel of [
    'mipmap-anydpi-v26/ic_launcher.xml',
    'mipmap-anydpi-v26/ic_launcher_round.xml',
    'mipmap-mdpi/ic_launcher.png',
    'mipmap-xxxhdpi/ic_launcher_foreground.png',
    'values/colors.xml',
  ]) {
    assert.equal(existsSync(join(VD_RES, rel)), true, `上游缺少原始资源：${rel}`);
  }
});

test('0006 补丁只向原页面注入转场遮罩、样式与脚本', () => {
  assert.match(PATCH_0006, /\+<link rel="stylesheet" href="css\/mask\.css">/);
  assert.match(PATCH_0006, /\+<div class="mask-fx" id="mask-fx"/);
  assert.match(PATCH_0006, /\+\s+<canvas class="mask-fx-canvas" id="mask-fx-canvas"/);
  assert.match(PATCH_0006, /\+<link rel="stylesheet" href="css\/shell-update\.css">/);
  assert.match(PATCH_0006, /\+<script src="js\/shell-update\.js"><\/script>/);
  assert.match(PATCH_0006, /\+<script src="js\/transition\.js"><\/script>/);
  assert.match(PATCH_0006, /\+<script src="js\/mask\.js"><\/script>/);
  assert.doesNotMatch(PATCH_0006, /^-.*(link-input|btn-parse|brand-title|composer)/m, '不得删改原页面结构');
  assert.doesNotMatch(PATCH_0006, /^-<script src="js\/(shared|download|app)\.js">/m, '不得移除原页面脚本');
});

test('口令提示隐匿：页面与转场层不出现可见入口标签', () => {
  for (const text of [MASK_JS, TRANSITION_JS, MASK_CSS, UPDATE_JS, UPDATE_CSS, VD_HTML, VD_APP_JS, VD_DOWNLOAD_JS].join('\n')) {
    assert.equal(text.includes('面具入口'), false, '不得出现会暴露口令的入口标签');
  }
  assert.equal(VD_HTML.includes('支持口令 / 链接'), true, '保留原页面的通用分享口令提示');
  assert.doesNotMatch(MASK_JS, /createElement|innerHTML|insertAdjacentHTML|textContent\s*=|classList\.add/, 'mask.js 不向页面添加可见提示');
  assert.equal(UPDATE_JS.includes('面具'), false, '更新入口不得暴露面具主题');
});

test('mask.js：捕获口令、先收键盘再启动转场、异常兜底', () => {
  assert.match(MASK_JS, /getElementById\('link-input'\)/);
  assert.match(MASK_JS, /contains\(event\.target, 'btn-parse'\)/);
  assert.match(MASK_JS, /hideKeyboard/);
  assert.match(MASK_JS, /\.blur\(\)/);
  assert.match(MASK_JS, /setTimeout\(run, 180\)/);
  assert.match(MASK_JS, /MaskTransition/);
  assert.match(MASK_JS, /AppBridge/);
});

test('外壳检查更新：Release 校验、原生下载桥与自动检查，且不暴露面具', () => {
  assert.match(UPDATE_JS, /api\.github\.com\/repos\/Gitleonan\/hentai-mask\/releases\/latest/);
  assert.match(UPDATE_JS, /Video\.Downloader\.apk/);
  assert.match(UPDATE_JS, /sha256:/);
  assert.match(UPDATE_JS, /downloadUpdate/);
  assert.match(UPDATE_JS, /__shellUpdateProgress/);
  assert.match(UPDATE_JS, /AppBridge\.appVersion|appVersion/);
  assert.match(UPDATE_JS, /AUTO_CHECK_MS/);
  assert.match(UPDATE_JS, /If-None-Match/);
  assert.match(UPDATE_CSS, /\.shell-update-modal\s*\{/);
  assert.match(UPDATE_CSS, /\.shell-update-card\s*\{/);
  assert.match(UPDATE_CSS, /var\(--surface\)/);
  assert.doesNotMatch(UPDATE_JS, /https?:\/\/(?!api\.github\.com\/repos\/Gitleonan\/hentai-mask\/releases\/latest|github\.com\/Gitleonan\/hentai-mask\/releases\/download\/)/, '更新模块只能访问本仓库 Release 地址');
  assert.doesNotMatch(UPDATE_CSS, /url\(\s*["']?https?:/i);
});

test('面具转场：全屏尺寸、失败兜底、原页面快照与返回反向播放', () => {
  assert.match(MASK_CSS, /\.mask-fx\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*width:\s*100%;[^}]*height:\s*100%;[^}]*z-index:/);
  assert.match(MASK_CSS, /\.mask-fx\.is-active\s*\{\s*display:\s*block;/);
  assert.match(MASK_CSS, /\.mask-fx-canvas\s*\{[^}]*width:\s*100%;[^}]*height:\s*100%;/);
  assert.match(MASK_CSS, /var\(--safe-t,\s*0px\)/);
  assert.match(MASK_CSS, /var\(--safe-b,\s*0px\)/);
  assert.match(TRANSITION_JS, /Delaunay|buildMesh/);
  assert.match(TRANSITION_JS, /MaskTransition/);
  assert.match(TRANSITION_JS, /__maskReturn/);
  assert.match(TRANSITION_JS, /prefers-reduced-motion/);
  assert.match(TRANSITION_JS, /renderSurfaceSnapshot/);
  assert.match(TRANSITION_JS, /renderPorcelainFrame/);
  assert.match(TRANSITION_JS, /returnFromHentai/);
  assert.match(TRANSITION_JS, /viewportSize/);
  assert.match(TRANSITION_JS, /addEventListener\('resize'/);
  assert.match(TRANSITION_JS, /canvas\.style\.height = '100%'/);
  assert.match(TRANSITION_JS, /--surface-2/);
  assert.match(TRANSITION_JS, /\.appbar/);
  assert.match(TRANSITION_JS, /\.composer/);
  assert.match(TRANSITION_JS, /\.tabbar/);
  assert.doesNotMatch(TRANSITION_JS, /https?:\/\//i, 'transition.js 不应硬编码外链');
  assert.doesNotMatch(MASK_CSS, /url\(\s*["']?https?:/i);
});
