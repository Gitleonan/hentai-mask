/* 面具转场：输入口令后播放「瓷壳碎裂 · 卸下面具」动画，再进入 Hentai-Park；返回时反向戴回面具。
 * 页面内离线自包含；几何、物理与矢量绘制均在本文件完成，不依赖外部库。 */
(function (root, doc) {
  'use strict';

  var FORWARD_MS = 1600;
  var REVERSE_MS = 1050;
  var DARK_BACKDROP = '#07110f';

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
      bg: v('--bg', dark ? '#0a1211' : '#f4f8f7'),
      surface: v('--surface', dark ? '#12211f' : '#ffffff'),
      surfaceAlt: v('--surface-alt', dark ? '#172a27' : '#f7fbfa'),
      text: v('--text', dark ? '#e9f5f2' : '#10201d'),
      muted: v('--text-muted', dark ? '#9db6b1' : '#526661'),
      line: v('--line', dark ? '#24413c' : '#d3e2de'),
      accent: v('--accent', dark ? '#2bb9aa' : '#0f766e'),
      accentSoft: v('--accent-soft', dark ? '#123a35' : '#d9f3ef'),
      accentText: v('--accent-text', dark ? '#04211e' : '#ffffff')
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

  function renderSurfaceSnapshot() {
    var snapshot = state.snapshot;
    var ctx = state.snapCtx;
    if (!snapshot || !ctx) return;
    var W = state.W;
    var H = state.H;
    var theme = getTheme();
    ctx.setTransform(state.dpr, 0, 0, state.dpr, 0, 0);

    // 背景与柔光
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, W, H);
    try {
      var glow = ctx.createRadialGradient(W * 0.12, -H * 0.1, 0, W * 0.12, -H * 0.1, Math.max(W, H) * 0.75);
      glow.addColorStop(0, rgbaOf(theme.accentSoft, theme.dark ? 0.55 : 0.95));
      glow.addColorStop(1, rgbaOf(theme.accentSoft, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, W, H);
    } catch (_) {}

    // 面板与控件底框
    var boxes = all('.panel, .status-banner, .error-banner, .task-dock, .toast, .part-button, .tag, .icon-button, .action-button, button');
    var seen = [];
    for (var i = 0; i < boxes.length; i += 1) {
      var el = boxes[i];
      if (seen.indexOf(el) >= 0) continue;
      seen.push(el);
      var fallback = '';
      if (el.classList && el.classList.contains('action-button') && el.classList.contains('accent')) fallback = theme.accent;
      else if (el.classList && el.classList.contains('tag')) fallback = theme.accentSoft;
      paintBox(ctx, el, fallback);
    }
    var placeholders = all('.cover-frame, .preview-frame, .image-card img, .url-input');
    for (var p = 0; p < placeholders.length; p += 1) {
      var node = placeholders[p];
      var rr = visibleRect(node);
      if (!rr) continue;
      var st = css(node);
      var radius = st ? parseFloat(st.borderTopLeftRadius) || 0 : 0;
      var fill = st && colorVisible(st.backgroundColor) ? st.backgroundColor : theme.surfaceAlt;
      if (node.classList.contains('preview-frame')) fill = '#000000';
      roundRectPath(ctx, rr.left, rr.top, rr.width, rr.height, radius);
      ctx.fillStyle = fill;
      ctx.fill();
      var bw = st ? parseFloat(st.borderTopWidth) || 0 : 0;
      if (bw > 0 && st && colorVisible(st.borderTopColor)) {
        ctx.strokeStyle = st.borderTopColor;
        ctx.lineWidth = bw;
        ctx.stroke();
      }
    }

    // 品牌区
    var mark = one('.brand-mark');
    drawBrandMark(ctx, mark ? visibleRect(mark) : null, theme);

    // 文本与按钮文字
    var textSelectors = [
      '.brand-copy h1', '.version-text', '.panel-head h2',
      '.status-banner', '.error-banner', '#loading-text', '.result-title',
      '.result-desc', '.result-meta', '.notice-box', '.history-title', '.history-url',
      '.history-meta', '.history-detail > div', '.empty-hint', '.task-name',
      '.task-state', '.task-row-bottom > span', '.image-card figcaption > span',
      '.toast'
    ];
    for (var s = 0; s < textSelectors.length; s += 1) {
      var nodes = all(textSelectors[s]);
      for (var n = 0; n < nodes.length; n += 1) {
        var item = nodes[n];
        if (item.classList && item.classList.contains('url-input')) continue;
        drawParagraph(ctx, item, theme);
      }
    }
    var tags = all('.tag, .platform-chip, .task-badge');
    for (var t = 0; t < tags.length; t += 1) {
      var tagRect = visibleRect(tags[t]);
      if (!tagRect) continue;
      drawLine(ctx, tags[t].textContent, { el: tags[t], rect: tagRect }, {
        align: 'center', pad: 4, fallbackColor: theme.text
      });
    }
    var textarea = byId('link-input');
    if (textarea && visibleRect(textarea)) {
      drawParagraph(ctx, textarea, theme);
    }
    var buttons = all('button');
    for (var b = 0; b < buttons.length; b += 1) {
      var btn = buttons[b];
      var bRect = visibleRect(btn);
      if (!bRect) continue;
      var label = String(btn.innerText != null ? btn.innerText : btn.textContent || '').trim();
      if (!label) continue;
      var bStyle = css(btn);
      var color = bStyle && colorVisible(bStyle.color) ? bStyle.color : theme.text;
      drawLine(ctx, label, { el: btn, rect: bRect }, {
        align: 'center', pad: 4, fallbackColor: color
      });
    }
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
  function measure() {
    var d = getDoc();
    var W = Math.max(1, root.innerWidth || (d && d.documentElement && d.documentElement.clientWidth) || 390);
    var H = Math.max(1, root.innerHeight || (d && d.documentElement && d.documentElement.clientHeight) || 780);
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    state.W = W;
    state.H = H;
    state.dpr = dpr;
    var els = getEls();
    var canvas = els.canvas;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (canvas.style) {
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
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
      var d = getDoc();
      var W = Math.max(1, root.innerWidth || (d && d.documentElement && d.documentElement.clientWidth) || state.W);
      var H = Math.max(1, root.innerHeight || (d && d.documentElement && d.documentElement.clientHeight) || state.H);
      if (W !== state.W || H !== state.H) {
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
