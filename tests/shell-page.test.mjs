import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SHELL = join(ROOT, 'src/shell');
const SHELL_ASSETS = join(SHELL, 'assets');
const SHELL_RES = join(SHELL, 'res');
const VD_ASSETS = join(ROOT, 'src/upstream/video-downloader/app/src/main/assets');
const VD_RES = join(ROOT, 'src/upstream/video-downloader/app/src/main/res');

const HTML = readFileSync(join(SHELL_ASSETS, 'index.html'), 'utf8');
const CSS = readFileSync(join(SHELL_ASSETS, 'css/style.css'), 'utf8');
const APP_JS = readFileSync(join(SHELL_ASSETS, 'js/app.js'), 'utf8');
const CORE_JS = readFileSync(join(SHELL_ASSETS, 'js/core.js'), 'utf8');
const MASK_JS = readFileSync(join(SHELL_ASSETS, 'js/mask.js'), 'utf8');
const TRANSITION_JS = readFileSync(join(SHELL_ASSETS, 'js/transition.js'), 'utf8');

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

function pngSize(path) {
  const bytes = readFileSync(path);
  assert.equal(bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])), true, `${path} PNG 签名无效`);
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), bytes };
}

test('自有 H5 页面结构包含面具入口与核心交互控件', () => {
  assert.match(HTML, /id="link-input"/);
  assert.match(HTML, /id="btn-parse"/);
  for (const id of [
    'theme-toggle', 'action-paste', 'action-clear', 'platform-chip', 'status-banner',
    'error-banner', 'loading-panel', 'result-panel', 'history-list', 'history-clear',
    'open-directory', 'task-dock', 'task-toggle', 'task-panel', 'task-list', 'version-text',
    'mask-fx', 'mask-fx-reveal', 'mask-fx-canvas',
  ]) {
    assert.match(HTML, new RegExp(`id="${id}"`), `缺少控件 #${id}`);
  }
  assert.match(HTML, /<script src="js\/core\.js"><\/script>/);
  assert.match(HTML, /<script src="js\/transition\.js"><\/script>/);
  assert.match(HTML, /<script src="js\/mask\.js"><\/script>/);
  assert.match(HTML, /<script src="js\/app\.js"><\/script>/);
  assert.match(HTML, /lang="zh-CN"/);
  assert.match(HTML, /viewport-fit=cover/);
  assert.match(HTML, /<svg[^>]*class="brand-mark"/, '应包含自绘内联 SVG 标识');
  assert.match(HTML, /aria-label=/);
});

test('自有页面离线自包含，无外链资源', () => {
  assert.doesNotMatch(HTML, /(?:src|href)\s*=\s*["']https?:\/\//i, 'HTML 不应引用外链资源');
  assert.doesNotMatch(HTML, /<link[^>]+rel="stylesheet"[^>]+https?:/i);
  assert.doesNotMatch(HTML, /<img[^>]+src="https?:/i);
  assert.doesNotMatch(CSS, /@import\b/i);
  assert.doesNotMatch(CSS, /url\(\s*["']?https?:/i);
  assert.doesNotMatch(APP_JS, /https?:\/\//i, 'app.js 不应硬编码外链');
  assert.doesNotMatch(TRANSITION_JS, /https?:\/\//i, 'transition.js 不应硬编码外链');
  const apiLiterals = CORE_JS.match(/https?:\/\/[^\s'"]+/g) ?? [];
  assert.deepEqual(apiLiterals, ['https://downloader-api.bhwa233.com/api/parse?url=']);
});

test('页面脚本接入原生桥与真实下载事件，无假进度定时器', () => {
  for (const marker of [
    'AppBridge', '__nativeDownload', 'start:', 'progress:', 'done:', 'cancelled:',
    'saveLivePhoto', 'resolveRedirect', '__nativeResolved', 'syncSystemBars',
    'readClipboard', 'writeClipboard', 'openDownloadDir', 'appVersion', 'openHentai',
    'cancelDownload', 'core.buildParseUrl', 'core.HISTORY_KEY', 'core.THEME_KEY',
    'localStorage',
  ]) {
    assert.equal(APP_JS.includes(marker), true, `app.js 缺少 ${marker}`);
  }
  assert.doesNotMatch(APP_JS, /setInterval\s*\(/, '不得用定时器伪造下载进度');
  assert.match(APP_JS, /isMaskValue\(raw\)[\s\S]*openHentai/);
  assert.match(APP_JS, /无法连接解析服务|解析失败/);
  assert.match(APP_JS, /HLS 分片/);
  assert.match(APP_JS, /浏览器预览无法保存文件|网页预览/);
});

test('页面样式支持安全区、深浅主题与无障碍', () => {
  assert.match(CSS, /var\(--safe-t,\s*env\(safe-area-inset-top/);
  assert.match(CSS, /var\(--safe-b,\s*env\(safe-area-inset-bottom/);
  assert.match(CSS, /:root\[data-theme="dark"\]/);
  assert.match(CSS, /:focus-visible/);
  assert.match(CSS, /prefers-reduced-motion/);
});

test('自有 H5 与图标不含 video-downloader/galaxy-downloader 素材', () => {
  const vdFiles = listFiles(VD_ASSETS);
  const shellFiles = listFiles(SHELL_ASSETS);
  const vdHashes = new Set(vdFiles.map((rel) => readFileSync(join(VD_ASSETS, rel)).toString('base64')));
  for (const rel of shellFiles) {
    const bytes = readFileSync(join(SHELL_ASSETS, rel));
    assert.equal(vdHashes.has(bytes.toString('base64')), false, `壳文件与 video-downloader 素材字节相同：${rel}`);
  }
  for (const rel of ['index.html', 'css/style.css', 'js/app.js']) {
    assert.equal(existsSync(join(VD_ASSETS, rel)), true);
    assert.equal(
      readFileSync(join(SHELL_ASSETS, rel)).equals(readFileSync(join(VD_ASSETS, rel))),
      false,
      `不应复用 video-downloader 的 ${rel}`,
    );
  }
  for (const rel of ['js/download.js', 'js/shared.js', 'img/logo.png', 'img/bilibili.svg', 'img/youtube.svg']) {
    assert.equal(existsSync(join(SHELL_ASSETS, rel)), false, `不应复制 video-downloader 资源 ${rel}`);
  }
  for (const text of [HTML, CSS, APP_JS, CORE_JS, MASK_JS, TRANSITION_JS].join('\n')) {
    // 上面已去重，这里检查易被误复制的原页面标识与文案片段。
    for (const marker of ['galaxy_parse_count_v1', 'galaxy-downloader', 'video-downloader', 'PLATFORM_META', 'paste-card', 'send-btn', 'composer-label']) {
      assert.equal(text.includes(marker), false, `页面仍残留标记 ${marker}`);
    }
  }
});

test('自有图标资源齐全：adaptive icon、矢量前景、密度 PNG 与配色', () => {
  const adaptive = readFileSync(join(SHELL_RES, 'mipmap-anydpi-v26/ic_launcher.xml'), 'utf8');
  const adaptiveRound = readFileSync(join(SHELL_RES, 'mipmap-anydpi-v26/ic_launcher_round.xml'), 'utf8');
  for (const xml of [adaptive, adaptiveRound]) {
    assert.match(xml, /@color\/shell_icon_background/);
    assert.match(xml, /@drawable\/shell_icon_foreground/);
  }
  const vector = readFileSync(join(SHELL_RES, 'drawable/shell_icon_foreground.xml'), 'utf8');
  assert.match(vector, /<vector\b/);
  assert.match(vector, /android:viewportWidth="108"/);
  assert.match(vector, /android:strokeColor="#FFFFFF"/);
  assert.match(vector, /android:fillColor="#FFFFFF"/);

  const colors = readFileSync(join(SHELL_RES, 'values/colors.xml'), 'utf8');
  assert.match(colors, /name="paper"/);
  assert.match(colors, /name="ic_launcher_background">#0F766E</);
  assert.match(colors, /name="shell_icon_background">#0F766E</);
  assert.equal(colors === readFileSync(join(VD_RES, 'values/colors.xml'), 'utf8'), false);

  const densities = [
    ['mdpi', 48, 108],
    ['hdpi', 72, 162],
    ['xhdpi', 96, 216],
    ['xxhdpi', 144, 324],
    ['xxxhdpi', 192, 432],
  ];
  for (const [density, legacy, foreground] of densities) {
    for (const [fileName, size] of [
      ['ic_launcher.png', legacy],
      ['ic_launcher_round.png', legacy],
      ['ic_launcher_foreground.png', foreground],
    ]) {
      const ours = join(SHELL_RES, `mipmap-${density}`, fileName);
      assert.equal(existsSync(ours), true, `缺少 ${density}/${fileName}`);
      const info = pngSize(ours);
      assert.equal(info.width, size, `${density}/${fileName} 宽度`);
      assert.equal(info.height, size, `${density}/${fileName} 高度`);
      const upstream = join(VD_RES, `mipmap-${density}`, fileName);
      if (existsSync(upstream)) {
        assert.equal(info.bytes.equals(readFileSync(upstream)), false, `图标与 video-downloader 相同：${density}/${fileName}`);
      }
    }
    assert.equal(
      readFileSync(join(SHELL_RES, `mipmap-${density}/ic_launcher.png`)).equals(
        readFileSync(join(SHELL_RES, `mipmap-${density}/ic_launcher_round.png`)),
      ),
      false,
      '方形与圆形图标不应相同',
    );
  }
  assert.equal(existsSync(join(SHELL_RES, 'drawable/ic_launcher_fg.xml')), false, '不得覆盖 Hentai-Park 通知图标');
});

test('图标生成脚本无第三方依赖且可重复生成一致 PNG', () => {
  const scriptPath = join(SHELL, 'tools/generate-icons.mjs');
  const script = readFileSync(scriptPath, 'utf8');
  const imports = [...script.matchAll(/from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]);
  for (const spec of imports) {
    assert.equal(spec.startsWith('node:'), true, `生成脚本不应依赖第三方包：${spec}`);
  }
  const tmp = mkdtempSync(join(tmpdir(), 'vdl-icons-'));
  try {
    const result = spawnSync(process.execPath, [scriptPath, tmp], { encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    const generated = listFiles(tmp).filter((rel) => rel.endsWith('.png'));
    const committed = listFiles(SHELL_RES).filter((rel) => rel.endsWith('.png'));
    assert.deepEqual(generated, committed);
    for (const rel of committed) {
      assert.equal(
        readFileSync(join(tmp, rel)).equals(readFileSync(join(SHELL_RES, rel))),
        true,
        `生成结果与已提交图标不一致：${rel}`,
      );
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('mask.js 监听目标与新页面 ID 匹配', () => {
  assert.match(MASK_JS, /getElementById\('link-input'\)/);
  assert.match(MASK_JS, /contains\(event\.target, 'btn-parse'\)/);
  assert.match(HTML, /id="link-input"/);
  assert.match(HTML, /id="btn-parse"/);
  assert.match(MASK_JS, /MaskTransition/);
  assert.match(TRANSITION_JS, /Delaunay|buildMesh/);
  assert.match(TRANSITION_JS, /MaskTransition/);
  assert.match(TRANSITION_JS, /__maskReturn/);
  assert.match(TRANSITION_JS, /prefers-reduced-motion/);
});

test('面具转场样式与结构完整：全屏覆盖、碎裂画布、揭示层与减弱动效', () => {
  assert.match(CSS, /\.mask-fx\s*\{[^}]*position:\s*fixed;[^}]*inset:\s*0;[^}]*z-index:/);
  assert.match(CSS, /\.mask-fx\.is-active\s*\{\s*display:\s*block;/);
  assert.match(CSS, /\.mask-fx-canvas\s*\{/);
  assert.match(CSS, /\.mask-fx-reveal\s*\{/);
  assert.match(HTML, /id="mask-fx-canvas"/);
  assert.match(HTML, /id="mask-fx-reveal"/);
  assert.match(TRANSITION_JS, /renderSurfaceSnapshot/);
  assert.match(TRANSITION_JS, /renderPorcelainFrame/);
  assert.match(TRANSITION_JS, /returnFromHentai/);
});
