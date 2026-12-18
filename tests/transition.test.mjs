import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SOURCE = readFileSync(new URL('../src/shell/assets/js/transition.js', import.meta.url), 'utf8');

class ClassList {
  constructor() { this.set = new Set(); }
  add(...names) { names.forEach((name) => this.set.add(name)); }
  remove(...names) { names.forEach((name) => this.set.delete(name)); }
  contains(name) { return this.set.has(name); }
}

function makeStyle(overrides = {}) {
  return Object.assign({
    backgroundColor: '#ffffff',
    borderTopLeftRadius: '12px',
    borderTopWidth: '1px',
    borderTopColor: '#d3e2de',
    color: '#10201d',
    fontSize: '14px',
    fontFamily: 'sans-serif',
    fontWeight: '600',
    display: 'block',
    visibility: 'visible',
    getPropertyValue() { return ''; },
  }, overrides);
}

class FakeElement {
  constructor(tag = 'DIV', id = '') {
    this.tagName = tag.toUpperCase();
    this.id = id;
    this.classList = new ClassList();
    this.style = {};
    this.attrs = {};
    this.value = '';
    this.placeholder = '';
    this.textContent = '';
    this.innerText = '';
    this.computed = makeStyle();
    this._rect = { left: 20, top: 40, width: 260, height: 48, right: 280, bottom: 88 };
  }
  getBoundingClientRect() { return this._rect; }
  getAttribute(name) { return Object.prototype.hasOwnProperty.call(this.attrs, name) ? this.attrs[name] : null; }
  setAttribute(name, value) { this.attrs[name] = String(value); }
}

function makeCtx() {
  const calls = { drawImage: 0, fillText: 0, fill: 0, stroke: 0, clip: 0, transform: 0 };
  const ctx = {
    calls,
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    lineCap: 'butt',
    lineJoin: 'miter',
    setTransform() {},
    clearRect() {},
    fillRect() {},
    save() {},
    restore() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    closePath() {},
    arcTo() {},
    arc() {},
    rect() {},
    fill() { calls.fill += 1; },
    stroke() { calls.stroke += 1; },
    clip() { calls.clip += 1; },
    transform() { calls.transform += 1; },
    drawImage() { calls.drawImage += 1; },
    translate() {},
    scale() {},
    fillText() { calls.fillText += 1; },
    measureText(text) { return { width: String(text).length * 7 }; },
    createRadialGradient() { return { addColorStop() {} }; },
  };
  return ctx;
}

class FakeCanvas extends FakeElement {
  constructor() {
    super('CANVAS');
    this.width = 0;
    this.height = 0;
    this.ctx = makeCtx();
    this.failContext = false;
  }
  getContext(type) {
    if (type !== '2d') return null;
    return this.failContext ? null : this.ctx;
  }
}

function createEnv(options = {}) {
  const { reducedMotion = false, missingFx = false, failContext = false, dark = false } = options;
  let nowValue = 0;
  let viewportW = 390;
  let viewportH = 780;
  const rafQueue = new Map();
  const winListeners = new Map();
  let nextRafId = 1;
  const bars = [];
  const createdCanvases = [];

  const palette = dark ? {
    '--bg': '#121019', '--bg-sink': '#0C0A12', '--surface': '#1B1826',
    '--surface-2': '#241F32', '--surface-3': '#2E2840', '--text': '#F0EEF7',
    '--text-2': '#B8B2CC', '--text-3': '#8F88A8', '--line': '#302A42',
    '--accent': '#6C5CE7', '--accent-ink': '#B9AEFF', '--accent-wash': 'rgba(155,140,255,0.16)',
    '--on-accent': '#17122B', '--solid': '#F0EEF7', '--on-solid': '#121019',
  } : {
    '--bg': '#F5F4FA', '--bg-sink': '#EAE8F2', '--surface': '#FFFFFF',
    '--surface-2': '#F2F1F8', '--surface-3': '#E7E5F1', '--text': '#1C1A26',
    '--text-2': '#5A5570', '--text-3': '#66636F', '--line': '#ECEAF4',
    '--accent': '#6C5CE7', '--accent-ink': '#5B4BD6', '--accent-wash': 'rgba(108,92,231,0.10)',
    '--on-accent': '#FFFFFF', '--solid': '#1C1A26', '--on-solid': '#F5F4FA',
  };

  const docEl = new FakeElement('HTML');
  docEl.attrs['data-theme'] = dark ? 'dark' : 'light';
  docEl.clientWidth = viewportW;
  docEl.clientHeight = viewportH;
  docEl.computed = makeStyle({
    getPropertyValue(name) { return palette[name] || ''; },
  });

  const fx = new FakeElement('DIV', 'mask-fx');
  const reveal = new FakeElement('DIV', 'mask-fx-reveal');
  const canvas = new FakeCanvas();
  canvas.id = 'mask-fx-canvas';
  canvas.failContext = failContext;

  const btn = new FakeElement('BUTTON', 'btn-parse');
  btn.textContent = '解析';
  btn.innerText = '解析';
  btn._rect = { left: 300, top: 220, width: 70, height: 36, right: 370, bottom: 256 };

  const input = new FakeElement('TEXTAREA', 'link-input');
  input.value = 'hentai';
  input._rect = { left: 28, top: 160, width: 334, height: 84, right: 362, bottom: 244 };

  const app = new FakeElement('DIV');
  app._rect = { left: 0, top: 0, width: viewportW, height: viewportH, right: viewportW, bottom: viewportH };
  const appbar = new FakeElement('HEADER');
  appbar._rect = { left: 0, top: 0, width: viewportW, height: 64, right: viewportW, bottom: 64 };
  appbar.computed = makeStyle({ backgroundColor: '#F5F4FA', borderTopWidth: '0px', borderTopColor: 'transparent' });
  const logo = new FakeElement('IMG');
  logo.complete = true;
  logo.naturalWidth = 1;
  logo._rect = { left: 18, top: 16, width: 36, height: 36, right: 54, bottom: 52 };
  const brandTitle = new FakeElement('DIV');
  brandTitle.textContent = 'Video Downloader';
  brandTitle._rect = { left: 65, top: 14, width: 150, height: 20, right: 215, bottom: 34 };
  const brandSub = new FakeElement('DIV');
  brandSub.textContent = '抖音 · 小红书 · B站 · YouTube · X · Instagram';
  brandSub.computed = makeStyle({ fontSize: '11px', color: '#66636F' });
  brandSub._rect = { left: 65, top: 37, width: 230, height: 16, right: 295, bottom: 53 };
  const h1 = new FakeElement('H1');
  h1.textContent = '把喜欢的视频留在手机里';
  h1._rect = { left: 18, top: 128, width: 320, height: 68, right: 338, bottom: 196 };
  h1.computed = makeStyle({ fontSize: '26px', fontWeight: '700', color: '#1C1A26' });
  const em = new FakeElement('EM');
  em.textContent = '留在手机里';
  em._rect = { left: 160, top: 162, width: 110, height: 32, right: 270, bottom: 194 };
  em.computed = makeStyle({ fontSize: '26px', color: '#5B4BD6' });
  h1.querySelector = (selector) => (selector === 'em' ? em : null);
  const heroP = new FakeElement('P');
  heroP.textContent = '复制抖音、小红书、哔哩哔哩、YouTube、X 或 Instagram 的分享链接，粘贴到下方即可解析下载。';
  heroP.computed = makeStyle({ fontSize: '13.5px', color: '#5A5570' });
  heroP._rect = { left: 18, top: 204, width: 330, height: 44, right: 348, bottom: 248 };
  const chip = new FakeElement('BUTTON');
  chip.textContent = '全部';
  chip.classList.add('on');
  chip._rect = { left: 18, top: 262, width: 52, height: 32, right: 70, bottom: 294 };
  const composer = new FakeElement('DIV');
  composer._rect = { left: 18, top: 310, width: 354, height: 190, right: 372, bottom: 500 };
  const composerLabel = new FakeElement('DIV');
  composerLabel.textContent = '粘贴分享内容';
  composerLabel._rect = { left: 30, top: 318, width: 100, height: 18, right: 130, bottom: 336 };
  const send = new FakeElement('BUTTON');
  send.textContent = '解析';
  send.computed = makeStyle({ backgroundColor: '#1C1A26', color: '#F5F4FA' });
  send._rect = { left: 302, top: 448, width: 58, height: 36, right: 360, bottom: 484 };
  const tabbar = new FakeElement('NAV');
  tabbar._rect = { left: 0, top: 724, width: viewportW, height: 56, right: viewportW, bottom: 780 };
  const tab = new FakeElement('BUTTON');
  tab.textContent = '下载';
  tab.classList.add('active');
  tab._rect = { left: 8, top: 730, width: 120, height: 44, right: 128, bottom: 774 };

  const elements = {
    'mask-fx': missingFx ? null : fx,
    'mask-fx-reveal': missingFx ? null : reveal,
    'mask-fx-canvas': missingFx ? null : canvas,
    'btn-parse': btn,
    'link-input': input,
  };

  const doc = {
    readyState: 'complete',
    documentElement: docEl,
    body: docEl,
    getElementById(id) { return elements[id] || null; },
    querySelector(selector) {
      if (selector === '.brand-mark img') return logo;
      if (selector === '.brand-title') return brandTitle;
      if (selector === '.brand-sub') return brandSub;
      if (selector === '.composer-label') return composerLabel;
      if (selector === '.send-btn') return send;
      if (selector === '.app') return app;
      if (selector === '.hero h1') return h1;
      if (selector === '.hero p') return heroP;
      return null;
    },
    querySelectorAll(selector) {
      if (selector === '.appbar') return [appbar];
      if (selector === '.composer') return [composer];
      if (selector === '.chip') return [chip];
      if (selector === '.chip.on') return [chip];
      if (selector === '.send-btn') return [send];
      if (selector === '.tabbar') return [tabbar];
      if (selector === '.tab') return [tab];
      if (selector === '.tab.active') return [tab];
      if (selector === 'button') return [btn, send];
      if (selector === '.hero h1') return [h1];
      return [];
    },
    createElement(tag) {
      if (String(tag).toLowerCase() === 'canvas') {
        const c = new FakeCanvas();
        createdCanvases.push(c);
        return c;
      }
      return new FakeElement(tag);
    },
  };

  const sandbox = {
    console,
    document: doc,
    get innerWidth() { return viewportW; },
    get innerHeight() { return viewportH; },
    devicePixelRatio: 2,
    performance: { now: () => nowValue },
    requestAnimationFrame(cb) {
      const id = nextRafId;
      nextRafId += 1;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) { rafQueue.delete(id); },
    setTimeout() { return 0; },
    clearTimeout() {},
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      if (!winListeners.has(type)) return;
      winListeners.set(type, winListeners.get(type).filter((fn2) => fn2 !== fn));
    },
    matchMedia() { return { matches: reducedMotion }; },
    getComputedStyle(el) { return el && el.computed ? el.computed : makeStyle(); },
    AppBridge: {
      syncSystemBars(color, darkIcons) { bars.push({ color, darkIcons }); },
    },
  };
  sandbox.window = sandbox;

  vm.runInNewContext(SOURCE, sandbox, { filename: 'transition.js' });

  function frame(dt) {
    nowValue += dt;
    const pending = Array.from(rafQueue.values());
    rafQueue.clear();
    for (const cb of pending) cb(nowValue);
  }

  function advance(totalMs, stepMs = 50) {
    let elapsed = 0;
    while (elapsed < totalMs && rafQueue.size > 0) {
      const dt = Math.min(stepMs, totalMs - elapsed);
      frame(dt);
      elapsed += dt;
    }
    return elapsed;
  }

  function setViewport(w, h) {
    viewportW = w;
    viewportH = h;
    docEl.clientWidth = w;
    docEl.clientHeight = h;
    app._rect = { left: 0, top: 0, width: w, height: h, right: w, bottom: h };
    for (const fn of winListeners.get('resize') || []) fn();
  }

  return {
    sandbox,
    doc,
    docEl,
    fx,
    reveal,
    canvas,
    btn,
    input,
    bars,
    createdCanvases,
    rafQueue,
    frame,
    advance,
    setViewport,
    api: sandbox.MaskTransition,
    now: () => nowValue,
  };
}

test('transition.js 语法可解析并暴露约定接口', () => {
  assert.doesNotThrow(() => new vm.Script(SOURCE, { filename: 'transition.js' }));
  const env = createEnv();
  assert.equal(typeof env.sandbox.MaskTransition.enter, 'function');
  assert.equal(typeof env.sandbox.MaskTransition.returnFromHentai, 'function');
  assert.equal(typeof env.sandbox.MaskTransition.cancel, 'function');
  assert.equal(typeof env.sandbox.MaskTransition.isActive, 'function');
  assert.equal(typeof env.sandbox.MaskTransition.phase, 'function');
  assert.equal(typeof env.sandbox.__maskReturn, 'function');
  assert.equal(env.api.phase(), 'idle');
  assert.equal(env.api.isActive(), false);
});

test('正向转场：全屏瓷壳动画在结束时才回调进入 Hentai-Park', () => {
  const env = createEnv();
  const events = [];
  let finished = 0;
  const result = env.api.enter(() => {
    finished += 1;
    events.push('callback');
  });
  assert.equal(result, true);
  assert.equal(finished, 0);
  assert.equal(env.api.phase(), 'forward');
  assert.equal(env.api.isActive(), true);
  assert.equal(env.fx.classList.contains('is-active'), true);
  assert.equal(env.fx.classList.contains('is-veiled'), false);
  assert.equal(env.docEl.classList.contains('mask-transitioning'), true);
  assert.equal(env.canvas.width, 780);
  assert.equal(env.canvas.height, 1560);
  assert.equal(env.canvas.style.width, '100%');
  assert.equal(env.canvas.style.height, '100%');
  assert.deepEqual(env.bars[0], { color: '#0b0814', darkIcons: false });

  // 初始帧已开始绘制瓷片表面
  assert.ok(env.canvas.ctx.calls.drawImage > 0, '应绘制页面快照与品牌图片');
  assert.ok(env.createdCanvases[0].ctx.calls.fillText > 0, '应绘制原始页面文本');
  env.advance(600, 100);
  assert.ok(env.canvas.ctx.calls.fill > 0, '开裂后应绘制瓷片光影与背面');
  assert.ok(env.canvas.ctx.calls.stroke > 0, '裂纹与瓷片边缘应被绘制');

  env.advance(800, 100);
  assert.equal(finished, 0, '转场未结束前不应进入 Hentai-Park');
  assert.equal(env.api.phase(), 'forward');
  assert.equal(env.fx.classList.contains('is-active'), true);

  env.advance(300, 100);
  assert.equal(finished, 1);
  assert.equal(env.api.phase(), 'veiled');
  assert.equal(env.api.isActive(), true);
  assert.equal(env.fx.classList.contains('is-active'), true);
  assert.equal(env.fx.classList.contains('is-veiled'), true);
  assert.equal(env.rafQueue.size, 0);

  // 未返回前重复进入应拒绝
  assert.equal(env.api.enter(() => {}), false);
  assert.equal(env.api.returnFromHentai(), true);
  assert.equal(env.api.phase(), 'reverse');
  assert.equal(env.fx.classList.contains('is-veiled'), false);
});

test('反向转场：返回壳页面时戴回面具并清理状态与系统栏', () => {
  const env = createEnv();
  let finished = 0;
  env.api.enter(() => { finished += 1; });
  env.advance(1700);
  assert.equal(finished, 1);
  assert.equal(env.api.phase(), 'veiled');

  assert.equal(env.sandbox.__maskReturn(), true);
  assert.equal(env.api.phase(), 'reverse');
  assert.equal(env.api.isActive(), true);
  env.advance(600, 100);
  assert.equal(env.api.phase(), 'reverse');
  assert.equal(env.fx.classList.contains('is-active'), true);

  env.advance(600, 100);
  assert.equal(env.api.phase(), 'idle');
  assert.equal(env.api.isActive(), false);
  assert.equal(env.fx.classList.contains('is-active'), false);
  assert.equal(env.fx.classList.contains('is-veiled'), false);
  assert.equal(env.docEl.classList.contains('mask-transitioning'), false);
  assert.deepEqual(env.bars.at(-1), { color: '#F5F4FA', darkIcons: true });
  assert.equal(env.rafQueue.size, 0);

  // 空闲时返回调用无效
  assert.equal(env.api.returnFromHentai(), false);
  assert.equal(env.sandbox.__maskReturn(), false);
});

test('取消转场：不触发进入回调并恢复页面与系统栏', () => {
  const env = createEnv();
  let finished = 0;
  env.api.enter(() => { finished += 1; });
  env.advance(500, 100);
  assert.equal(env.api.phase(), 'forward');
  env.api.cancel();
  assert.equal(env.api.phase(), 'idle');
  assert.equal(env.api.isActive(), false);
  assert.equal(finished, 0);
  assert.equal(env.rafQueue.size, 0);
  assert.equal(env.fx.classList.contains('is-active'), false);
  assert.equal(env.docEl.classList.contains('mask-transitioning'), false);
  assert.deepEqual(env.bars.at(-1), { color: '#F5F4FA', darkIcons: true });
});

test('深色主题返回时恢复深色系统栏', () => {
  const env = createEnv({ dark: true });
  env.api.enter(() => {});
  env.advance(1700);
  env.api.returnFromHentai();
  env.advance(1100);
  assert.equal(env.api.phase(), 'idle');
  assert.deepEqual(env.bars.at(-1), { color: '#121019', darkIcons: false });
});

test('减弱动效：跳过动画并立即进入', () => {
  const env = createEnv({ reducedMotion: true });
  let finished = 0;
  assert.equal(env.api.enter(() => { finished += 1; }), true);
  assert.equal(finished, 1);
  assert.equal(env.api.phase(), 'idle');
  assert.equal(env.api.isActive(), false);
  assert.equal(env.fx.classList.contains('is-active'), false);
  assert.equal(env.bars.length, 0);
  assert.equal(env.rafQueue.size, 0);
});

test('缺少转场节点或画布上下文时直接进入，不阻塞跳转', () => {
  const missing = createEnv({ missingFx: true });
  let a = 0;
  missing.api.enter(() => { a += 1; });
  assert.equal(a, 1);
  assert.equal(missing.api.phase(), 'idle');

  const noCtx = createEnv({ failContext: true });
  let b = 0;
  noCtx.api.enter(() => { b += 1; });
  assert.equal(b, 1);
  assert.equal(noCtx.api.phase(), 'idle');
  assert.equal(noCtx.fx.classList.contains('is-active'), false);
  assert.equal(noCtx.rafQueue.size, 0);
});

test('键盘收起导致视口变高时，画布与网格按全屏重新测量', () => {
  const env = createEnv();
  env.setViewport(390, 360);
  let finished = 0;
  env.api.enter(() => { finished += 1; });
  assert.equal(env.canvas.width, 780);
  assert.equal(env.canvas.height, 720, '初始按当前视口高度');
  assert.equal(env.api.phase(), 'forward');

  env.setViewport(390, 780);
  assert.equal(env.canvas.width, 780);
  assert.equal(env.canvas.height, 1560, '视口恢复后应重新测量为全屏');
  assert.equal(env.canvas.style.height, '100%');
  assert.equal(env.api.phase(), 'forward');

  env.advance(1800);
  assert.equal(finished, 1);
  assert.equal(env.api.phase(), 'veiled');
});
