import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const MASK_PATH = new URL('../src/shell/assets/js/mask.js', import.meta.url);
const source = readFileSync(MASK_PATH, 'utf8');

function makeNode(id, parentNode = null) {
  return { id, parentNode, listeners: [] };
}

function createEnv(value = '', withBridge = true) {
  const calls = { hentai: 0, appParse: 0, hideKeyboard: 0, blur: 0 };
  const doc = makeNode('#document');
  const input = makeNode('link-input', null);
  input.value = value;
  const parseButton = makeNode('btn-parse', null);
  const svgChild = makeNode('svg', parseButton);
  const other = makeNode('other', null);
  doc.listeners = [];
  doc.readyState = 'complete';
  doc.activeElement = input;
  input.blur = () => { calls.blur += 1; };
  doc.addEventListener = (type, fn, capture) => {
    doc.listeners.push({ type, fn, capture: Boolean(capture) });
  };
  doc.getElementById = (id) => {
    if (id === 'link-input') return input;
    if (id === 'btn-parse') return parseButton;
    return null;
  };

  const sandbox = { document: doc, console };
  sandbox.window = sandbox;
  if (withBridge) {
    sandbox.AppBridge = {
      openHentai() { calls.hentai += 1; },
      hideKeyboard() { calls.hideKeyboard += 1; },
    };
  }
  vm.runInNewContext(source, sandbox, { filename: 'mask.js' });

  // 模拟 video-downloader app.js 原有监听：按钮点击解析；输入框仅 Ctrl/Cmd+Enter 解析。
  parseButton.listeners.push({ type: 'click', capture: false, fn: () => { calls.appParse += 1; } });
  input.listeners.push({
    type: 'keydown',
    capture: false,
    fn: (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') calls.appParse += 1;
    },
  });

  function fire(target, type, init = {}) {
    const event = {
      type,
      target,
      key: init.key,
      keyCode: init.keyCode,
      ctrlKey: Boolean(init.ctrlKey),
      metaKey: Boolean(init.metaKey),
      defaultPrevented: false,
      propagationStopped: false,
      immediateStopped: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.propagationStopped = true; },
      stopImmediatePropagation() {
        this.propagationStopped = true;
        this.immediateStopped = true;
      },
    };
    const path = [];
    for (let node = target; node; node = node.parentNode) path.push(node);
    path.push(doc);
    path.reverse(); // document -> ... -> target

    const invoke = (node, phase) => {
      for (const listener of node.listeners) {
        if (event.immediateStopped) return;
        if (listener.type !== type) continue;
        if (phase === 'capture' && !listener.capture) continue;
        if (phase === 'bubble' && listener.capture) continue;
        listener.fn(event);
        if (event.immediateStopped) return;
      }
    };

    for (let i = 0; i < path.length - 1; i += 1) {
      if (event.propagationStopped) return event;
      invoke(path[i], 'capture');
    }
    if (event.propagationStopped) return event;
    invoke(target, 'target');
    if (event.propagationStopped) return event;
    for (let i = path.length - 2; i >= 0; i -= 1) {
      if (event.propagationStopped) return event;
      invoke(path[i], 'bubble');
    }
    return event;
  }

  return { sandbox, doc, input, parseButton, svgChild, other, calls, fire };
}

test('mask.js 语法可解析', () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'mask.js' }));
});

test('isMaskTrigger 忽略大小写与首尾空白，只匹配 hentai', () => {
  const env = createEnv();
  const { isMaskTrigger } = env.sandbox.__hentaiMask;
  for (const value of ['hentai', 'Hentai', 'HENTAI', '  hentai  ', '\n\tHeNtAi\r\n']) {
    assert.equal(isMaskTrigger(value), true, `应匹配：${JSON.stringify(value)}`);
  }
  for (const value of ['', '   ', 'hentai2', 'hen tai', 'my hentai', 'https://example.com/hentai', 'https://v.douyin.com/abc', 'hentai!', null, undefined, 123]) {
    assert.equal(isMaskTrigger(value), false, `不应匹配：${JSON.stringify(value)}`);
  }
});

test('监听器以捕获阶段注册在 document 上', () => {
  const env = createEnv('hentai');
  const click = env.doc.listeners.find((l) => l.type === 'click');
  const keydown = env.doc.listeners.find((l) => l.type === 'keydown');
  assert.ok(click && click.capture);
  assert.ok(keydown && keydown.capture);
});

test('输入 hentai 点击解析：只调用原生桥，不触发原始解析', () => {
  for (const value of ['hentai', ' Hentai ', '\nHENTAI\t']) {
    const env = createEnv(value);
    const event = env.fire(env.parseButton, 'click');
    assert.equal(env.calls.hentai, 1, `应调用 openHentai：${JSON.stringify(value)}`);
    assert.equal(env.calls.appParse, 0, `不应触发原始解析：${JSON.stringify(value)}`);
    assert.equal(event.defaultPrevented, true);
  }
});

test('点击解析按钮内的图标子节点同样触发', () => {
  const env = createEnv('hentai');
  env.fire(env.svgChild, 'click');
  assert.equal(env.calls.hentai, 1);
  assert.equal(env.calls.appParse, 0);
});

test('输入 hentai 按回车：只调用原生桥，不触发原始解析', () => {
  for (const init of [{ key: 'Enter' }, { key: 'Enter', ctrlKey: true }, { key: 'Enter', metaKey: true }]) {
    const env = createEnv('  Hentai  ');
    const event = env.fire(env.input, 'keydown', init);
    assert.equal(env.calls.hentai, 1, JSON.stringify(init));
    assert.equal(env.calls.appParse, 0, JSON.stringify(init));
    assert.equal(event.defaultPrevented, true);
  }
});

test('普通链接点击解析走原始逻辑', () => {
  const env = createEnv('https://v.douyin.com/xxxx');
  const event = env.fire(env.parseButton, 'click');
  assert.equal(env.calls.hentai, 0);
  assert.equal(env.calls.appParse, 1);
  assert.equal(event.defaultPrevented, false);
});

test('普通输入按回车不拦截，保持原行为', () => {
  const env = createEnv('https://example.com/video');
  const plain = env.fire(env.input, 'keydown', { key: 'Enter' });
  assert.equal(env.calls.hentai, 0);
  assert.equal(env.calls.appParse, 0);
  assert.equal(plain.defaultPrevented, false);

  const combo = env.fire(env.input, 'keydown', { key: 'Enter', ctrlKey: true });
  assert.equal(env.calls.hentai, 0);
  assert.equal(env.calls.appParse, 1, '普通链接 Ctrl+Enter 仍走原始解析');
  assert.equal(combo.defaultPrevented, false);
});

test('近似输入不触发，且点击/回车之外的事件不触发', () => {
  const env = createEnv('hentai2');
  env.fire(env.parseButton, 'click');
  env.fire(env.input, 'keydown', { key: 'Enter' });
  assert.equal(env.calls.hentai, 0);

  const env2 = createEnv('hentai');
  env2.fire(env2.parseButton, 'keydown', { key: 'Enter' });
  env2.fire(env2.other, 'click');
  env2.fire(env2.input, 'keydown', { key: 'a' });
  assert.equal(env2.calls.hentai, 0);
  assert.equal(env2.calls.appParse, 0);
});

test('缺少原生桥时不拦截（页面不在壳内时保持原行为）', () => {
  const env = createEnv('hentai', false);
  const event = env.fire(env.parseButton, 'click');
  assert.equal(env.calls.appParse, 1);
  assert.equal(event.defaultPrevented, false);
});

test('有转场模块时先播放转场，结束后再调用原生桥', () => {
  const env = createEnv('hentai');
  const seen = { enter: 0, done: null, hentaiAtEnter: null };
  env.sandbox.MaskTransition = {
    enter(done) {
      seen.enter += 1;
      seen.hentaiAtEnter = env.calls.hentai;
      seen.done = done;
      return true;
    },
  };
  const event = env.fire(env.parseButton, 'click');
  assert.equal(seen.enter, 1);
  assert.equal(seen.hentaiAtEnter, 0, '转场播放前不应调用 openHentai');
  assert.equal(env.calls.appParse, 0);
  assert.equal(event.defaultPrevented, true);
  assert.equal(typeof seen.done, 'function');
  seen.done();
  assert.equal(env.calls.hentai, 1);
});

test('转场模块抛错时退回直接调用原生桥', () => {
  const env = createEnv('hentai');
  env.sandbox.MaskTransition = { enter() { throw new Error('boom'); } };
  const event = env.fire(env.parseButton, 'click');
  assert.equal(env.calls.hentai, 1);
  assert.equal(env.calls.appParse, 0);
  assert.equal(event.defaultPrevented, true);
});

test('有转场时先收起键盘并等待视口恢复，再启动转场；等待期间重复点击不重复触发', () => {
  const env = createEnv('hentai');
  const timers = [];
  env.sandbox.setTimeout = (fn, ms) => {
    timers.push({ fn, ms });
    return timers.length;
  };
  const seen = { enter: 0, done: null };
  env.sandbox.MaskTransition = {
    enter(done) {
      seen.enter += 1;
      seen.done = done;
      return true;
    },
  };
  const first = env.fire(env.parseButton, 'click');
  assert.equal(first.defaultPrevented, true);
  assert.equal(env.calls.blur, 1);
  assert.equal(env.calls.hideKeyboard, 1);
  assert.equal(timers.length, 1);
  assert.equal(timers[0].ms, 180);
  assert.equal(seen.enter, 0, '应等键盘收起后再测量并启动转场');
  assert.equal(env.calls.hentai, 0);

  const second = env.fire(env.parseButton, 'click');
  assert.equal(second.defaultPrevented, true);
  assert.equal(timers.length, 1, '等待期间重复点击不重复排程');
  assert.equal(env.calls.hideKeyboard, 1);

  timers[0].fn();
  assert.equal(seen.enter, 1);
  assert.equal(env.calls.hentai, 0);
  assert.equal(env.calls.appParse, 0);
  seen.done();
  assert.equal(env.calls.hentai, 1);
});
