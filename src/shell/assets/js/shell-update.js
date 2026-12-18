/* 外壳“检查更新”：在原始 Video Downloader 页面的“我的”页注入检查更新入口，
 * 静默检测 GitHub Release 并在有新版时提示下载安装。下载、SHA-256 与签名校验由原生桥完成。 */
(function (root, doc) {
  'use strict';

  var API_URL = 'https://api.github.com/repos/Gitleonan/hentai-mask/releases/latest';
  var RELEASE_BASE = 'https://github.com/Gitleonan/hentai-mask/releases/download/';
  var IGNORE_KEY = 'vdl_ignored_update_v1';
  var CACHE_KEY = 'vdl_update_cache_v1';
  var LAST_CHECK_KEY = 'vdl_update_checked_at_v1';
  var AUTO_CHECK_MS = 6 * 60 * 60 * 1000;
  var AUTO_DELAY_MS = 1200;

  var state = {
    current: null,
    latest: null,
    checking: false,
    busy: false,
    modalOpen: false,
    autoShown: false,
    rowLabel: null,
    modal: null,
    els: {}
  };

  function getDoc() { return doc || (root && root.document) || null; }
  function bridge() { return root && root.AppBridge; }
  function bridgeReady() {
    var b = bridge();
    return !!(b && typeof b.appVersion === 'function' && typeof b.downloadUpdate === 'function');
  }
  function storageGet(key) {
    try { return root.localStorage ? root.localStorage.getItem(key) : null; } catch (_) { return null; }
  }
  function storageSet(key, value) {
    try { if (root.localStorage) root.localStorage.setItem(key, String(value)); } catch (_) {}
  }
  function storageRemove(key) {
    try { if (root.localStorage) root.localStorage.removeItem(key); } catch (_) {}
  }
  function el(tag, className, id) {
    var d = getDoc();
    var node = d.createElement(tag);
    if (className) node.className = className;
    if (id) node.id = id;
    return node;
  }
  function text(node, value) { node.textContent = String(value == null ? '' : value); }

  /* ========================= 版本与 Release 解析 ========================= */
  function parseSemver(value) {
    var m = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(value || '').trim());
    if (!m) return null;
    return [Number(m[1]), Number(m[2]), Number(m[3])];
  }
  function compareVersions(a, b) {
    var va = Array.isArray(a) ? a : parseSemver(a);
    var vb = Array.isArray(b) ? b : parseSemver(b);
    if (!va || !vb) return 0;
    for (var i = 0; i < 3; i += 1) {
      if (va[i] !== vb[i]) return va[i] > vb[i] ? 1 : -1;
    }
    return 0;
  }
  function parseCurrentVersion() {
    var b = bridge();
    if (!b || typeof b.appVersion !== 'function') return null;
    var raw = '';
    try { raw = String(b.appVersion() || ''); } catch (_) { return null; }
    var m = /(\d+\.\d+\.\d+)/.exec(raw);
    if (!m) return null;
    var codeMatch = /\((\d+)\)/.exec(raw);
    return { version: m[1], code: codeMatch ? Number(codeMatch[1]) : 0, raw: raw.trim() };
  }
  function apkName(version) {
    return 'Video.Downloader-v' + version + '.apk';
  }
  function parseRelease(payload) {
    if (!payload || typeof payload !== 'object') return null;
    if (payload.draft || payload.prerelease) return null;
    var tag = typeof payload.tag_name === 'string' ? payload.tag_name.trim() : '';
    if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) return null;
    var version = tag.slice(1);
    var name = apkName(version);
    var assets = Array.isArray(payload.assets) ? payload.assets : [];
    var asset = null;
    for (var i = 0; i < assets.length; i += 1) {
      if (assets[i] && assets[i].name === name) { asset = assets[i]; break; }
    }
    if (!asset) return null;
    var expectedUrl = RELEASE_BASE + tag + '/' + name;
    if (asset.browser_download_url !== expectedUrl) return null;
    var digest = typeof asset.digest === 'string' ? asset.digest : '';
    if (!/^sha256:[0-9a-fA-F]{64}$/.test(digest)) return null;
    var size = Number(asset.size);
    if (!isFinite(size) || size <= 0 || size > 700 * 1024 * 1024) return null;
    return {
      tag: tag,
      version: version,
      name: name,
      url: expectedUrl,
      sha256: digest.slice(7).toLowerCase(),
      size: size,
      notes: typeof payload.body === 'string' ? payload.body.trim() : ''
    };
  }
  function formatSize(bytes) {
    if (!bytes || bytes < 0) return '';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }
  /* 更新弹层位于伪装外壳内，不展示 Release 附注里可能暴露里层项目的署名行。 */
  function sanitizeNotes(notes) {
    return String(notes || '')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .split(/\r?\n/)
      .filter(function (line) { return !/hentai|twobirdsfly|mask/i.test(line); })
      .join('\n')
      .trim();
  }

  /* ========================= UI ========================= */
  function setLabel(value) {
    if (state.rowLabel) text(state.rowLabel, value);
  }
  function buildRow() {
    var d = getDoc();
    var pageMe = d && d.getElementById ? d.getElementById('page-me') : null;
    if (!pageMe || !state.current) return false;
    var row = el('div', 'set-row', 'shell-update-row');
    row.setAttribute('role', 'button');
    row.setAttribute('tabindex', '0');
    var icon = el('div', 'si');
    icon.setAttribute('aria-hidden', 'true');
    icon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/></svg>';
    var body = el('div', 'st');
    var name = el('div', 'n');
    text(name, '检查更新');
    var label = el('div', 'd', 'shell-update-label');
    text(label, '当前版本 v' + state.current.version);
    body.appendChild(name);
    body.appendChild(label);
    var chev = el('div', 'chev');
    text(chev, '›');
    row.appendChild(icon);
    row.appendChild(body);
    row.appendChild(chev);
    state.rowLabel = label;

    var group = el('div', 'set-group', 'shell-update-group');
    group.appendChild(row);
    var about = typeof pageMe.querySelector === 'function' ? pageMe.querySelector('.about-card') : null;
    if (about && about.parentNode) about.parentNode.insertBefore(group, about);
    else pageMe.appendChild(group);

    row.addEventListener('click', function () { check(true); });
    row.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        check(true);
      }
    });
    return true;
  }

  function ensureModal() {
    if (state.modal) return state.modal;
    var d = getDoc();
    if (!d || !d.body) return null;
    var modal = el('div', 'shell-update-modal');
    modal.id = 'shell-update-modal';
    modal.hidden = true;
    var backdrop = el('div', 'shell-update-backdrop');
    var card = el('div', 'shell-update-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'shell-update-title');
    var head = el('div', 'shell-update-head');
    var title = el('h3', '', 'shell-update-title');
    text(title, '发现新版本');
    var close = el('button', 'shell-update-close', 'shell-update-close');
    close.setAttribute('aria-label', '关闭');
    text(close, '×');
    head.appendChild(title);
    head.appendChild(close);
    var versions = el('div', 'shell-update-versions', 'shell-update-versions');
    var notes = el('div', 'shell-update-notes', 'shell-update-notes');
    var progress = el('div', 'shell-update-progress', 'shell-update-progress');
    progress.hidden = true;
    var bar = el('div', 'shell-update-bar', 'shell-update-bar');
    progress.appendChild(bar);
    var message = el('div', 'shell-update-message', 'shell-update-message');
    var actions = el('div', 'shell-update-actions');
    var later = el('button', 'shell-update-btn ghost', 'shell-update-later');
    text(later, '稍后');
    var ignore = el('button', 'shell-update-btn ghost', 'shell-update-ignore');
    text(ignore, '不再提醒');
    var install = el('button', 'shell-update-btn primary', 'shell-update-install');
    text(install, '下载并安装');
    actions.appendChild(later);
    actions.appendChild(ignore);
    actions.appendChild(install);
    card.appendChild(head);
    card.appendChild(versions);
    card.appendChild(notes);
    card.appendChild(progress);
    card.appendChild(message);
    card.appendChild(actions);
    modal.appendChild(backdrop);
    modal.appendChild(card);
    d.body.appendChild(modal);

    backdrop.addEventListener('click', function () { if (!state.busy) closeModal(); });
    close.addEventListener('click', function () { if (!state.busy) closeModal(); });
    later.addEventListener('click', function () { if (!state.busy) closeModal(); });
    ignore.addEventListener('click', function () {
      if (state.busy || !state.latest) return;
      storageSet(IGNORE_KEY, state.latest.version);
      closeModal();
      setLabel('当前版本 v' + state.current.version);
    });
    install.addEventListener('click', function () {
      if (state.busy || !state.latest) return;
      startInstall();
    });

    state.modal = modal;
    state.els = {
      title: title, versions: versions, notes: notes, progress: progress, bar: bar,
      message: message, later: later, ignore: ignore, install: install
    };
    return modal;
  }
  function closeModal() {
    if (!state.modal) return;
    state.modal.hidden = true;
    state.modalOpen = false;
  }
  function openModal(info) {
    var modal = ensureModal();
    if (!modal) return;
    state.latest = info;
    var els = state.els;
    text(els.title, '发现新版本 v' + info.version);
    text(els.versions, '当前版本 v' + state.current.version + ' · 最新版本 v' + info.version
      + (info.size ? ' · ' + formatSize(info.size) : ''));
    var notes = sanitizeNotes(info.notes) || '包含最新修复与改进。';
    if (notes.length > 1500) notes = notes.slice(0, 1500) + '…';
    text(els.notes, notes);
    els.progress.hidden = true;
    els.bar.style.width = '0%';
    text(els.message, '');
    els.later.disabled = false;
    els.ignore.disabled = false;
    els.install.disabled = false;
    els.install.hidden = false;
    text(els.install, '下载并安装');
    modal.hidden = false;
    state.modalOpen = true;
  }

  function showProgress(percent) {
    var els = state.els;
    if (!els.progress) return;
    els.progress.hidden = false;
    els.bar.style.width = Math.max(0, Math.min(100, Math.round(percent))) + '%';
  }
  function startInstall() {
    var b = bridge();
    if (!b || typeof b.downloadUpdate !== 'function' || !state.latest) return;
    state.busy = true;
    var els = state.els;
    els.later.disabled = true;
    els.ignore.disabled = true;
    els.install.disabled = true;
    text(els.install, '正在更新…');
    text(els.message, '正在准备下载…');
    showProgress(0);
    try {
      b.downloadUpdate(state.latest.url, state.latest.sha256, state.latest.size, state.latest.version);
    } catch (_) {
      handleProgress({ phase: 'error', message: '无法启动更新下载，请稍后重试' });
    }
  }
  function handleProgress(event) {
    if (!event || typeof event !== 'object' || !state.modalOpen || !state.latest) return;
    var els = state.els;
    var phase = String(event.phase || '');
    if (phase === 'downloading') {
      var total = Number(event.total) || state.latest.size || 0;
      var received = Number(event.received) || 0;
      var percent = total > 0 ? (received / total) * 100 : 0;
      showProgress(percent);
      text(els.message, '正在下载更新… ' + Math.round(percent) + '%');
      return;
    }
    if (phase === 'verifying') {
      showProgress(100);
      text(els.message, '正在校验安装包…');
      return;
    }
    if (phase === 'permission') {
      state.busy = false;
      showProgress(100);
      text(els.message, event.message || '请在系统设置中允许安装此应用提供的更新，返回后再次点击继续安装');
      els.later.disabled = false;
      els.ignore.disabled = false;
      els.install.disabled = false;
      text(els.install, '继续安装');
      return;
    }
    if (phase === 'installing') {
      showProgress(100);
      text(els.message, '正在打开系统安装器…');
      return;
    }
    if (phase === 'done') {
      state.busy = false;
      els.progress.hidden = true;
      text(els.message, '已调起系统安装，请按系统提示完成更新');
      els.later.disabled = false;
      els.ignore.disabled = true;
      els.install.disabled = true;
      text(els.install, '已就绪');
      return;
    }
    if (phase === 'error') {
      state.busy = false;
      els.progress.hidden = true;
      text(els.message, event.message || '更新失败，请稍后重试');
      els.later.disabled = false;
      els.ignore.disabled = false;
      els.install.disabled = false;
      text(els.install, '重试');
    }
  }

  /* ========================= 检查更新 ========================= */
  function readCache() {
    var raw = storageGet(CACHE_KEY);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return null;
      return parsed;
    } catch (_) { return null; }
  }
  function saveCache(etag, release) {
    try {
      storageSet(CACHE_KEY, JSON.stringify({ etag: etag || '', release: release || null, at: Date.now() }));
    } catch (_) {}
  }
  function useRelease(info, manual) {
    state.latest = info || null;
    var newer = info && compareVersions(info.version, state.current.version) > 0;
    if (newer) {
      setLabel('发现新版本 v' + info.version);
      var ignored = storageGet(IGNORE_KEY) === info.version;
      if (manual || (!ignored && !state.autoShown)) {
        state.autoShown = true;
        openModal(info);
      }
    } else {
      state.latest = null;
      setLabel(manual ? '已是最新版本 · v' + state.current.version : '当前版本 v' + state.current.version);
    }
    storageSet(LAST_CHECK_KEY, String(Date.now()));
  }
  function fetchRelease(manual) {
    if (state.checking) return Promise.resolve(null);
    state.checking = true;
    if (manual) setLabel('正在检查更新…');
    var cache = readCache();
    var headers = { Accept: 'application/vnd.github+json' };
    if (cache && cache.etag) headers['If-None-Match'] = cache.etag;
    return root.fetch(API_URL, { method: 'GET', cache: 'no-store', headers: headers })
      .then(function (res) {
        if (res.status === 304 && cache && cache.release) {
          return { payload: cache.release, etag: cache.etag, fromCache: true };
        }
        if (!res.ok) {
          if (res.status === 403) throw new Error('rate');
          throw new Error('http');
        }
        var etag = '';
        try { etag = res.headers && res.headers.get ? (res.headers.get('etag') || '') : ''; } catch (_) {}
        return res.json().then(function (payload) { return { payload: payload, etag: etag }; });
      })
      .then(function (result) {
        if (result.fromCache) return result.payload;
        var info = parseRelease(result.payload);
        saveCache(result.etag, info);
        return info;
      })
      .then(function (info) {
        state.checking = false;
        useRelease(info, manual);
        return info;
      })
      .catch(function () {
        state.checking = false;
        if (manual) setLabel('检查失败，点击重试');
        return null;
      });
  }
  function check(manual) {
    if (!state.current || !bridgeReady()) return Promise.resolve(null);
    if (state.busy) return Promise.resolve(null);
    if (manual) return fetchRelease(true);
    var last = Number(storageGet(LAST_CHECK_KEY) || 0);
    if (last > 0 && Date.now() - last < AUTO_CHECK_MS) {
      var cache = readCache();
      if (cache && cache.release) useRelease(cache.release, false);
      return Promise.resolve(cache ? cache.release : null);
    }
    if (root.navigator && root.navigator.onLine === false) return Promise.resolve(null);
    return fetchRelease(false);
  }
  function scheduleAutoCheck() {
    var run = function () { check(false); };
    if (typeof root.setTimeout === 'function') root.setTimeout(run, AUTO_DELAY_MS);
  }
  function init() {
    if (!bridgeReady()) return false;
    state.current = parseCurrentVersion();
    if (!state.current) return false;
    if (!buildRow()) return false;
    scheduleAutoCheck();
    return true;
  }

  if (root) {
    root.__shellUpdate = {
      parseSemver: parseSemver,
      apkName: apkName,
      compareVersions: compareVersions,
      parseRelease: parseRelease,
      check: check,
      init: init
    };
    root.__shellUpdateProgress = handleProgress;
  }
  if (getDoc()) {
    var d = getDoc();
    if (d.readyState === 'loading') {
      d.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis, typeof document !== 'undefined' ? document : null);
