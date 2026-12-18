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
  const rafQueue = new Map();
  let nextRafId = 1;
  const bars = [];

  const docEl = new FakeElement('HTML');
  docEl.attrs['data-theme'] = dark ? 'dark' : 'light';
  docEl.computed = makeStyle({
    getPropertyValue(name) {
      if (name === '--bg') return dark ? '#0a1211' : '#f4f8f7';
      if (name === '--surface') return '#ffffff';
      if (name === '--text') return '#10201d';
      if (name === '--text-muted') return '#526661';
      if (name === '--line') return '#d3e2de';
      if (name === '--accent') return '#0f766e';
      if (name === '--accent-soft') return '#d9f3ef';
      return '';
    },
  });

  const fx = new FakeElement('DIV', 'mask-fx');
  const reveal = new FakeElement('DIV', 'mask-fx-reveal');
  const canvas = new FakeCanvas();
  canvas.id = 'mask-fx-canvas';
  canvas.failContext = failContext;

  const btn = new FakeElement('BUTTON', 'btn-parse');
  btn.textContent = '解析';
  btn.innerText = '解析';
  btn._rect = { left: 210, top: 220, width: 150, height: 48, right: 360, bottom: 268 };

  const input = new FakeElement('TEXTAREA', 'link-input');
  input.value = 'hentai';
  input._rect = { left: 16, top: 120, width: 358, height: 96, right: 374, bottom: 216 };

  const panel = new FakeElement('SECTION');
  panel._rect = { left: 12, top: 100, width: 366, height: 300, right: 378, bottom: 400 };
  const brand = new FakeElement('DIV');
  brand._rect = { left: 24, top: 24, width: 44, height: 44, right: 68, bottom: 68 };
  const status = new FakeElement('DIV');
  status.textContent = '就绪';
  status._rect = { left: 16, top: 420, width: 358, height: 40, right: 374, bottom: 460 };
  const tag = new FakeElement('SPAN');
  tag.textContent = '面具入口';
  tag._rect = { left: 16, top: 80, width: 90, height: 28, right: 106, bottom: 108 };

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
      if (selector === '.brand-mark') return brand;
      return null;
    },
    querySelectorAll(selector) {
      if (selector.startsWith('.panel')) return [panel];
      if (selector === 'button') return [btn];
      if (selector === '.tag, .platform-chip, .task-badge') return [tag];
      if (selector.includes('.status-banner')) return [status];
      if (selector.includes('.url-input')) return [input];
      return [];
    },
    createElement(tag) {
      if (String(tag).toLowerCase() === 'canvas') return new FakeCanvas();
      return new FakeElement(tag);
    },
  };

  const sandbox = {
    console,
    document: doc,
    innerWidth: 390,
    innerHeight: 780,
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
    kickTimeout() { return 0; },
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
    rafQueue,
    frame,
    advance,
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
  assert.equal(env.canvas.style.width, '390px');
  assert.equal(env.canvas.style.height, '780px');
  assert.deepEqual(env.bars[0], { color: '#07110f', darkIcons: false });

  // 初始帧已开始绘制瓷片表面
  assert.ok(env.canvas.ctx.calls.drawImage > 0);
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
  assert.deepEqual(env.bars.at(-1), { color: '#f4f8f7', darkIcons: true });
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
  assert.deepEqual(env.bars.at(-1), { color: '#f4f8f7', darkIcons: true });
});

test('深色主题返回时恢复深色系统栏', () => {
  const env = createEnv({ dark: true });
  env.api.enter(() => {});
  env.advance(1700);
  env.api.returnFromHentai();
  env.advance(1100);
  assert.equal(env.api.phase(), 'idle');
  assert.deepEqual(env.bars.at(-1), { color: '#0a1211', darkIcons: false });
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
