/* 面具转场：输入口令后播放「瓷壳碎裂 · 卸下面具」动画，再进入 Hentai-Park；返回时反向戴回面具。
 * 页面内离线自包含；几何、物理与矢量绘制均在本文件完成，不依赖外部库。 */
(function (root, doc) {
  'use strict';

  var FORWARD_MS = 1600;
  var REVERSE_MS = 1050;
  var DARK_BACKDROP = '#0b0814';

  var state = {
    phase: 'idle',        // idle | forward | veiled | reverse
    progress: 0,
    rafId: 0,
    startedAt: 0,
    W: 0,
    H: 0,
    dpr: 1,
    ctx: null,
    snapshot: null,
    snapCtx: null,
    shards: [],
    dustMotes: [],
    originX: 0,
    originY: 0,
    maxCornerDist: 1,
    onEnter: null
  };

  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function smoothstep(e0, e1, x) {
    var t = clamp((x - e0) / (e1 - e0), 0, 1);
    return t * t * (3 - 2 * t);
  }
  function easeOutCubic(t) { return 1 - Math.pow(1 - t, 3); }
  function easeInOutCubic(t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  }
  function now() {
    return root.performance && typeof root.performance.now === 'function'
      ? root.performance.now()
      : Date.now();
  }
  function raf(fn) {
    if (typeof root.requestAnimationFrame === 'function') return root.requestAnimationFrame(fn);
    return root.setTimeout(function () { fn(now()); }, 16);
  }
  function caf(id) {
    if (!id) return;
    if (typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(id);
    else if (typeof root.clearTimeout === 'function') root.clearTimeout(id);
  }
  function createRng(seed) {
    var s = seed >>> 0;
    return function () {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function getDoc() {
    return doc || (root && root.document) || null;
  }
  function byId(id) {
    var d = getDoc();
    return d && typeof d.getElementById === 'function' ? d.getElementById(id) : null;
  }
  function getEls() {
    return {
      fx: byId('mask-fx'),
      canvas: byId('mask-fx-canvas'),
      reveal: byId('mask-fx-reveal')
    };
  }
  function css(el, name) {
    try {
      return root.getComputedStyle ? root.getComputedStyle(el) : null;
    } catch (_) {
      return null;
    }
  }
  function syncBars(color, darkIcons) {
    try {
      var bridge = root.AppBridge;
      if (bridge && typeof bridge.syncSystemBars === 'function') {
        bridge.syncSystemBars(color, darkIcons);
      }
    } catch (_) {}
  }
  function restoreBars() {
    try {
      var style = css(getDoc() && getDoc().documentElement);
      var bg = style && typeof style.getPropertyValue === 'function'
        ? style.getPropertyValue('--bg').trim()
        : '';
      var dark = getDoc() && getDoc().documentElement
        ? getDoc().documentElement.getAttribute('data-theme') === 'dark'
        : false;
      if (bg) syncBars(bg, !dark);
    } catch (_) {}
  }

  /* ========================= 颜色与快照绘制工具 ========================= */
  function parseHex(color) {
    var value = String(color || '').trim();
    var m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value);
    if (!m) return null;
    var hex = m[1];
    if (hex.length === 3) hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
    return {
      r: parseInt(hex.slice(0, 2), 16),
      g: parseInt(hex.slice(2, 4), 16),
      b: parseInt(hex.slice(4, 6), 16)
    };
  }
  function rgbaOf(color, alpha) {
    var hex = parseHex(color);
    if (!hex) return color || 'transparent';
    return 'rgba(' + hex.r + ',' + hex.g + ',' + hex.b + ',' + alpha + ')';
  }
  function colorVisible(color) {
    if (!color) return false;
    var text = String(color).trim().toLowerCase();
    if (text === 'transparent' || text === 'none') return false;
    var m = /^rgba?\([^,]+,[^,]+,[^,]+(?:,\s*([0-9.]+))?\)$/.exec(text);
    if (m && m[1] !== undefined && Number(m[1]) === 0) return false;
    return true;
  }
  function getTheme() {
    var d = getDoc();
    var rootEl = d && d.documentElement;
    var style = css(rootEl);
    var dark = !!(rootEl && rootEl.getAttribute('data-theme') === 'dark');
    function v(name, fallback) {
      var value = style && typeof style.getPropertyValue === 'function' ? style.getPropertyValue(name).trim() : '';
      return value || fallback;
    }
    return {
      dark: dark,
      bg: v('--bg', dark ? '#121019' : '#F5F4FA'),
      bgSink: v('--bg-sink', dark ? '#0C0A12' : '#EAE8F2'),
      surface: v('--surface', dark ? '#1B1826' : '#FFFFFF'),
      surface2: v('--surface-2', dark ? '#241F32' : '#F2F1F8'),
      surface3: v('--surface-3', dark ? '#2E2840' : '#E7E5F1'),
      text: v('--text', dark ? '#F0EEF7' : '#1C1A26'),
      text2: v('--text-2', dark ? '#B8B2CC' : '#5A5570'),
      text3: v('--text-3', dark ? '#8F88A8' : '#66636F'),
      line: v('--line', dark ? '#302A42' : '#ECEAF4'),
      accent: v('--accent', '#6C5CE7'),
      accentInk: v('--accent-ink', dark ? '#B9AEFF' : '#5B4BD6'),
      accentWash: v('--accent-wash', 'rgba(108, 92, 231, 0.10)'),
      onAccent: v('--on-accent', '#FFFFFF'),
      solid: v('--solid', dark ? '#F0EEF7' : '#1C1A26'),
      onSolid: v('--on-solid', dark ? '#121019' : '#F5F4FA')
    };
  }
  function visibleRect(el) {
    if (!el || typeof el.getBoundingClientRect !== 'function') return null;
    var r = el.getBoundingClientRect();
    if (!r || r.width < 1 || r.height < 1) return null;
    var style = css(el);
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return null;
    if (r.bottom < 0 || r.top > state.H || r.right < 0 || r.left > state.W) return null;
    return r;
  }
  function all(selector) {
    var d = getDoc();
    if (!d || typeof d.querySelectorAll !== 'function') return [];
    try {
      return Array.prototype.slice.call(d.querySelectorAll(selector));
    } catch (_) {
      return [];
    }
  }
  function one(selector) {
    var d = getDoc();
    if (!d || typeof d.querySelector !== 'function') return null;
    try { return d.querySelector(selector); } catch (_) { return null; }
  }
  function roundRectPath(ctx, x, y, w, h, r) {
    var rr = Math.max(0, Math.min(r || 0, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }
  function clipRect(ctx, r) {
    ctx.beginPath();
    ctx.rect(Math.max(0, r.left - 1), Math.max(0, r.top - 1), r.width + 2, r.height + 2);
    ctx.clip();
  }
  function fontOf(el, style, fallback) {
    if (style && style.font) return style.font;
    var weight = (style && style.fontWeight) || '400';
    var size = (style && style.fontSize) || '14px';
    var family = (style && style.fontFamily) || '-apple-system, "PingFang SC", sans-serif';
    void el;
    return weight + ' ' + size + ' ' + (family || fallback || 'sans-serif');
  }
  function paintBox(ctx, el, fallbackFill) {
    var r = visibleRect(el);
    if (!r) return null;
    var style = css(el);
    var radius = style ? (parseFloat(style.borderTopLeftRadius) || 0) : 0;
    var fill = style && colorVisible(style.backgroundColor) ? style.backgroundColor : (fallbackFill || '');
    if (fill) {
      roundRectPath(ctx, r.left, r.top, r.width, r.height, radius);
      ctx.fillStyle = fill;
      ctx.fill();
    }
    var bw = style ? parseFloat(style.borderTopWidth) || 0 : 0;
    var borderColor = style && colorVisible(style.borderTopColor) ? style.borderTopColor : '';
    if (bw > 0 && borderColor) {
      roundRectPath(ctx, r.left + bw / 2, r.top + bw / 2, r.width - bw, r.height - bw, Math.max(0, radius - bw / 2));
      ctx.strokeStyle = borderColor;
      ctx.lineWidth = bw;
      ctx.stroke();
    }
    return r;
  }
  function fitText(ctx, text, maxWidth) {
    var value = String(text || '').replace(/\s+/g, ' ').trim();
    if (!value) return '';
    if (maxWidth <= 0) return '';
    if (ctx.measureText(value).width <= maxWidth) return value;
    var ellipsis = '…';
    var lo = 0;
    var hi = value.length;
    while (lo < hi) {
      var mid = Math.ceil((lo + hi) / 2);
      if (ctx.measureText(value.slice(0, mid) + ellipsis).width <= maxWidth) lo = mid;
      else hi = mid - 1;
    }
    return lo > 0 ? value.slice(0, lo) + ellipsis : '';
  }
  function drawLine(ctx, text, r, opts) {
    var style = css(r.el);
    var font = fontOf(r.el, style, '14px sans-serif');
    var size = style ? parseFloat(style.fontSize) || 14 : 14;
    var align = (opts && opts.align) || 'left';
    var color = style && colorVisible(style.color) ? style.color : opts.fallbackColor;
    var pad = (opts && opts.pad) || 0;
    ctx.save();
    clipRect(ctx, r.rect);
    ctx.font = font;
    ctx.fillStyle = color || '#10201d';
    ctx.textBaseline = 'middle';
    var textValue = String(text == null ? '' : text);
    if (align === 'center') {
      var fitted = fitText(ctx, textValue, r.rect.width - pad * 2);
      ctx.textAlign = 'center';
      ctx.fillText(fitted, r.rect.left + r.rect.width / 2, r.rect.top + r.rect.height / 2 + 1);
    } else {
      var maxW = r.rect.width - pad * 2;
      var fittedLeft = fitText(ctx, textValue, maxW);
      ctx.textAlign = 'left';
      ctx.fillText(fittedLeft, r.rect.left + pad, r.rect.top + r.rect.height / 2 + 1);
    }
    ctx.restore();
    void size;
  }
  function wrapParagraph(ctx, text, maxWidth) {
    var lines = [];
    var rawLines = String(text || '').split(/\r?\n/);
    for (var li = 0; li < rawLines.length; li += 1) {
      var line = rawLines[li];
      if (!line) { lines.push(''); continue; }
      var current = '';
      for (var i = 0; i < line.length; i += 1) {
        var next = current + line[i];
        if (current && ctx.measureText(next).width > maxWidth) {
          lines.push(current);
          current = line[i];
        } else {
          current = next;
        }
      }
      if (current) lines.push(current);
    }
    return lines;
  }
  function drawParagraph(ctx, el, theme) {
    var r = visibleRect(el);
    if (!r) return;
    var text = String(el.value != null && el.tagName === 'TEXTAREA' ? el.value : el.textContent || '').trim();
    var style = css(el);
    var font = fontOf(el, style, '14px sans-serif');
    var size = style ? parseFloat(style.fontSize) || 14 : 14;
    var lineHeight = Math.round(size * 1.55);
    var isPlaceholder = false;
    var pad = 12;
    if (el.tagName === 'TEXTAREA' && !text) {
      text = el.placeholder || '';
      isPlaceholder = true;
      if (!text) return;
    }
    if (!text) return;
    var color = isPlaceholder
      ? (style && colorVisible(style.color) ? rgbaOf(style.color, 0.45) : rgbaOf(theme.muted, 0.6))
      : (style && colorVisible(style.color) ? style.color : theme.text);
    ctx.save();
    clipRect(ctx, r);
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    var lines = wrapParagraph(ctx, text, r.width - pad * 2);
    for (var i = 0; i < lines.length; i += 1) {
      var y = r.top + pad + i * lineHeight;
      if (y > r.bottom) break;
      ctx.fillText(lines[i], r.left + pad, y);
    }
    ctx.restore();
  }

  function drawBrandMark(ctx, rect, theme) {
    if (!rect) return;
    var scale = rect.width / 108;
    ctx.save();
    ctx.translate(rect.left, rect.top);
    ctx.scale(scale, scale);
    roundRectPath(ctx, 0, 0, 108, 108, 26);
    ctx.fillStyle = theme.accent;
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(54, 28); ctx.lineTo(54, 54);
    ctx.moveTo(41, 43); ctx.lineTo(54, 56); ctx.lineTo(67, 43);
    ctx.stroke();
    ctx.beginPath();
    ctx.rect(33, 62, 42, 16);
    ctx.rect(44, 50, 23, 20);
    ctx.fillStyle = '#ffffff';
    ctx.fill('evenodd');
    ctx.restore();
  }

  function paintBoxSoft(ctx, el, fallbackFill) {
    var style = css(el);
    ctx.save();
    if (style && style.boxShadow && style.boxShadow !== 'none') {
      ctx.shadowColor = 'rgba(40, 32, 90, 0.14)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 4;
    }
    var rect = paintBox(ctx, el, fallbackFill);
    ctx.restore();
    return rect;
  }
  function drawImageBox(ctx, img, rect, radius, theme) {
    if (!rect) return;
    ctx.save();
    roundRectPath(ctx, rect.left, rect.top, rect.width, rect.height, radius || 0);
    ctx.clip();
    var drawn = false;
    if (img && img.complete && img.naturalWidth > 0 && typeof ctx.drawImage === 'function') {
      try {
        ctx.drawImage(img, rect.left, rect.top, rect.width, rect.height);
        drawn = true;
      } catch (_) {}
    }
    if (!drawn) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(rect.left, rect.top, rect.width, rect.height);
    }
    ctx.restore();
  }
  function drawElText(ctx, el, opts) {
    if (!el) return;
    var o = opts || {};
    var rect = visibleRect(el);
    if (!rect) return;
    var style = css(el);
    var raw = String(el.textContent == null ? '' : el.textContent);
    if (el.tagName === 'TEXTAREA') raw = String(el.value || '');
    var text = raw.replace(/\s+/g, ' ').trim();
    if (!text) return;
    var theme = o.theme || getTheme();
    var size = parseFloat(style && style.fontSize) || o.size || 14;
    var weight = (style && style.fontWeight) || o.weight || '400';
    var family = (style && style.fontFamily) || '-apple-system, "PingFang SC", sans-serif';
    var color = o.color || (style && colorVisible(style.color) ? style.color : theme.text);
    var padX = o.padX || 0;
    var padY = o.padY || 0;
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.left - 1, rect.top - 1, rect.width + 2, rect.height + 2);
    ctx.clip();
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.fillStyle = color;
    if (o.wrap) {
      var lines = wrapParagraph(ctx, text, Math.max(1, rect.width - padX * 2));
      var lineH = o.lineHeight || Math.round(size * 1.45);
      var y = rect.top + padY;
      ctx.textBaseline = 'top';
      ctx.textAlign = o.align || 'left';
      for (var i = 0; i < lines.length; i += 1) {
        if (y > rect.bottom) break;
        var x = ctx.textAlign === 'center'
          ? rect.left + rect.width / 2
          : (ctx.textAlign === 'right' ? rect.right - padX : rect.left + padX);
        ctx.fillText(lines[i], x, y);
        y += lineH;
      }
    } else {
      var fitted = fitText(ctx, text, Math.max(1, rect.width - padX * 2));
      if (fitted) {
        ctx.textBaseline = 'middle';
        if (o.align === 'center') {
          ctx.textAlign = 'center';
          ctx.fillText(fitted, rect.left + rect.width / 2, rect.top + rect.height / 2 + 1);
        } else if (o.align === 'right') {
          ctx.textAlign = 'right';
          ctx.fillText(fitted, rect.right - padX, rect.top + rect.height / 2 + 1);
        } else {
          ctx.textAlign = 'left';
          ctx.fillText(fitted, rect.left + padX, rect.top + rect.height / 2 + 1);
        }
      }
    }
    ctx.restore();
  }
  function drawTextarea(ctx, el, theme) {
    if (!el) return;
    var rect = visibleRect(el);
    if (!rect) return;
    var style = css(el);
    var value = String(el.value || el.textContent || '');
    var placeholder = false;
    if (!value.trim()) { value = String(el.placeholder || ''); placeholder = true; }
    if (!value.trim()) return;
    var size = parseFloat(style && style.fontSize) || 14.5;
    var weight = (style && style.fontWeight) || '400';
    var family = (style && style.fontFamily) || '-apple-system, "PingFang SC", sans-serif';
    var padTop = 11;
    var padX = 12;
    var lineH = Math.round(size * 1.65);
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.left - 1, rect.top - 1, rect.width + 2, rect.height + 2);
    ctx.clip();
    ctx.font = weight + ' ' + size + 'px ' + family;
    ctx.fillStyle = placeholder ? theme.text3 : theme.text;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    var lines = wrapParagraph(ctx, value, Math.max(1, rect.width - padX * 2));
    for (var i = 0; i < lines.length; i += 1) {
      var y = rect.top + padTop + i * lineH;
      if (y > rect.bottom) break;
      ctx.fillText(lines[i], rect.left + padX, y);
    }
    ctx.restore();
  }

  function renderSurfaceSnapshot() {
    var snapshot = state.snapshot;
    var ctx = state.snapCtx;
    if (!snapshot || !ctx) return;
    var W = state.W;
    var H = state.H;
    var theme = getTheme();
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    // 页面底色与居中应用列
    ctx.fillStyle = theme.bgSink;
    ctx.fillRect(0, 0, W, H);
    var appEl = one('.app');
    var appRect = visibleRect(appEl);
    var appLeft = appRect ? appRect.left : 0;
    var appWidth = appRect ? appRect.width : W;
    ctx.fillStyle = theme.bg;
    ctx.fillRect(appLeft, 0, appWidth, H);

    // 卡片与按钮底框（按大块到小块）
    var boxSelectors = [
      ['.appbar', theme.bg],
      ['.chip', theme.surface],
      ['.chip.on', theme.solid],
      ['.composer', theme.surface],
      ['.icon-btn', theme.surface],
      ['.tool-btn', theme.surface2],
      ['.send-btn', theme.solid],
      ['.detected.show', theme.surface2],
      ['.stat', theme.surface],
      ['.step', theme.surface],
      ['.plat-card', theme.surface],
      ['.tabbar', theme.surface],
      ['.tab.active', theme.accentWash],
      ['.taskbar.show .tb-panel', theme.surface],
      ['.taskbar.show .tb-dot', theme.accent],
      ['.sheet.show', theme.bg],
      ['.dl-btn', theme.surface2],
      ['.ig-all', theme.accent]
    ];
    for (var bi = 0; bi < boxSelectors.length; bi += 1) {
      var nodes = all(boxSelectors[bi][0]);
      for (var bn = 0; bn < nodes.length; bn += 1) {
        paintBoxSoft(ctx, nodes[bn], boxSelectors[bi][1]);
      }
    }

    // 图片：品牌标识、平台图标
    var brandImg = one('.brand-mark img') || one('.brand-mark');
    drawImageBox(ctx, brandImg, visibleRect(brandImg), 10, theme);
    var platImgs = all('.plat-icon img');
    for (var pi = 0; pi < platImgs.length; pi += 1) {
      drawImageBox(ctx, platImgs[pi], visibleRect(platImgs[pi]) || visibleRect(platImgs[pi].parentNode), 5, theme);
    }
    var aboutLogo = one('.about-card .logo img');
    if (aboutLogo) drawImageBox(ctx, aboutLogo, visibleRect(aboutLogo), 14, theme);

    // 装饰点/线
    var sep = one('.hero-eyebrow .sep');
    var sepRect = visibleRect(sep);
    if (sepRect) { ctx.fillStyle = theme.accent; ctx.fillRect(sepRect.left, sepRect.top, sepRect.width, sepRect.height); }
    var live = one('.composer-label .live');
    var liveRect = visibleRect(live);
    if (liveRect) {
      ctx.fillStyle = theme.accent;
      ctx.beginPath();
      ctx.arc(liveRect.left + liveRect.width / 2, liveRect.top + liveRect.height / 2, Math.max(2, liveRect.width / 2), 0, Math.PI * 2);
      ctx.fill();
    }
    var rules = all('.sec h2 .rule');
    for (var ri = 0; ri < rules.length; ri += 1) {
      var rr = visibleRect(rules[ri]);
      if (!rr) continue;
      roundRectPath(ctx, rr.left, rr.top, rr.width, rr.height, rr.width / 2);
      ctx.fillStyle = theme.accent;
      ctx.fill();
    }
    var idxs = all('.step .idx');
    for (var ii = 0; ii < idxs.length; ii += 1) {
      var ir = visibleRect(idxs[ii]);
      if (!ir) continue;
      roundRectPath(ctx, ir.left, ir.top, ir.width, ir.height, ir.width / 2);
      ctx.fillStyle = theme.accentWash;
      ctx.fill();
      drawElText(ctx, idxs[ii], { align: 'center', color: theme.accentInk, theme: theme });
    }

    // 顶栏
    drawElText(ctx, one('.brand-title'), { theme: theme, color: theme.text, weight: '700' });
    drawElText(ctx, one('.brand-sub'), { theme: theme, color: theme.text3 });
    var iconBtns = all('.icon-btn');
    for (var ib = 0; ib < iconBtns.length; ib += 1) {
      var ibr = visibleRect(iconBtns[ib]);
      if (!ibr) continue;
      ctx.strokeStyle = theme.text2;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ibr.left + ibr.width / 2, ibr.top + ibr.height / 2, 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 首页 Hero
    drawElText(ctx, one('.hero-eyebrow'), { theme: theme, color: theme.text3, padX: 24, single: true });
    var h1 = one('.hero h1');
    if (h1) {
      drawElText(ctx, h1, { theme: theme, wrap: true, lineHeight: Math.round(26 * 1.32), weight: '700' });
      var em = h1.querySelector ? h1.querySelector('em') : null;
      if (em && visibleRect(em)) {
        var emStyle = css(em);
        drawElText(ctx, em, {
          theme: theme,
          color: emStyle && colorVisible(emStyle.color) ? emStyle.color : theme.accentInk,
          weight: '700'
        });
      }
    }
    drawElText(ctx, one('.hero p'), { theme: theme, wrap: true, color: theme.text2, lineHeight: Math.round(13.5 * 1.7) });

    // 平台筛选
    var chips = all('.chip');
    for (var ci = 0; ci < chips.length; ci += 1) {
      var isOn = chips[ci].classList && chips[ci].classList.contains('on');
      drawElText(ctx, chips[ci], {
        theme: theme,
        align: 'center',
        color: isOn ? theme.onSolid : theme.text2,
        weight: '650'
      });
    }

    // 输入卡片
    drawElText(ctx, one('.composer-label'), { theme: theme, color: theme.text2, padX: 14, single: true });
    drawElText(ctx, one('.composer-hint'), { theme: theme, color: theme.text3, align: 'right', padX: 14, single: true });
    drawTextarea(ctx, byId('link-input'), theme);
    var tools = all('.tool-btn');
    for (var ti = 0; ti < tools.length; ti += 1) {
      drawElText(ctx, tools[ti], { theme: theme, align: 'center', color: theme.text2, weight: '650' });
    }
    var send = one('.send-btn');
    if (send) {
      var sendStyle = css(send);
      drawElText(ctx, send, {
        theme: theme,
        align: 'center',
        color: sendStyle && colorVisible(sendStyle.color) ? sendStyle.color : theme.onSolid,
        weight: '700'
      });
    }
    // 已识别链接条（口令 hentai 不会出现此条；仅在页面本身有链接时绘制）
    var detectedTag = one('.detected .tag');
    if (detectedTag && visibleRect(detectedTag)) {
      var tagStyle = css(detectedTag);
      var tagFill = tagStyle && colorVisible(tagStyle.backgroundColor) ? tagStyle.backgroundColor : theme.accent;
      roundRectPath(ctx, visibleRect(detectedTag).left, visibleRect(detectedTag).top, visibleRect(detectedTag).width, visibleRect(detectedTag).height, 999);
      ctx.fillStyle = tagFill;
      ctx.fill();
      drawElText(ctx, detectedTag, { theme: theme, align: 'center', color: theme.onAccent, weight: '700' });
    }
    drawElText(ctx, one('.detected .url'), { theme: theme, color: theme.text3, padX: 6, single: true });

    // 统计 / 说明 / 平台卡片
    var nums = all('.stat .num');
    for (var ni = 0; ni < nums.length; ni += 1) drawElText(ctx, nums[ni], { theme: theme, color: theme.text, weight: '800', padX: 4 });
    var labs = all('.stat .lab');
    for (var li = 0; li < labs.length; li += 1) drawElText(ctx, labs[li], { theme: theme, color: theme.text3, padX: 4 });

    var secs = all('.sec h2');
    for (var si = 0; si < secs.length; si += 1) drawElText(ctx, secs[si], { theme: theme, color: theme.text, weight: '700', padX: 12 });
    var moreBtns = all('.sec .more');
    for (var mi = 0; mi < moreBtns.length; mi += 1) drawElText(ctx, moreBtns[mi], { theme: theme, color: theme.text3, align: 'center' });

    var stepTs = all('.step .t');
    for (var st = 0; st < stepTs.length; st += 1) drawElText(ctx, stepTs[st], { theme: theme, color: theme.text, weight: '700', padX: 8 });
    var stepDs = all('.step .d');
    for (var sd = 0; sd < stepDs.length; sd += 1) drawElText(ctx, stepDs[sd], { theme: theme, wrap: true, color: theme.text2, padX: 8, lineHeight: 19 });

    var platNames = all('.plat-card .name');
    for (var pn = 0; pn < platNames.length; pn += 1) drawElText(ctx, platNames[pn], { theme: theme, color: theme.text, weight: '650', padX: 6 });

    // 底部导航
    var tabs = all('.tab');
    for (var tb = 0; tb < tabs.length; tb += 1) {
      var tabStyle = css(tabs[tb]);
      var active = tabs[tb].classList && tabs[tb].classList.contains('active');
      drawElText(ctx, tabs[tb], {
        theme: theme,
        align: 'center',
        color: active ? theme.accentInk : (tabStyle && colorVisible(tabStyle.color) ? tabStyle.color : theme.text3),
        weight: '600',
        padY: 8
      });
    }

    // 结果弹层 / 任务岛 / Toast 等浮层
    var sheet = one('.sheet.show');
    if (sheet) {
      var sheetRects = all('.result-head h3, .result-title, .result-meta, .ig-count, .ig-note, .notice');
      for (var sr = 0; sr < sheetRects.length; sr += 1) drawElText(ctx, sheetRects[sr], { theme: theme, wrap: sr > 2, color: theme.text, padX: 6 });
      var dlBtns = all('.dl-btn');
      for (var db = 0; db < dlBtns.length; db += 1) drawElText(ctx, dlBtns[db], { theme: theme, align: 'center', color: theme.text, weight: '700' });
    }
    var tbTitle = one('.taskbar.show .tb-title');
    if (tbTitle) drawElText(ctx, tbTitle, { theme: theme, color: theme.text, weight: '700' });
    var toast = one('.toast.show');
    if (toast) drawElText(ctx, toast, { theme: theme, color: theme.onSolid, align: 'center', padX: 12 });
  }

  /* ========================= 全画幅无缝 Delaunay 网格 ========================= */
  function orient2d(a, b, c) {
    return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  }
  function inCircumcircle(a, b, c, d) {
    var ax = a.x - d.x, ay = a.y - d.y;
    var bx = b.x - d.x, by = b.y - d.y;
    var cx = c.x - d.x, cy = c.y - d.y;
    var det =
      (ax * ax + ay * ay) * (bx * cy - by * cx) -
      (bx * bx + by * by) * (ax * cy - ay * cx) +
      (cx * cx + cy * cy) * (ax * by - ay * bx);
    return orient2d(a, b, c) > 0 ? det > 1e-6 : det < -1e-6;
  }
  function buildMesh() {
    var W = state.W;
    var H = state.H;
    var rng = createRng(202607);
    var cols = Math.max(6, Math.min(10, Math.round(W / 84)));
    var rows = Math.max(6, Math.min(10, Math.round(H / 86)));
    var cellW = W / cols;
    var cellH = H / rows;
    var verts = [];
    for (var r = 0; r <= rows; r += 1) {
      for (var c = 0; c <= cols; c += 1) {
        var x = c * cellW;
        var y = r * cellH;
        var onLeft = c === 0;
        var onRight = c === cols;
        var onTop = r === 0;
        var onBottom = r === rows;
        if ((onLeft || onRight) && (onTop || onBottom)) {
          x = onLeft ? 0 : W;
          y = onTop ? 0 : H;
        } else if (onLeft || onRight) {
          x = onLeft ? 0 : W;
          y += (rng() * 2 - 1) * cellH * 0.28;
        } else if (onTop || onBottom) {
          x += (rng() * 2 - 1) * cellW * 0.28;
          y = onTop ? 0 : H;
        } else {
          x += (rng() * 2 - 1) * cellW * 0.38;
          y += (rng() * 2 - 1) * cellH * 0.38;
        }
        verts.push({ x: x, y: y });
      }
    }
    var tris = [];
    function vIdx(rr, cc) { return rr * (cols + 1) + cc; }
    for (var rr = 0; rr < rows; rr += 1) {
      for (var cc = 0; cc < cols; cc += 1) {
        var i00 = vIdx(rr, cc);
        var i10 = vIdx(rr, cc + 1);
        var i11 = vIdx(rr + 1, cc + 1);
        var i01 = vIdx(rr + 1, cc);
        var d1 = Math.hypot(verts[i11].x - verts[i00].x, verts[i11].y - verts[i00].y);
        var d2 = Math.hypot(verts[i01].x - verts[i10].x, verts[i01].y - verts[i10].y);
        if (d1 <= d2) {
          tris.push([i00, i10, i11]);
          tris.push([i00, i11, i01]);
        } else {
          tris.push([i00, i10, i01]);
          tris.push([i10, i11, i01]);
        }
      }
    }
    for (var t = 0; t < tris.length; t += 1) {
      var tri = tris[t];
      if (orient2d(verts[tri[0]], verts[tri[1]], verts[tri[2]]) < 0) {
        tris[t] = [tri[0], tri[2], tri[1]];
      }
    }
    for (var pass = 0; pass < 3; pass += 1) {
      var edgeMap = new Map();
      for (var ti = 0; ti < tris.length; ti += 1) {
        var tr = tris[ti];
        for (var e = 0; e < 3; e += 1) {
          var u = tr[e];
          var v = tr[(e + 1) % 3];
          var key = u < v ? u + '_' + v : v + '_' + u;
          if (!edgeMap.has(key)) edgeMap.set(key, []);
          edgeMap.get(key).push(ti);
        }
      }
      var flipped = false;
      edgeMap.forEach(function (adj) {
        if (adj.length !== 2) return;
        var t1Idx = adj[0];
        var t2Idx = adj[1];
        var t1 = tris[t1Idx];
        var t2 = tris[t2Idx];
        var shared = t1.filter(function (id) { return t2.indexOf(id) >= 0; });
        if (shared.length !== 2) return;
        var uu = shared[0];
        var vv = shared[1];
        var opp1 = t1.find(function (id) { return id !== uu && id !== vv; });
        var opp2 = t2.find(function (id) { return id !== uu && id !== vv; });
        var pu = verts[uu], pv = verts[vv], p1 = verts[opp1], p2 = verts[opp2];
        var s1 = orient2d(p1, p2, pu);
        var s2 = orient2d(p1, p2, pv);
        var s3 = orient2d(pu, pv, p1);
        var s4 = orient2d(pu, pv, p2);
        if (s1 * s2 >= -1e-4 || s3 * s4 >= -1e-4) return;
        if (inCircumcircle(pu, pv, p1, p2)) {
          var nt1 = [opp1, opp2, uu];
          if (orient2d(verts[nt1[0]], verts[nt1[1]], verts[nt1[2]]) < 0) nt1.reverse();
          var nt2 = [opp2, opp1, vv];
          if (orient2d(verts[nt2[0]], verts[nt2[1]], verts[nt2[2]]) < 0) nt2.reverse();
          tris[t1Idx] = nt1;
          tris[t2Idx] = nt2;
          flipped = true;
        }
      });
      if (!flipped) break;
    }

    var btn = byId('btn-parse');
    var bRect = btn && typeof btn.getBoundingClientRect === 'function' ? btn.getBoundingClientRect() : null;
    if (bRect && bRect.width > 0) {
      state.originX = clamp(bRect.left + bRect.width * 0.5, 20, W - 20);
      state.originY = clamp(bRect.top + bRect.height * 0.5, 20, H - 20);
    } else {
      state.originX = W * 0.78;
      state.originY = Math.min(H * 0.42, 260);
    }
    var maxDist = 0;
    var corners = [[0, 0], [W, 0], [W, H], [0, H]];
    for (var ci = 0; ci < corners.length; ci += 1) {
      maxDist = Math.max(maxDist, Math.hypot(state.originX - corners[ci][0], state.originY - corners[ci][1]));
    }
    state.maxCornerDist = Math.max(1, maxDist);

    state.shards = tris.map(function (tri, idx) {
      var p0 = verts[tri[0]];
      var p1 = verts[tri[1]];
      var p2 = verts[tri[2]];
      var cx = (p0.x + p1.x + p2.x) / 3;
      var cy = (p0.y + p1.y + p2.y) / 3;
      var dist = Math.hypot(cx - state.originX, cy - state.originY);
      var normDist = clamp(dist / state.maxCornerDist, 0, 1);
      var angle = Math.atan2(cy - state.originY, cx - state.originX);
      var ax = Math.cos(angle + Math.PI * 0.5) + (rng() - 0.5) * 0.7;
      var ay = Math.sin(angle + Math.PI * 0.5) + (rng() - 0.5) * 0.7;
      var az = (rng() - 0.5) * 0.5;
      var aLen = Math.hypot(ax, ay, az) || 1;
      ax /= aLen; ay /= aLen; az /= aLen;
      return {
        idx: idx,
        pts: [p0, p1, p2],
        local: [
          { x: p0.x - cx, y: p0.y - cy },
          { x: p1.x - cx, y: p1.y - cy },
          { x: p2.x - cx, y: p2.y - cy }
        ],
        cx: cx,
        cy: cy,
        dist: dist,
        normDist: normDist,
        startP: 0.20 + normDist * 0.42 + rng() * 0.02,
        durP: 0.36,
        vx: Math.cos(angle) * (42 + rng() * 58),
        vy: Math.sin(angle) * (28 + rng() * 44) - (26 + rng() * 28),
        gravity: 195 + rng() * 90,
        vz: 110 + rng() * 140,
        axis: { x: ax, y: ay, z: az },
        rotTotal: (rng() > 0.5 ? 1 : -1) * (1.85 + rng() * 1.65),
        thickness: 3.4 + rng() * 1.4
      };
    });

    state.dustMotes = [];
    for (var di = 0; di < 48; di += 1) {
      var shard = state.shards[Math.floor(rng() * state.shards.length)] || { cx: W / 2, cy: H / 2, startP: 0.4 };
      state.dustMotes.push({
        x: shard.cx + (rng() - 0.5) * 28,
        y: shard.cy + (rng() - 0.5) * 28,
        vx: (rng() - 0.5) * 55,
        vy: -20 - rng() * 45,
        size: 1.2 + rng() * 1.8,
        startP: shard.startP + 0.08,
        durP: 0.28 + rng() * 0.14
      });
    }
  }

  /* ========================= 3D 投影与仿射纹理 ========================= */
  function rotate3D(p, axis, angle) {
    var c = Math.cos(angle);
    var s = Math.sin(angle);
    var t = 1 - c;
    var ux = axis.x, uy = axis.y, uz = axis.z;
    var x = p.x, y = p.y, z = p.z;
    return {
      x: (t * ux * ux + c) * x + (t * ux * uy - s * uz) * y + (t * ux * uz + s * uy) * z,
      y: (t * ux * uy + s * uz) * x + (t * uy * uy + c) * y + (t * uy * uz - s * ux) * z,
      z: (t * ux * uz - s * uy) * x + (t * uy * uz + s * ux) * y + (t * uz * uz + c) * z
    };
  }
  function project3D(p, cx, cy) {
    var focal = 900;
    var persp = focal / Math.max(120, focal - p.z);
    return { x: cx + (p.x - cx) * persp, y: cy + (p.y - cy) * persp, z: p.z };
  }
  function computeAffine(s0, s1, s2, d0, d1, d2) {
    var denom = s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
    if (Math.abs(denom) < 1e-6) return null;
    var a = (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) / denom;
    var c = (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) / denom;
    var e = (d0.x * (s1.x * s2.y - s2.x * s1.y) + d1.x * (s2.x * s0.y - s0.x * s2.y) + d2.x * (s0.x * s1.y - s1.x * s0.y)) / denom;
    var b = (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) / denom;
    var d = (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) / denom;
    var f = (d0.y * (s1.x * s2.y - s2.x * s1.y) + d1.y * (s2.x * s0.y - s0.x * s2.y) + d2.y * (s0.x * s1.y - s1.x * s0.y)) / denom;
    return { a: a, b: b, c: c, d: d, e: e, f: f };
  }

  function renderPorcelainFrame(p) {
    var ctx = state.ctx;
    if (!ctx) return;
    var W = state.W;
    var H = state.H;
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);

    var crackWave = smoothstep(0, 0.24, p);
    var crackRadius = crackWave * state.maxCornerDist * 1.12;
    var screenCx = W * 0.5;
    var screenCy = H * 0.5;
    var drawList = [];

    for (var i = 0; i < state.shards.length; i += 1) {
      var s = state.shards[i];
      var localT = clamp((p - s.startP) / s.durP, 0, 1);
      var alpha = 1 - smoothstep(0.72, 1.0, localT);
      if (alpha <= 0.005) continue;
      var moveT = easeInOutCubic(localT);
      var tx = s.cx + s.vx * moveT;
      var ty = s.cy + s.vy * moveT + 0.5 * s.gravity * moveT * moveT;
      var stressLift = smoothstep(0.05, 0.22, p) * (1 - s.normDist * 0.5) * 4;
      var tz = stressLift + s.vz * Math.sin(moveT * Math.PI * 0.65);
      var angle = s.rotTotal * Math.pow(moveT, 1.18);
      var halfThick = s.thickness * 0.5;
      var front3D = [];
      var back3D = [];
      for (var k = 0; k < 3; k += 1) {
        var rf = rotate3D({ x: s.local[k].x, y: s.local[k].y, z: halfThick }, s.axis, angle);
        var rb = rotate3D({ x: s.local[k].x, y: s.local[k].y, z: -halfThick }, s.axis, angle);
        front3D.push({ x: tx + rf.x, y: ty + rf.y, z: tz + rf.z });
        back3D.push({ x: tx + rb.x, y: ty + rb.y, z: tz + rb.z });
      }
      var u = { x: front3D[1].x - front3D[0].x, y: front3D[1].y - front3D[0].y, z: front3D[1].z - front3D[0].z };
      var v = { x: front3D[2].x - front3D[0].x, y: front3D[2].y - front3D[0].y, z: front3D[2].z - front3D[0].z };
      var nx = u.y * v.z - u.z * v.y;
      var ny = u.z * v.x - u.x * v.z;
      var nz = u.x * v.y - u.y * v.x;
      var nLen = Math.hypot(nx, ny, nz) || 1;
      nx /= nLen; ny /= nLen; nz /= nLen;
      var f2d = front3D.map(function (pt) { return project3D(pt, screenCx, screenCy); });
      var b2d = back3D.map(function (pt) { return project3D(pt, screenCx, screenCy); });
      var screenFace = orient2d(f2d[0], f2d[1], f2d[2]);
      drawList.push({
        s: s,
        localT: localT,
        moveT: moveT,
        alpha: alpha,
        f2d: f2d,
        b2d: b2d,
        isFront: screenFace >= 0,
        nx: nx, ny: ny, nz: nz,
        depthZ: (front3D[0].z + front3D[1].z + front3D[2].z) / 3
      });
    }
    drawList.sort(function (a, b) { return a.depthZ - b.depthZ; });
    var lightX = -0.35, lightY = -0.55, lightZ = 0.76;

    for (var d = 0; d < drawList.length; d += 1) {
      var item = drawList[d];
      var sh = item.s;
      var lt = item.localT;
      var mt = item.moveT;
      var al = item.alpha;
      var facePts = item.isFront ? item.f2d : item.b2d;

      if (lt > 0.01) {
        var shOffX = 8 + mt * 24;
        var shOffY = 12 + mt * 34;
        var shAlpha = al * Math.sin(mt * Math.PI) * 0.34;
        if (shAlpha > 0.01) {
          ctx.save();
          ctx.globalAlpha = shAlpha;
          ctx.beginPath();
          ctx.moveTo(facePts[0].x + shOffX, facePts[0].y + shOffY);
          ctx.lineTo(facePts[1].x + shOffX, facePts[1].y + shOffY);
          ctx.lineTo(facePts[2].x + shOffX, facePts[2].y + shOffY);
          ctx.closePath();
          ctx.fillStyle = '#020617';
          ctx.fill();
          ctx.restore();
        }
      }

      if (lt > 0.008) {
        ctx.save();
        ctx.globalAlpha = al;
        for (var e = 0; e < 3; e += 1) {
          var en = (e + 1) % 3;
          ctx.beginPath();
          ctx.moveTo(item.f2d[e].x, item.f2d[e].y);
          ctx.lineTo(item.f2d[en].x, item.f2d[en].y);
          ctx.lineTo(item.b2d[en].x, item.b2d[en].y);
          ctx.lineTo(item.b2d[e].x, item.b2d[e].y);
          ctx.closePath();
          ctx.fillStyle = e === 0 ? '#E2E8F0' : e === 1 ? '#CBD5E1' : '#94A3B8';
          ctx.fill();
        }
        ctx.restore();
      }

      ctx.save();
      ctx.globalAlpha = al;
      ctx.beginPath();
      ctx.moveTo(facePts[0].x, facePts[0].y);
      ctx.lineTo(facePts[1].x, facePts[1].y);
      ctx.lineTo(facePts[2].x, facePts[2].y);
      ctx.closePath();

      if (item.isFront) {
        ctx.save();
        ctx.clip();
        var m = computeAffine(sh.pts[0], sh.pts[1], sh.pts[2], item.f2d[0], item.f2d[1], item.f2d[2]);
        if (m && state.snapshot) {
          ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
          ctx.drawImage(state.snapshot, 0, 0, W, H);
        }
        ctx.restore();
        if (lt > 0.01) {
          var ndotl = clamp(item.nx * lightX + item.ny * lightY + item.nz * lightZ, -1, 1);
          if (ndotl > 0.25) {
            var spec = Math.pow((ndotl - 0.25) / 0.75, 2) * 0.36;
            ctx.fillStyle = 'rgba(255, 255, 255, ' + spec.toFixed(3) + ')';
            ctx.fill();
          } else if (ndotl < 0.1) {
            var shade = clamp((0.1 - ndotl) * 0.25, 0, 0.22);
            ctx.fillStyle = 'rgba(15, 23, 42, ' + shade.toFixed(3) + ')';
            ctx.fill();
          }
        }
      } else {
        var backLight = clamp(-(item.nx * lightX + item.ny * lightY + item.nz * lightZ), 0, 1);
        ctx.fillStyle = backLight > 0.45 ? '#334155' : '#1E293B';
        ctx.fill();
        ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
        ctx.lineWidth = 0.8;
        ctx.stroke();
      }

      var crackReach = clamp((crackRadius - sh.dist) / 85, 0, 1);
      if (crackReach > 0.01 && lt < 0.35) {
        var crackAlpha = crackReach * (1 - lt / 0.35) * 0.82;
        ctx.strokeStyle = 'rgba(56, 189, 248, ' + (crackAlpha * 0.42).toFixed(3) + ')';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(248, 250, 252, ' + (crackAlpha * 0.92).toFixed(3) + ')';
        ctx.lineWidth = 0.75;
        ctx.stroke();
      }
      ctx.restore();
    }

    if (p > 0.005 && p < 0.26) {
      var pulseT = p / 0.26;
      var radius = lerp(8, 130, easeOutCubic(pulseT));
      var pa = (1 - pulseT) * 0.45;
      ctx.save();
      ctx.beginPath();
      ctx.arc(state.originX, state.originY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(56, 189, 248, ' + pa.toFixed(3) + ')';
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    for (var dm = 0; dm < state.dustMotes.length; dm += 1) {
      var mote = state.dustMotes[dm];
      var mtt = clamp((p - mote.startP) / mote.durP, 0, 1);
      if (mtt <= 0 || mtt >= 1) continue;
      var ma = Math.sin(mtt * Math.PI) * 0.55;
      ctx.fillStyle = 'rgba(226, 232, 240, ' + ma.toFixed(3) + ')';
      ctx.beginPath();
      ctx.arc(mote.x + mote.vx * mtt, mote.y + mote.vy * mtt, mote.size * (1 - mtt * 0.5), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  /* ========================= 生命周期与播放 ========================= */
  function viewportSize() {
    var d = getDoc();
    var fx = byId('mask-fx');
    var fxRect = fx && typeof fx.getBoundingClientRect === 'function' ? fx.getBoundingClientRect() : null;
    var docEl = d && d.documentElement;
    var W = Math.max(
      1,
      fxRect && fxRect.width > 1 ? fxRect.width : 0,
      root.innerWidth || 0,
      docEl && docEl.clientWidth ? docEl.clientWidth : 0
    );
    var H = Math.max(
      1,
      fxRect && fxRect.height > 1 ? fxRect.height : 0,
      root.innerHeight || 0,
      docEl && docEl.clientHeight ? docEl.clientHeight : 0
    );
    return { W: W, H: H };
  }

  function measure() {
    var d = getDoc();
    var size = viewportSize();
    var W = size.W;
    var H = size.H;
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    state.W = W;
    state.H = H;
    state.dpr = dpr;
    var els = getEls();
    var canvas = els.canvas;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    // 画布尺寸交给 CSS 跟随全屏容器，避免键盘收起/旋转后残留旧的 px 高度。
    if (canvas.style) {
      canvas.style.width = '100%';
      canvas.style.height = '100%';
    }
    state.ctx = canvas.getContext('2d');
    if (d && typeof d.createElement === 'function') {
      var snap = d.createElement('canvas');
      snap.width = Math.round(W * dpr);
      snap.height = Math.round(H * dpr);
      state.snapshot = snap;
      state.snapCtx = snap.getContext('2d');
    }
  }

  function handleViewportResize() {
    if (state.phase !== 'forward' && state.phase !== 'veiled') return;
    var size = viewportSize();
    if (Math.abs(size.W - state.W) < 1 && Math.abs(size.H - state.H) < 1) return;
    try {
      measure();
      renderSurfaceSnapshot();
      buildMesh();
      renderPorcelainFrame(state.phase === 'veiled' ? 1 : state.progress);
    } catch (_) {}
  }

  var resizeBound = false;
  function bindViewportResize() {
    if (resizeBound || !root || typeof root.addEventListener !== 'function') return;
    resizeBound = true;
    root.addEventListener('resize', handleViewportResize);
  }

  function forwardFrame() {
    if (state.phase !== 'forward') return;
    var elapsed = now() - state.startedAt;
    var p = clamp(elapsed / FORWARD_MS, 0, 1);
    state.progress = p;
    try { renderPorcelainFrame(p); } catch (_) {}
    if (p >= 1) {
      state.rafId = 0;
      state.phase = 'veiled';
      var els = getEls();
      if (els.fx && els.fx.classList) els.fx.classList.add('is-veiled');
      var callback = state.onEnter;
      state.onEnter = null;
      if (typeof callback === 'function') {
        try { callback(); } catch (_) {}
      }
      return;
    }
    state.rafId = raf(forwardFrame);
  }

  function reverseFrame() {
    if (state.phase !== 'reverse') return;
    var elapsed = now() - state.startedAt;
    var p = 1 - clamp(elapsed / REVERSE_MS, 0, 1);
    state.progress = p;
    try { renderPorcelainFrame(p); } catch (_) {}
    if (p <= 0) {
      state.rafId = 0;
      finishReverse();
      return;
    }
    state.rafId = raf(reverseFrame);
  }

  function finishReverse() {
    var els = getEls();
    state.phase = 'idle';
    state.progress = 0;
    state.onEnter = null;
    if (els.fx && els.fx.classList) {
      els.fx.classList.remove('is-active');
      els.fx.classList.remove('is-veiled');
    }
    var d = getDoc();
    if (d && d.documentElement && d.documentElement.classList) {
      d.documentElement.classList.remove('mask-transitioning');
    }
    restoreBars();
  }

  function cancel() {
    if (state.rafId) {
      caf(state.rafId);
      state.rafId = 0;
    }
    state.onEnter = null;
    finishReverse();
  }

  function enter(done) {
    if (state.phase !== 'idle') return false;
    var callback = typeof done === 'function' ? done : function () {};
    var els = getEls();
    var reduce = !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!els.fx || !els.canvas || reduce) {
      callback();
      return true;
    }
    var ctx = null;
    try { ctx = els.canvas.getContext('2d'); } catch (_) {}
    if (!ctx) {
      callback();
      return true;
    }
    try {
      var d = getDoc();
      if (d && d.documentElement && d.documentElement.classList) {
        d.documentElement.classList.add('mask-transitioning');
      }
      if (els.fx.classList) {
        els.fx.classList.add('is-active');
        els.fx.classList.remove('is-veiled');
      }
      state.phase = 'forward';
      state.onEnter = callback;
      syncBars(DARK_BACKDROP, false);
      bindViewportResize();
      measure();
      if (!state.ctx || !state.snapshot || !state.snapCtx) throw new Error('canvas unavailable');
      renderSurfaceSnapshot();
      buildMesh();
      state.startedAt = now();
      state.progress = 0;
      renderPorcelainFrame(0);
      state.rafId = raf(forwardFrame);
      return true;
    } catch (_) {
      cancel();
      callback();
      return true;
    }
  }

  function returnFromHentai() {
    if (state.phase !== 'veiled') return false;
    var els = getEls();
    if (!els.fx || !els.canvas || !state.snapshot) {
      cancel();
      return false;
    }
    try {
      var size = viewportSize();
      if (size.W !== state.W || size.H !== state.H) {
        measure();
        renderSurfaceSnapshot();
        buildMesh();
      }
      if (!state.ctx) {
        cancel();
        return false;
      }
      if (els.fx.classList) els.fx.classList.remove('is-veiled');
      state.phase = 'reverse';
      state.startedAt = now();
      state.progress = 1;
      renderPorcelainFrame(1);
      state.rafId = raf(reverseFrame);
      return true;
    } catch (_) {
      cancel();
      return false;
    }
  }

  var api = {
    enter: enter,
    returnFromHentai: returnFromHentai,
    cancel: cancel,
    isActive: function () { return state.phase !== 'idle'; },
    phase: function () { return state.phase; }
  };
  if (root) {
    root.MaskTransition = api;
    root.__maskReturn = function () { return api.returnFromHentai(); };
  }
})(typeof window !== 'undefined' ? window : globalThis, typeof document !== 'undefined' ? document : null);
