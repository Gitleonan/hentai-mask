/* 面具钩子：在壳输入框输入 hentai 并点击解析或回车时，拦截原始解析并调用原生桥打开 Hentai-Park。
 * 其他输入不拦截，保持壳原有的解析行为；页面本身不显示任何口令提示。 */
(function (root, doc) {
  'use strict';

  var pendingEnter = false;

  function isMaskTrigger(value) {
    return typeof value === 'string' && value.trim().toLowerCase() === 'hentai';
  }

  function contains(node, id) {
    while (node) {
      if (node.id === id) return true;
      node = node.parentNode;
    }
    return false;
  }

  /* 收起键盘并等 WebView 从 adjustResize 的半屏高度恢复，再测量并播放转场。 */
  function hideKeyboard() {
    var active = doc && doc.activeElement;
    if (active && typeof active.blur === 'function') {
      try { active.blur(); } catch (_) {}
    }
    var bridge = root && root.AppBridge;
    if (bridge && typeof bridge.hideKeyboard === 'function') {
      try { bridge.hideKeyboard(); } catch (_) {}
    }
  }

  function openViaBridge() {
    var bridge = root && root.AppBridge;
    if (!bridge || typeof bridge.openHentai !== 'function') return false;
    var transition = root && root.MaskTransition;
    if (transition && typeof transition.enter === 'function') {
      if (pendingEnter) return true;
      pendingEnter = true;
      hideKeyboard();
      var go = function () {
        try { bridge.openHentai(); } catch (_) {}
      };
      var run = function () {
        pendingEnter = false;
        try {
          transition.enter(go);
        } catch (_) {
          // 转场出错时退回直接打开
          go();
        }
      };
      if (typeof root.setTimeout === 'function') {
        root.setTimeout(run, 180);
      } else {
        run();
      }
      return true;
    }
    bridge.openHentai();
    return true;
  }

  function block(event) {
    if (event.preventDefault) event.preventDefault();
    if (event.stopPropagation) event.stopPropagation();
    if (event.stopImmediatePropagation) event.stopImmediatePropagation();
  }

  function inputValue() {
    var input = doc && doc.getElementById ? doc.getElementById('link-input') : null;
    return input ? input.value : '';
  }

  function install(target) {
    if (!target || target.__hentaiMaskInstalled) return;
    target.__hentaiMaskInstalled = true;

    target.addEventListener('click', function (event) {
      if (!contains(event.target, 'btn-parse')) return;
      if (!isMaskTrigger(inputValue())) return;
      if (!openViaBridge()) return;
      block(event);
    }, true);

    target.addEventListener('keydown', function (event) {
      if (event.key !== 'Enter' && event.keyCode !== 13) return;
      var input = target.getElementById ? target.getElementById('link-input') : null;
      if (!input || event.target !== input) return;
      if (!isMaskTrigger(input.value)) return;
      if (!openViaBridge()) return;
      block(event);
    }, true);
  }

  if (root) {
    root.__hentaiMask = { isMaskTrigger: isMaskTrigger, install: install };
  }
  if (doc) {
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', function () { install(doc); });
    } else {
      install(doc);
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, typeof document !== 'undefined' ? document : null);
