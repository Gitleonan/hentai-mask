import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const HTML = readFileSync(new URL('../src/shell/assets/index.html', import.meta.url), 'utf8');
const CORE_SOURCE = readFileSync(new URL('../src/shell/assets/js/core.js', import.meta.url), 'utf8');
const APP_SOURCE = readFileSync(new URL('../src/shell/assets/js/app.js', import.meta.url), 'utf8');

class FakeElement {
  constructor(tag, id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.children = [];
    this.parentNode = null;
    this.attrs = {};
    this.style = {};
    this.listeners = new Map();
    this.hidden = false;
    this.disabled = false;
    this.value = '';
    this._text = '';
    this.className = '';
    this.src = '';
  }

  get firstChild() {
    return this.children[0] || null;
  }

  set textContent(value) {
    this._text = String(value);
    this.children = [];
  }

  get textContent() {
    if (this.children.length === 0) return this._text;
    return this._text + this.children.map((child) => (typeof child === 'string' ? child : child.textContent)).join('');
  }

  setAttribute(name, value) {
    this.attrs[name] = String(value);
    if (name === 'hidden') this.hidden = true;
    if (name === 'src') this.src = String(value);
  }

  getAttribute(name) {
    return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null;
  }

  appendChild(child) {
    if (child && typeof child === 'object') child.parentNode = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }

  dispatch(type, init = {}) {
    const event = Object.assign({
      type,
      target: this,
      defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {},
      stopImmediatePropagation() {},
    }, init);
    for (const fn of this.listeners.get(type) || []) fn(event);
    return event;
  }

  remove() {
    if (this.parentNode) {
      this.parentNode.children = this.parentNode.children.filter((child) => child !== this);
      this.parentNode = null;
    }
  }

  focus() {}

  select() {}
}

function makeDocument() {
  const elements = new Map();
  for (const match of HTML.matchAll(/id="([^"]+)"/g)) {
    const id = match[1];
    const tag = id === 'link-input' ? 'textarea' : id === 'btn-parse' ? 'button' : 'div';
    elements.set(id, new FakeElement(tag, id));
  }
  const meta = new FakeElement('meta');
  const documentElement = new FakeElement('html');
  const body = new FakeElement('body');
  return {
    readyState: 'complete',
    documentElement,
    body,
    meta,
    elements,
    createElement: (tag) => new FakeElement(tag),
    createTextNode: (text) => String(text),
    getElementById: (id) => elements.get(id) || null,
    querySelector: (selector) => (selector.includes('theme-color') ? meta : null),
    execCommand: () => false,
  };
}

function makeBridge(overrides = {}) {
  const calls = {
    readClipboard: 0,
    writeClipboard: [],
    download: [],
    saveLivePhoto: [],
    cancelDownload: [],
    resolveRedirect: [],
    openDownloadDir: 0,
    openHentai: 0,
    syncSystemBars: [],
  };
  const bridge = Object.assign({
    readClipboard() { calls.readClipboard += 1; return 'https://v.douyin.com/abc123'; },
    writeClipboard(text) { calls.writeClipboard.push(text); },
    appVersion() { return '1.2.3 (4)'; },
    download(url, filename) { calls.download.push({ url, filename }); },
    openDownloadDir() { calls.openDownloadDir += 1; },
    syncSystemBars(color, darkIcons) { calls.syncSystemBars.push({ color, darkIcons }); },
    openHentai() { calls.openHentai += 1; },
    cancelDownload(url) { calls.cancelDownload.push(url); },
    resolveRedirect(url) { calls.resolveRedirect.push(url); },
    saveLivePhoto(stillUrl, videoUrl, backupVideoUrl, baseName) {
      calls.saveLivePhoto.push({ stillUrl, videoUrl, backupVideoUrl, baseName });
    },
  }, overrides);
  return { bridge, calls };
}

function createEnv({ bridgeOverrides = {}, storage = new Map() } = {}) {
  const doc = makeDocument();
  const { bridge, calls } = makeBridge(bridgeOverrides);
  const fetchState = { calls: [], payload: null, fail: null };
  const localStorage = {
    getItem: (key) => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => { storage.set(key, String(value)); },
    removeItem: (key) => { storage.delete(key); },
  };
  const fetchImpl = (url) => {
    fetchState.calls.push(url);
    if (fetchState.fail) return Promise.reject(fetchState.fail);
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(fetchState.payload),
    });
  };
  const sandbox = {
    URL,
    console,
    document: doc,
    localStorage,
    navigator: {},
    fetch: fetchImpl,
    setTimeout: () => 1,
    clearTimeout: () => {},
    AppBridge: bridge,
    matchMedia: () => ({ matches: false }),
  };
  sandbox.window = sandbox;
  const coreFactory = new Function('window', 'URL', 'console', CORE_SOURCE + '\nreturn window.ShellCore;');
  const core = coreFactory(sandbox, URL, console);
  const appFactory = new Function(
    'window', 'document', 'localStorage', 'navigator', 'fetch', 'setTimeout', 'clearTimeout', 'console',
    APP_SOURCE,
  );
  appFactory(sandbox, doc, localStorage, sandbox.navigator, fetchImpl, sandbox.setTimeout, sandbox.clearTimeout, console);
  return { sandbox, doc, bridge, calls, fetchState, storage, core };
}

function walk(node, out = []) {
  for (const child of node.children || []) {
    if (child && typeof child === 'object') {
      out.push(child);
      walk(child, out);
    }
  }
  return out;
}

function findButton(root, text) {
  return walk(root).find((node) => node.tagName === 'BUTTON' && node.textContent.includes(text));
}

async function flush() {
  await new Promise((resolve) => setTimeout(resolve, 0));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

function videoPayload() {
  return {
    success: true,
    data: {
      title: '演示#视频 / 1',
      kind: 'video',
      downloadVideoUrl: 'https://proxy/v.mp4',
      originDownloadVideoUrl: 'https://direct/v.mp4',
      downloadAudioUrl: 'https://proxy/a.m4a',
      originDownloadAudioUrl: 'https://direct/a.m4a',
      duration: 65,
      cover: 'https://img/cover.jpg',
    },
  };
}

test('页面初始化：版本显示、主题切换与系统栏同步', () => {
  const env = createEnv();
  assert.equal(env.doc.elements.get('version-text').textContent, '版本 1.2.3 (4)');
  assert.deepEqual(env.calls.syncSystemBars[0], { color: '#f4f8f7', darkIcons: true });

  env.doc.elements.get('theme-toggle').dispatch('click');
  assert.equal(env.doc.documentElement.getAttribute('data-theme'), 'dark');
  assert.equal(env.doc.meta.getAttribute('content'), '#0a1211');
  assert.deepEqual(env.calls.syncSystemBars.at(-1), { color: '#0a1211', darkIcons: false });
  assert.equal(env.storage.get('vdl_shell_theme_v1'), 'dark');

  env.doc.elements.get('theme-toggle').dispatch('click');
  assert.equal(env.doc.documentElement.getAttribute('data-theme'), 'light');
});

test('剪贴板读取、平台识别与打开下载目录', () => {
  const env = createEnv();
  env.doc.elements.get('action-paste').dispatch('click');
  assert.equal(env.calls.readClipboard, 1);
  assert.equal(env.doc.elements.get('link-input').value, 'https://v.douyin.com/abc123');
  assert.equal(env.doc.elements.get('platform-chip').textContent, '抖音');
  assert.equal(env.doc.elements.get('platform-chip').hidden, false);

  env.doc.elements.get('open-directory').dispatch('click');
  assert.equal(env.calls.openDownloadDir, 1);
});

test('面具输入：有桥调用 openHentai，无桥只提示不发起解析', async () => {
  const env = createEnv();
  env.doc.elements.get('link-input').value = '  Hentai ';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  assert.equal(env.calls.openHentai, 1);
  assert.equal(env.fetchState.calls.length, 0);

  const env2 = createEnv({ bridgeOverrides: { openHentai: undefined } });
  env2.doc.elements.get('link-input').value = 'hentai';
  env2.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  assert.equal(env2.fetchState.calls.length, 0);
  assert.match(env2.doc.elements.get('status-banner').textContent, /Hentai-Park/);
  assert.equal(env2.doc.elements.get('error-banner').hidden, true);
});

test('面具输入有转场模块时：先播放转场，结束后再调用 openHentai，不发起解析', async () => {
  const env = createEnv();
  const seen = { enter: 0, done: null, openAtEnter: null };
  env.sandbox.MaskTransition = {
    enter(done) {
      seen.enter += 1;
      seen.openAtEnter = env.calls.openHentai;
      seen.done = done;
      return true;
    },
  };
  env.doc.elements.get('link-input').value = 'hentai';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  assert.equal(seen.enter, 1);
  assert.equal(seen.openAtEnter, 0);
  assert.equal(env.calls.openHentai, 0);
  assert.equal(env.fetchState.calls.length, 0);
  seen.done();
  assert.equal(env.calls.openHentai, 1);
  assert.equal(env.fetchState.calls.length, 0);
});

test('普通链接解析：回车触发、视频结果、下载/备用重试、音频取消与继续、任务岛', async () => {
  const env = createEnv();
  env.fetchState.payload = videoPayload();
  const input = env.doc.elements.get('link-input');
  input.value = '复制 https://www.bilibili.com/video/BV1xx 打开';
  const keyEvent = input.dispatch('keydown', { key: 'Enter' });
  assert.equal(keyEvent.defaultPrevented, true);
  await flush();

  const url = 'https://www.bilibili.com/video/BV1xx';
  assert.equal(env.fetchState.calls[0], env.core.buildParseUrl(url));
  const result = env.doc.elements.get('result-panel');
  assert.equal(result.hidden, false);
  assert.match(result.textContent, /演示#视频/);
  assert.match(result.textContent, /哔哩哔哩/);
  assert.match(result.textContent, /1:05/);

  const history = env.doc.elements.get('history-list');
  assert.equal(history.children.length, 1);
  const stored = JSON.parse(env.storage.get('vdl_shell_history_v1'));
  assert.equal(stored[0].url, url);
  assert.equal(stored[0].platform, 'bilibili');

  findButton(result, '下载视频').dispatch('click');
  assert.deepEqual(env.calls.download[0], { url: 'https://proxy/v.mp4', filename: '演示 视频 1.mp4' });
  const dock = env.doc.elements.get('task-dock');
  assert.equal(dock.hidden, false);
  const taskList = env.doc.elements.get('task-list');
  assert.match(taskList.textContent, /排队中/);

  env.sandbox.__nativeDownload.start('https://proxy/v.mp4');
  assert.match(taskList.textContent, /下载中/);
  env.sandbox.__nativeDownload.progress('https://proxy/v.mp4', 50, 100);
  assert.match(taskList.textContent, /50 B \/ 100 B/);
  assert.match(taskList.textContent, /50%/);

  env.sandbox.__nativeDownload.done('https://proxy/v.mp4', 0, 1);
  assert.equal(env.calls.download.length, 2);
  assert.deepEqual(env.calls.download[1], { url: 'https://direct/v.mp4', filename: '演示 视频 1.mp4' });
  assert.match(taskList.textContent, /主地址失败，已切换备用地址/);
  env.sandbox.__nativeDownload.start('https://direct/v.mp4');
  env.sandbox.__nativeDownload.done('https://direct/v.mp4', 1, 1);
  assert.match(taskList.textContent, /已完成/);

  findButton(result, '提取音频').dispatch('click');
  assert.deepEqual(env.calls.download.at(-1), { url: 'https://proxy/a.m4a', filename: '演示 视频 1.m4a' });
  env.sandbox.__nativeDownload.cancelled('https://proxy/a.m4a');
  assert.match(taskList.textContent, /已取消/);
  const audioRow = taskList.children.find((row) => row.textContent.includes('.m4a'));
  assert.ok(audioRow, '应找到音频任务行');
  findButton(audioRow, '继续').dispatch('click');
  assert.deepEqual(env.calls.download.at(-1), { url: 'https://proxy/a.m4a', filename: '演示 视频 1.m4a' });

  findButton(result, '复制原链接').dispatch('click');
  assert.equal(env.calls.writeClipboard.at(-1), url);
});

test('多 P 视频可切换分 P 并下载对应地址', async () => {
  const env = createEnv();
  env.fetchState.payload = {
    success: true,
    data: {
      title: '多 P 视频',
      kind: 'video',
      isMultiPart: true,
      pages: [
        { title: '第一话', downloadVideoUrl: 'https://cdn/p1.mp4' },
        { title: '第二话', downloadVideoUrl: 'https://cdn/p2.mp4' },
      ],
    },
  };
  env.doc.elements.get('link-input').value = 'https://www.bilibili.com/video/BV1multi';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  const result = env.doc.elements.get('result-panel');
  assert.match(result.textContent, /共 2 P/);
  const part2 = findButton(result, '第二话');
  assert.ok(part2);
  part2.dispatch('click');
  findButton(result, '下载视频').dispatch('click');
  assert.deepEqual(env.calls.download.at(-1), { url: 'https://cdn/p2.mp4', filename: '多 P 视频.mp4' });
});

test('HLS 结果不提供视频下载，但可提取音频', async () => {
  const env = createEnv();
  env.fetchState.payload = {
    success: true,
    data: {
      title: 'HLS 视频',
      kind: 'video',
      downloadVideoUrl: 'https://cdn/master.m3u8',
      mediaActions: { video: 'browser-hls-download' },
      downloadAudioUrl: 'https://cdn/audio.m4a',
    },
  };
  env.doc.elements.get('link-input').value = 'https://www.youtube.com/watch?v=abc';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  const result = env.doc.elements.get('result-panel');
  assert.match(result.textContent, /HLS 分片/);
  assert.equal(findButton(result, '下载视频'), undefined);
  assert.ok(findButton(result, '提取音频'));
});

test('图文结果：网格、预览失败换备用、全部下载与实况串行队列', async () => {
  const env = createEnv();
  env.fetchState.payload = {
    success: true,
    data: {
      title: '图集#一',
      kind: 'image',
      images: [
        {
          url: 'https://img/1.jpg',
          downloadUrl: 'https://img/1-dl.jpg',
          livePhoto: { stillUrl: 'https://img/1.jpg', videoUrl: 'https://vid/1.mp4', backupVideoUrl: 'https://bak/1.mp4' },
        },
        { url: 'https://img/2.jpg', liveVideoUrl: 'https://vid/2.mp4' },
        { url: 'https://img/3.jpg', downloadUrl: 'https://img/3-dl.jpg' },
      ],
    },
  };
  env.doc.elements.get('link-input').value = 'https://www.xiaohongshu.com/explore/1';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  const result = env.doc.elements.get('result-panel');
  const images = walk(result).filter((node) => node.tagName === 'IMG');
  assert.equal(images.length, 3);
  assert.equal(images[0].src, 'https://img/1.jpg');

  images[0].dispatch('error');
  assert.equal(images[0].src, 'https://img/1-dl.jpg');

  findButton(result, '全部下载').dispatch('click');
  assert.equal(env.calls.saveLivePhoto.length, 1, '实况任务应串行，先启动第一张');
  assert.deepEqual(env.calls.saveLivePhoto[0], {
    stillUrl: 'https://img/1.jpg',
    videoUrl: 'https://vid/1.mp4',
    backupVideoUrl: 'https://bak/1.mp4',
    baseName: '图集 一-1',
  });
  assert.deepEqual(env.calls.download, [{ url: 'https://img/3.jpg', filename: '图集 一-3.jpg' }]);

  env.sandbox.__nativeDownload.done('https://img/1.jpg', 1, 1);
  assert.equal(env.calls.saveLivePhoto.length, 2, '第一张完成后启动第二张实况');
  assert.equal(env.calls.saveLivePhoto[1].stillUrl, 'https://img/2.jpg');
  assert.equal(env.calls.saveLivePhoto[1].videoUrl, 'https://vid/2.mp4');
  env.sandbox.__nativeDownload.done('https://img/2.jpg', 1, 1);

  env.sandbox.__nativeDownload.start('https://img/3.jpg');
  env.sandbox.__nativeDownload.done('https://img/3.jpg', 0, 1);
  assert.deepEqual(env.calls.download.at(-1), { url: 'https://img/3-dl.jpg', filename: '图集 一-3.jpg' });
});

test('解析历史支持查看、重试与清空', async () => {
  const env = createEnv();
  env.fetchState.payload = videoPayload();
  env.doc.elements.get('link-input').value = 'https://www.bilibili.com/video/BV1xx';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  const history = env.doc.elements.get('history-list');
  assert.equal(history.children.length, 1);

  findButton(history, '查看').dispatch('click');
  const detail = walk(history).find((node) => node.className === 'history-detail');
  assert.equal(detail.hidden, false);

  findButton(history, '重试').dispatch('click');
  await flush();
  assert.equal(env.fetchState.calls.length, 2);

  env.doc.elements.get('history-clear').dispatch('click');
  assert.equal(history.children.length, 0);
  assert.equal(env.doc.elements.get('history-empty').hidden, false);
  assert.equal(env.storage.get('vdl_shell_history_v1'), '[]');
});

test('抖音短链先走原生 resolveRedirect 并归一分享链接', async () => {
  const env = createEnv();
  env.fetchState.payload = videoPayload();
  const target = 'https://www.iesdouyin.com/share/note/123456/?region=CN';
  env.bridge.resolveRedirect = (url) => {
    env.calls.resolveRedirect.push(url);
    env.sandbox.__nativeResolved({ ok: true, url: target });
  };
  env.doc.elements.get('link-input').value = 'v.douyin.com/abc123';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  assert.deepEqual(env.calls.resolveRedirect, ['https://v.douyin.com/abc123']);
  assert.equal(env.fetchState.calls[0], env.core.buildParseUrl('https://www.iesdouyin.com/share/note/123456/'));
  const stored = JSON.parse(env.storage.get('vdl_shell_history_v1'));
  assert.equal(stored[0].url, 'https://www.iesdouyin.com/share/note/123456/');
  assert.equal(stored[0].platform, 'douyin');
});

test('解析失败显示错误且不产生假结果', async () => {
  const env = createEnv();
  env.fetchState.payload = { success: false, error: '链接已过期' };
  env.doc.elements.get('link-input').value = 'https://example.com/video/1';
  env.doc.elements.get('btn-parse').dispatch('click');
  await flush();
  const error = env.doc.elements.get('error-banner');
  assert.equal(error.hidden, false);
  assert.match(error.textContent, /链接已过期/);
  assert.equal(env.doc.elements.get('result-panel').hidden, true);
  assert.equal(env.storage.get('vdl_shell_history_v1'), undefined);
});
