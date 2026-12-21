import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../src/shell/assets/js/shell-update.js', import.meta.url), 'utf8');
const API = 'https://api.github.com/repos/Gitleonan/hentai-mask/releases/latest';
const SHA = 'a'.repeat(64);

class FakeElement {
  constructor(tag) {
    this.tagName = String(tag).toUpperCase();
    this.id = '';
    this.className = '';
    this.children = [];
    this.parentNode = null;
    this.attributes = {};
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.style = {};
    this._text = '';
    this.innerHTML = '';
  }
  set textContent(value) { this._text = String(value); }
  get textContent() {
    if (this.children.length && !this._text) return this.children.map((c) => c.textContent).join('');
    return this._text;
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attributes, name) ? this.attributes[name] : null; }
  appendChild(child) { child.parentNode = this; this.children.push(child); return child; }
  insertBefore(child, ref) {
    child.parentNode = this;
    const index = this.children.indexOf(ref);
    if (index < 0) this.children.push(child); else this.children.splice(index, 0, child);
    return child;
  }
  querySelector(selector) {
    if (selector === '.about-card') {
      return this.children.find((c) => c.className.split(/\s+/).includes('about-card')) || null;
    }
    return null;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  dispatch(type, init = {}) {
    const event = Object.assign({
      type,
      target: this,
      key: '',
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
    }, init);
    for (const fn of this.listeners.get(type) || []) fn(event);
    return event;
  }
}

function findByText(node, predicate) {
  if (predicate(node)) return node;
  for (const child of node.children) {
    const found = findByText(child, predicate);
    if (found) return found;
  }
  return null;
}
function findById(node, id) {
  if (node.id === id) return node;
  for (const child of node.children) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

function releasePayload(overrides = {}) {
  const tag = overrides.tag || 'v0.2.2';
  const name = `Video.Downloader-${tag}.apk`;
  return Object.assign({
    tag_name: tag,
    draft: false,
    prerelease: false,
    body: '## 更新\n- 修复问题\n- 提升稳定性\n衍生自 [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park)',
    assets: [{
      name,
      size: 12345678,
      digest: `sha256:${SHA}`,
      browser_download_url: `https://github.com/Gitleonan/hentai-mask/releases/download/${tag}/${name}`,
    }],
  }, overrides.fields || {});
}

function createEnv(options = {}) {
  const {
    payload = releasePayload(),
    appVersion = '0.2.1 (201)',
    bridge = true,
    fetchImpl,
    storage = new Map(),
  } = options;
  const fetchCalls = [];
  const timers = [];
  const downloads = [];
  const doc = {
    readyState: 'complete',
    body: new FakeElement('body'),
    createElement: (tag) => new FakeElement(tag),
    getElementById(id) { return findById(doc.body, id); },
    addEventListener() {},
  };
  const pageMe = new FakeElement('section');
  pageMe.id = 'page-me';
  const about = new FakeElement('div');
  about.className = 'about-card';
  pageMe.appendChild(about);
  doc.body.appendChild(pageMe);

  const localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => { storage.set(key, String(value)); },
    removeItem: (key) => { storage.delete(key); },
  };
  const sandbox = {
    console,
    document: doc,
    localStorage,
    navigator: { onLine: true },
    setTimeout: (fn, ms) => { timers.push({ fn, ms }); return timers.length; },
    clearTimeout() {},
    fetch: (url, init) => {
      fetchCalls.push({ url, init });
      if (fetchImpl) return fetchImpl(url, init);
      return Promise.resolve({
        ok: true,
        status: 200,
        headers: { get: (name) => (name.toLowerCase() === 'etag' ? 'W/"test-etag"' : null) },
        json: () => Promise.resolve(payload),
      });
    },
  };
  sandbox.window = sandbox;
  if (bridge) {
    sandbox.AppBridge = {
      appVersion: () => appVersion,
      downloadUpdate(url, sha256, size, version) { downloads.push({ url, sha256, size, version }); },
    };
  }
  vm.runInNewContext(SOURCE, sandbox, { filename: 'shell-update.js' });
  return {
    sandbox, doc, pageMe, storage, timers, fetchCalls, downloads,
    api: sandbox.__shellUpdate,
    progress: sandbox.__shellUpdateProgress,
  };
}

async function flush() {
  for (let i = 0; i < 6; i += 1) await Promise.resolve();
}

test('shell-update.js 语法可解析并暴露版本解析工具', () => {
  assert.doesNotThrow(() => new vm.Script(SOURCE, { filename: 'shell-update.js' }));
  const env = createEnv();
  const api = env.api;
  assert.deepEqual(Array.from(api.parseSemver('v1.2.3')), [1, 2, 3]);
  assert.deepEqual(Array.from(api.parseSemver('0.2.1')), [0, 2, 1]);
  assert.equal(api.parseSemver('1.2'), null);
  assert.equal(api.compareVersions('0.2.2', '0.2.1'), 1);
  assert.equal(api.compareVersions('0.2.1', '0.2.1'), 0);
  assert.equal(api.compareVersions('0.2.0', '0.2.1'), -1);
  assert.equal(api.compareVersions('0.10.0', '0.9.9'), 1);
});

test('parseRelease 只接受带版本号的 Video.Downloader-vX.Y.Z.apk 与有效 SHA-256 的正式版', () => {
  const env = createEnv();
  const api = env.api;
  const info = api.parseRelease(releasePayload());
  assert.equal(info.version, '0.2.2');
  assert.equal(info.sha256, SHA);
  assert.equal(info.size, 12345678);
  assert.equal(info.name, 'Video.Downloader-v0.2.2.apk');
  assert.match(info.url, /releases\/download\/v0\.2\.2\/Video\.Downloader-v0\.2\.2\.apk$/);
  assert.match(info.notes, /修复问题/);

  assert.equal(api.parseRelease(releasePayload({ fields: { draft: true } })), null);
  assert.equal(api.parseRelease(releasePayload({ fields: { prerelease: true } })), null);
  assert.equal(api.parseRelease(releasePayload({ fields: { tag_name: '0.2.2' } })), null);
  assert.equal(api.parseRelease(releasePayload({ tag_name: 'v0.2.2', fields: { assets: [] } })), null);
  const wrongName = releasePayload();
  wrongName.assets[0].name = 'other.apk';
  assert.equal(api.parseRelease(wrongName), null);
  const wrongVersionName = releasePayload();
  wrongVersionName.assets[0].name = 'Video.Downloader-v0.2.1.apk';
  assert.equal(api.parseRelease(wrongVersionName), null);
  const legacyName = releasePayload();
  legacyName.assets[0].name = 'Video.Downloader.apk';
  assert.equal(api.parseRelease(legacyName), null);
  const wrongUrl = releasePayload();
  wrongUrl.assets[0].browser_download_url = 'https://example.com/Video.Downloader-v0.2.2.apk';
  assert.equal(api.parseRelease(wrongUrl), null);
  const badDigest = releasePayload();
  badDigest.assets[0].digest = 'sha256:abc';
  assert.equal(api.parseRelease(badDigest), null);
  const badSize = releasePayload();
  badSize.assets[0].size = 0;
  assert.equal(api.parseRelease(badSize), null);
});

test('我的页注入检查更新入口，并显示当前版本', () => {
  const env = createEnv();
  const row = env.doc.getElementById('shell-update-row');
  assert.ok(row, '应注入检查更新行');
  assert.equal(row.parentNode.className, 'set-group');
  const label = env.doc.getElementById('shell-update-label');
  assert.equal(label.textContent, '当前版本 v0.2.1');
});

test('无原生桥或浏览器预览时不注入入口', () => {
  const env = createEnv({ bridge: false });
  assert.equal(env.doc.getElementById('shell-update-row'), null);
});

test('启动后自动检查：发现新版打开弹层，下载调用原生桥并响应进度', async () => {
  const env = createEnv();
  assert.equal(env.timers.length, 1);
  assert.equal(env.timers[0].ms, 1200);
  env.timers[0].fn();
  await flush();

  assert.equal(env.fetchCalls.length, 1);
  assert.equal(env.fetchCalls[0].url, API);
  assert.equal(env.fetchCalls[0].init.headers.Accept, 'application/vnd.github+json');
  const modal = env.doc.getElementById('shell-update-modal');
  assert.ok(modal);
  assert.equal(modal.hidden, false);
  assert.equal(env.doc.getElementById('shell-update-title').textContent, '发现新版本 v0.2.2');
  assert.match(env.doc.getElementById('shell-update-versions').textContent, /当前版本 v0\.2\.1.*最新版本 v0\.2\.2/);
  assert.equal(env.doc.getElementById('shell-update-label').textContent, '发现新版本 v0.2.2');
  const notesText = env.doc.getElementById('shell-update-notes').textContent;
  assert.equal(/hentai|twobirdsfly|mask/i.test(notesText), false, '外壳更新弹层不得暴露里层项目信息');
  assert.match(notesText, /修复问题/);

  env.doc.getElementById('shell-update-install').dispatch('click');
  assert.equal(env.downloads.length, 1);
  assert.deepEqual(env.downloads[0], {
    url: 'https://github.com/Gitleonan/hentai-mask/releases/download/v0.2.2/Video.Downloader-v0.2.2.apk',
    sha256: SHA,
    size: 12345678,
    version: '0.2.2',
  });

  env.progress({ phase: 'downloading', received: 6172839, total: 12345678 });
  assert.match(env.doc.getElementById('shell-update-message').textContent, /正在下载更新… 50%/);
  assert.equal(env.doc.getElementById('shell-update-bar').style.width, '50%');

  env.progress({ phase: 'verifying' });
  assert.match(env.doc.getElementById('shell-update-message').textContent, /正在校验安装包/);

  env.progress({ phase: 'permission', message: '需要权限' });
  const install = env.doc.getElementById('shell-update-install');
  assert.equal(install.disabled, false);
  assert.equal(install.textContent, '继续安装');
  assert.equal(env.doc.getElementById('shell-update-message').textContent, '需要权限');

  env.progress({ phase: 'done' });
  assert.match(env.doc.getElementById('shell-update-message').textContent, /已调起系统安装/);
  assert.equal(install.disabled, true);
});

test('下载失败显示错误并可重试；不再提醒记住版本', async () => {
  const env = createEnv();
  env.timers[0].fn();
  await flush();
  env.doc.getElementById('shell-update-install').dispatch('click');
  env.progress({ phase: 'error', message: '无法下载或安装更新，请稍后重试' });
  const install = env.doc.getElementById('shell-update-install');
  assert.equal(install.textContent, '重试');
  assert.equal(install.disabled, false);
  assert.equal(env.doc.getElementById('shell-update-message').textContent, '无法下载或安装更新，请稍后重试');
  install.dispatch('click');
  assert.equal(env.downloads.length, 2);
  env.progress({ phase: 'error', message: '失败' });

  env.doc.getElementById('shell-update-ignore').dispatch('click');
  assert.equal(env.doc.getElementById('shell-update-modal').hidden, true);
  assert.equal(env.storage.get('vdl_ignored_update_v1'), '0.2.2');

  // 已忽略的版本再次自动检查时不再弹窗
  const env2 = createEnv({ storage: new Map([['vdl_ignored_update_v1', '0.2.2']]) });
  env2.timers[0].fn();
  await flush();
  assert.equal(env2.doc.getElementById('shell-update-modal'), null);
});

test('手动检查：已是最新、失败提示与 304 缓存复用', async () => {
  const latest = createEnv({ payload: releasePayload({ tag: 'v0.2.1' }) });
  latest.doc.getElementById('shell-update-row').dispatch('click');
  await flush();
  assert.equal(latest.fetchCalls.length, 1);
  assert.equal(latest.doc.getElementById('shell-update-label').textContent, '已是最新版本 · v0.2.1');
  assert.equal(latest.doc.getElementById('shell-update-modal'), null);

  const failed = createEnv({ fetchImpl: () => Promise.reject(new Error('offline')) });
  failed.doc.getElementById('shell-update-row').dispatch('click');
  await flush();
  assert.equal(failed.doc.getElementById('shell-update-label').textContent, '检查失败，点击重试');

  const cachedStorage = new Map();
  const first = createEnv({ storage: cachedStorage });
  first.doc.getElementById('shell-update-row').dispatch('click');
  await flush();
  assert.equal(first.fetchCalls.length, 1);
  assert.ok(cachedStorage.get('vdl_update_cache_v1'));
  const second = createEnv({
    storage: cachedStorage,
    fetchImpl: (url, init) => {
      assert.equal(init.headers['If-None-Match'], 'W/"test-etag"');
      return Promise.resolve({ ok: false, status: 304, headers: { get: () => null } });
    },
  });
  second.doc.getElementById('shell-update-row').dispatch('click');
  await flush();
  assert.equal(second.doc.getElementById('shell-update-title').textContent, '发现新版本 v0.2.2');
});

test('自动检查在 6 小时内复用本地缓存，不再请求接口', async () => {
  const cachedRelease = {
    tag: 'v0.2.2', version: '0.2.2',
    url: 'https://github.com/Gitleonan/hentai-mask/releases/download/v0.2.2/Video.Downloader-v0.2.2.apk',
    sha256: SHA, size: 12345678, notes: 'notes',
  };
  const storage = new Map([
    ['vdl_update_cache_v1', JSON.stringify({ etag: 'x', release: cachedRelease, at: Date.now() })],
    ['vdl_update_checked_at_v1', String(Date.now())],
  ]);
  const env = createEnv({ storage });
  env.timers[0].fn();
  await flush();
  assert.equal(env.fetchCalls.length, 0);
  assert.equal(env.doc.getElementById('shell-update-title').textContent, '发现新版本 v0.2.2');
});

test('发布工作流：自动跟随上游 Release、版本 +1、发布说明仅「修复了一些问题」', () => {
  const root = new URL('..', import.meta.url);
  const releaseYml = readFileSync(new URL('.github/workflows/release.yml', root), 'utf8');
  const syncYml = readFileSync(new URL('.github/workflows/upstream-sync.yml', root), 'utf8');

  assert.match(syncYml, /cron:\s*'\*\/30 \* \* \* \*'/);
  assert.match(syncYml, /twobirdsfly\/Hentai-Park/);
  assert.match(syncYml, /Gitleonan\/video-downloader/);
  assert.match(syncYml, /releases\?per_page=30/);
  assert.match(syncYml, /sort -V \| tail -1/);
  assert.match(syncYml, /git -C "\$sub" checkout --detach/);
  assert.match(syncYml, /bash src\/scripts\/prepare-build\.sh/);
  assert.match(syncYml, /node --test tests\/\*\.test\.mjs/);
  assert.match(syncYml, /patch=\$\(\(10#\$patch \+ 1\)\)/);
  assert.match(syncYml, /git push origin main/);
  assert.match(syncYml, /git push origin "\$next"/);
  assert.match(syncYml, /gh workflow run release\.yml[\s\S]*--ref "\$next"[\s\S]*-f "version=\$\{next#v\}" -f publish=true/);
  assert.match(syncYml, /chore\/upstream-sync/);
  assert.match(syncYml, /permissions:\s*\n\s+contents: write\s*\n\s+pull-requests: write\s*\n\s+actions: write/);
  assert.match(syncYml, /git config user\.name "github-actions\[bot\]"[\s\S]*git commit -m "chore: 同步上游 Release（需人工适配）"/);

  assert.match(releaseYml, /publish:\s*\n\s+description:/);
  assert.match(releaseYml, /INPUT_PUBLISH/);
  assert.match(releaseYml, /if \[ "\$\{INPUT_PUBLISH:-false\}" = "true" \]; then\s*\n\s+publish=true/);
  assert.match(releaseYml, /release-notes\.md <<'EOF'\s*\n\s+修复了一些问题。\s*\n\s+EOF/);
  assert.match(releaseYml, /apk="dist\/Video\.Downloader-v\$\{VERSION\}\.apk"/);
  assert.match(releaseYml, /path: dist\/Video\.Downloader-v\*\.apk/);
  assert.doesNotMatch(releaseYml, /dist\/Video\.Downloader\.apk/);
  assert.doesNotMatch(releaseYml, /Video\.Downloader\.apk/);
  const notesStart = releaseYml.indexOf("release-notes.md <<'EOF'");
  const notesEnd = releaseYml.indexOf('\n          EOF', notesStart);
  assert.notEqual(notesStart, -1);
  const notesBlock = releaseYml.slice(notesStart, notesEnd);
  assert.equal(/hentai|twobirdsfly|mask|sha256|versionName/i.test(notesBlock), false, '发布说明不得包含敏感或多余信息');
  const notesText = releaseYml.match(/release-notes\.md <<'EOF'\n\s+([^\n]+)\n\s+EOF/)?.[1]?.trim();
  assert.equal(notesText, '修复了一些问题。', '发布说明必须是纯文本，不含 Markdown 标记');
  assert.doesNotMatch(notesText || '', /[#*_`\[\]<>-]/, '发布说明不得使用 Markdown 格式');
  assert.equal(/sha256|衍生自|twobirdsfly/i.test(releaseYml.slice(releaseYml.indexOf('创建 GitHub Release'), releaseYml.indexOf('创建 GitHub Release') + 1200)), false);
});
