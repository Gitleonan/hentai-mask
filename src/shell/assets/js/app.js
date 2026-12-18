/* Video Downloader 外壳页面交互逻辑：解析、预览、下载任务、历史与主题。 */
(function () {
  'use strict';

  var core = window.ShellCore;
  if (!core) return;

  var THEME_BG = { light: '#f4f8f7', dark: '#0a1211' };
  var PLATFORM_TEXT = {
    douyin: '抖音',
    xiaohongshu: '小红书',
    bilibili: '哔哩哔哩',
    youtube: 'YouTube',
    x: 'X',
    instagram: 'Instagram',
    other: '其他平台'
  };

  var state = {
    parsing: false,
    lastUrl: '',
    lastPlatform: 'other',
    result: null,
    selectedPart: 0,
    tasks: new Map(),
    taskOrder: [],
    taskPanelOpen: false,
    liveQueue: [],
    liveRunning: false,
    history: [],
    theme: 'light'
  };

  var els = {};
  var toastTimer = null;

  function hasBridge(name) {
    var bridge = window.AppBridge;
    return !!(bridge && typeof bridge[name] === 'function');
  }

  function bridgeCall(name) {
    var bridge = window.AppBridge;
    if (!bridge || typeof bridge[name] !== 'function') return undefined;
    var args = Array.prototype.slice.call(arguments, 1);
    try {
      return bridge[name].apply(bridge, args);
    } catch (_) {
      return undefined;
    }
  }

  function create(tag, attrs, children) {
    var node = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (key) {
        var value = attrs[key];
        if (value === null || value === undefined || value === false) return;
        if (key === 'className') node.className = value;
        else if (key === 'text') node.textContent = value;
        else if (key === 'onClick') node.addEventListener('click', value);
        else if (key === 'onError') node.addEventListener('error', value);
        else if (key === 'onChange') node.addEventListener('change', value);
        else if (value === true) node.setAttribute(key, '');
        else node.setAttribute(key, String(value));
      });
    }
    if (children) {
      children.forEach(function (child) {
        if (child === null || child === undefined || child === false) return;
        node.appendChild(typeof child === 'string' ? document.createTextNode(child) : child);
      });
    }
    return node;
  }

  function httpUrl(value) {
    if (typeof value !== 'string') return '';
    var text = value.trim();
    return /^https?:\/\//i.test(text) ? text : '';
  }

  function formatBytes(value) {
    var bytes = Number(value) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  function formatTime(timestamp) {
    var date = new Date(Number(timestamp) || 0);
    if (Number.isNaN(date.getTime())) return '';
    var pad = function (n) { return ('0' + n).slice(-2); };
    return (date.getMonth() + 1) + '-' + pad(date.getDate()) + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function setStatus(text) {
    if (!els.statusBanner) return;
    if (!text) {
      els.statusBanner.hidden = true;
      els.statusBanner.textContent = '';
      return;
    }
    els.statusBanner.textContent = text;
    els.statusBanner.hidden = false;
  }

  function setError(text) {
    if (!els.errorBanner) return;
    if (!text) {
      els.errorBanner.hidden = true;
      els.errorBanner.textContent = '';
      return;
    }
    els.errorBanner.textContent = text;
    els.errorBanner.hidden = false;
  }

  function showToast(text) {
    if (!els.toast) return;
    els.toast.textContent = text;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      els.toast.hidden = true;
    }, 2600);
  }

  function setLoading(loading, text) {
    if (els.loadingPanel) {
      els.loadingPanel.hidden = !loading;
      if (els.loadingText && text) els.loadingText.textContent = text;
    }
    if (els.parseButton) els.parseButton.disabled = !!loading;
    if (els.pasteButton) els.pasteButton.disabled = !!loading;
  }

  function applyTheme(mode, persist) {
    var next = mode === 'dark' ? 'dark' : 'light';
    state.theme = next;
    document.documentElement.setAttribute('data-theme', next);
    if (els.themeToggle) {
      els.themeToggle.textContent = next === 'dark' ? '☀' : '☾';
      els.themeToggle.setAttribute('aria-label', next === 'dark' ? '切换到浅色主题' : '切换到深色主题');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_BG[next]);
    if (persist) {
      try {
        localStorage.setItem(core.THEME_KEY, next);
      } catch (_) {}
    }
    if (hasBridge('syncSystemBars')) {
      bridgeCall('syncSystemBars', THEME_BG[next], next === 'light');
    }
  }

  function loadTheme() {
    var stored = '';
    try {
      stored = localStorage.getItem(core.THEME_KEY) || '';
    } catch (_) {}
    if (stored === 'light' || stored === 'dark') return stored;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function loadVersion() {
    var version = '';
    if (hasBridge('appVersion')) {
      try {
        version = String(bridgeCall('appVersion') || '');
      } catch (_) {}
    }
    if (els.versionText) {
      els.versionText.textContent = version ? '版本 ' + version : '网页预览';
    }
  }

  function updatePlatformChip() {
    if (!els.platformChip) return;
    var input = els.linkInput ? els.linkInput.value : '';
    if (core.isMaskValue(input)) {
      els.platformChip.textContent = '面具入口';
      els.platformChip.hidden = false;
      return;
    }
    var url = core.extractUrl(input);
    if (!url) {
      els.platformChip.hidden = true;
      els.platformChip.textContent = '';
      return;
    }
    var platform = core.detectPlatform(url);
    els.platformChip.textContent = PLATFORM_TEXT[platform] || core.platformLabel(platform);
    els.platformChip.hidden = false;
  }

  /* ---------- 剪贴板与目录 ---------- */
  function pasteFromClipboard() {
    var text = '';
    if (hasBridge('readClipboard')) {
      try {
        text = String(bridgeCall('readClipboard') || '');
      } catch (_) {}
    }
    if (text) {
      finishPaste(text);
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
      navigator.clipboard.readText().then(finishPaste).catch(function () {
        setError('无法读取剪贴板，请手动粘贴链接');
      });
      return;
    }
    setError('当前环境无法读取剪贴板，请手动粘贴链接');
  }

  function finishPaste(text) {
    if (!text) {
      setError('剪贴板为空，请先复制分享链接');
      return;
    }
    setError('');
    els.linkInput.value = text;
    updatePlatformChip();
    showToast('已从剪贴板读取');
    els.linkInput.focus();
  }

  function copyText(text, okMessage) {
    if (!text) return;
    var copied = false;
    if (hasBridge('writeClipboard')) {
      bridgeCall('writeClipboard', text);
      copied = true;
    }
    if (copied) {
      showToast(okMessage || '已复制');
      return;
    }
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(text).then(function () {
        showToast(okMessage || '已复制');
      }).catch(function () {
        showToast('复制失败，请手动复制');
      });
      return;
    }
    try {
      var helper = create('textarea', { readonly: true, 'aria-hidden': 'true' });
      helper.value = text;
      helper.style.position = 'fixed';
      helper.style.opacity = '0';
      document.body.appendChild(helper);
      helper.select();
      copied = document.execCommand('copy');
      helper.remove();
    } catch (_) {}
    showToast(copied ? (okMessage || '已复制') : '复制失败，请手动复制');
  }

  function openDownloadDirectory() {
    if (hasBridge('openDownloadDir')) {
      bridgeCall('openDownloadDir');
      return;
    }
    showToast('浏览器预览无法打开下载目录，请在 Android 应用内使用');
  }

  /* 进入 Hentai-Park：有转场模块时先播放瓷壳碎裂动画，结束后再调用原生桥。 */
  function openHentaiFromShell() {
    var bridge = window.AppBridge;
    if (!bridge || typeof bridge.openHentai !== 'function') return false;
    var go = function () {
      try { bridge.openHentai(); } catch (_) {}
    };
    var transition = window.MaskTransition;
    if (transition && typeof transition.enter === 'function') {
      try {
        transition.enter(go);
        return true;
      } catch (_) {}
    }
    go();
    return true;
  }

  /* ---------- 抖音短链还原与解析 ---------- */
  function resolveDouyinShortLink(url) {
    if (!core.isDouyinShortLink(url) || !hasBridge('resolveRedirect')) {
      return Promise.resolve(url);
    }
    return new Promise(function (resolve) {
      var settled = false;
      var timer = null;
      function finish(value) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value || url);
      }
      window.__nativeResolved = function (payload) {
        finish(payload && payload.ok && payload.url ? String(payload.url) : url);
      };
      timer = setTimeout(function () { finish(url); }, 8000);
      bridgeCall('resolveRedirect', url);
    });
  }

  function parseInput() {
    if (state.parsing) return;
    var raw = els.linkInput ? els.linkInput.value : '';
    if (core.isMaskValue(raw)) {
      if (openHentaiFromShell()) return;
      setStatus('当前为网页预览，请在 Android 应用内输入 hentai 进入 Hentai-Park。');
      setError('');
      return;
    }
    var extracted = core.extractUrl(raw);
    if (!extracted) {
      setError('没有识别到有效链接，请粘贴分享文案或输入完整网址');
      setStatus('');
      return;
    }
    state.parsing = true;
    setError('');
    setStatus('');
    setLoading(true, '正在解析链接…');
    var platform = core.detectPlatform(extracted);
    var targetUrl = extracted;
    resolveDouyinShortLink(targetUrl)
      .then(function (resolved) {
        targetUrl = core.normalizeResolvedUrl(resolved || targetUrl, platform);
        var resolvedPlatform = core.detectPlatform(targetUrl);
        if (resolvedPlatform !== 'other') platform = resolvedPlatform;
        return fetch(core.buildParseUrl(targetUrl), {
          method: 'GET',
          headers: { Accept: 'application/json' }
        });
      })
      .then(function (response) {
        return response.json().then(function (payload) {
          return { response: response, payload: payload };
        }, function () {
          throw new Error('解析服务返回了无法读取的数据');
        });
      })
      .then(function (result) {
        if (!result.response.ok) {
          var failed = core.unwrapApiResponse(result.payload);
          throw new Error(!failed.ok ? failed.error : '解析服务返回错误（HTTP ' + result.response.status + '）');
        }
        var unwrapped = core.unwrapApiResponse(result.payload);
        if (!unwrapped.ok) throw new Error(unwrapped.error);
        state.lastUrl = targetUrl;
        state.lastPlatform = platform;
        state.result = { data: unwrapped.data, platform: platform, sourceUrl: targetUrl };
        state.selectedPart = 0;
        renderResult();
        var item = core.makeHistoryItem(targetUrl, platform, unwrapped.data);
        state.history = core.addHistory(state.history, item, core.HISTORY_LIMIT);
        saveHistory();
        renderHistory();
      })
      .catch(function (error) {
        state.result = null;
        renderResult();
        var message = error && error.message ? error.message : '解析失败，请稍后重试';
        if (error && error.name === 'TypeError') message = '无法连接解析服务，请检查网络后重试';
        setError('解析失败：' + message);
      })
      .then(function () {
        state.parsing = false;
        setLoading(false);
      });
  }

  function parseStoredUrl(url) {
    els.linkInput.value = url;
    updatePlatformChip();
    parseInput();
  }

  /* ---------- 任务岛（真实原生事件驱动） ---------- */
  function fallbackVisuals(task) {
    return task.fallbacks && task.fallbacks.length > 0;
  }

  function emitHintForUnsupported() {
    showToast('浏览器预览无法保存文件，请在 Android 应用内下载');
  }

  function trackTask(task) {
    state.tasks.set(task.url, task);
    if (state.taskOrder.indexOf(task.url) === -1) state.taskOrder.push(task.url);
    renderTasks();
  }

  function startNativeDownload(url, filename, fallbacks, meta) {
    var safeUrl = httpUrl(url);
    if (!safeUrl) {
      showToast('下载地址无效');
      return null;
    }
    if (!hasBridge('download')) {
      emitHintForUnsupported();
      return null;
    }
    var prior = state.tasks.get(safeUrl);
    if (prior) {
      prior.status = 'queued';
      prior.bytes = 0;
      prior.total = 0;
      prior.filename = filename;
      prior.meta = meta || prior.meta || null;
      prior.note = '';
      prior.fallbacks = Array.isArray(fallbacks) ? fallbacks.slice(0, 1) : [];
      prior.initialFallbacks = prior.fallbacks.slice();
    } else {
      prior = {
        url: safeUrl,
        filename: filename,
        kind: 'download',
        status: 'queued',
        bytes: 0,
        total: 0,
        fallbacks: Array.isArray(fallbacks) ? fallbacks.slice(0, 1) : [],
        initialFallbacks: [],
        meta: meta || null,
        addedAt: Date.now()
      };
      prior.initialFallbacks = prior.fallbacks.slice();
      trackTask(prior);
    }
    renderTasks();
    bridgeCall('download', safeUrl, filename);
    return prior;
  }

  function enqueueLivePhoto(live, baseName) {
    var still = httpUrl(live.stillUrl);
    var video = httpUrl(live.videoUrl);
    var backup = httpUrl(live.backupVideoUrl);
    if (!still || !video) {
      showToast('实况素材地址无效');
      return;
    }
    if (!hasBridge('saveLivePhoto')) {
      startNativeDownload(still, core.buildFilename(baseName, core.extensionFromUrl(still, 'jpg')), [], null);
      return;
    }
    var payload = {
      stillUrl: still,
      videoUrl: video,
      backupVideoUrl: backup,
      baseName: core.cleanBaseName(baseName, 'live')
    };
    var task = state.tasks.get(still);
    if (task) {
      task.status = 'queued';
      task.bytes = 0;
      task.total = 0;
      task.payload = payload;
      task.filename = core.cleanBaseName(payload.baseName, 'live') + '.jpg';
    } else {
      task = {
        url: still,
        filename: core.cleanBaseName(payload.baseName, 'live') + '.jpg',
        kind: 'live',
        status: 'queued',
        bytes: 0,
        total: 0,
        fallbacks: [],
        initialFallbacks: [],
        payload: payload,
        addedAt: Date.now()
      };
      trackTask(task);
    }
    if (!state.liveQueue.some(function (row) { return row.stillUrl === still; })) {
      state.liveQueue.push(payload);
    }
    renderTasks();
    pumpLiveQueue();
  }

  function pumpLiveQueue() {
    if (state.liveRunning) return;
    var next = state.liveQueue.shift();
    if (!next) return;
    state.liveRunning = true;
    renderTasks();
    bridgeCall('saveLivePhoto', next.stillUrl, next.videoUrl, next.backupVideoUrl || '', next.baseName);
  }

  function finishLiveTask(url) {
    if (state.liveRunning) state.liveRunning = false;
    renderTasks();
    pumpLiveQueue();
  }

  function ensureTaskForEvent(url) {
    var safeUrl = httpUrl(url) || String(url || '');
    var task = state.tasks.get(safeUrl);
    if (task) return task;
    task = {
      url: safeUrl,
      filename: core.buildFilename('download', core.extensionFromUrl(safeUrl, 'bin')),
      kind: 'download',
      status: 'running',
      bytes: 0,
      total: 0,
      fallbacks: [],
      initialFallbacks: [],
      meta: null,
      addedAt: Date.now()
    };
    trackTask(task);
    return task;
  }

  function onNativeStart(url) {
    if (!url) return;
    var task = ensureTaskForEvent(url);
    task.status = 'running';
    task.note = '';
    renderTasks();
  }

  function onNativeProgress(url, bytes, total) {
    if (!url) return;
    var task = ensureTaskForEvent(url);
    task.status = 'running';
    task.note = '';
    task.bytes = Math.max(0, Number(bytes) || 0);
    task.total = Math.max(0, Number(total) || 0);
    renderTasks();
  }

  function onNativeDone(url, ok, flag) {
    if (!url) return;
    var task = ensureTaskForEvent(url);
    var success = !!ok;
    if (success) {
      task.status = 'done';
      if (task.total > 0) task.bytes = task.total;
      renderTasks();
    } else {
      var next = task.fallbacks && task.fallbacks.length > 0 ? task.fallbacks.shift() : '';
      if (next) {
        task.status = 'failed';
        task.note = '主地址失败，已切换备用地址';
        renderTasks();
        startNativeDownload(next, task.filename, [], task.meta);
      } else {
        task.status = 'failed';
        task.note = '下载失败，可点继续重试';
        renderTasks();
      }
    }
    if (task.kind === 'live') finishLiveTask(task.url);
  }

  function onNativeCancelled(url) {
    if (!url) return;
    var task = ensureTaskForEvent(url);
    task.status = 'cancelled';
    task.note = '已取消，可点继续重新下载';
    renderTasks();
    if (task.kind === 'live') finishLiveTask(task.url);
  }

  function cancelTask(url) {
    var task = state.tasks.get(url);
    if (!task) return;
    if (task.kind === 'live' && task.status === 'queued') {
      state.liveQueue = state.liveQueue.filter(function (row) { return row.stillUrl !== url; });
      task.status = 'cancelled';
      task.note = '已从队列移除';
      renderTasks();
      return;
    }
    if (hasBridge('cancelDownload')) {
      bridgeCall('cancelDownload', url);
    }
    task.status = 'cancelled';
    task.note = '正在取消…';
    renderTasks();
  }

  function continueTask(url) {
    var task = state.tasks.get(url);
    if (!task) return;
    if (task.kind === 'live' && task.payload) {
      var payload = task.payload;
      task.status = 'queued';
      task.bytes = 0;
      task.total = 0;
      task.note = '';
      if (!state.liveQueue.some(function (row) { return row.stillUrl === payload.stillUrl; })) {
        state.liveQueue.push(payload);
      }
      renderTasks();
      pumpLiveQueue();
      return;
    }
    startNativeDownload(task.url, task.filename, task.initialFallbacks || [], task.meta);
  }

  function removeTask(url) {
    if (!state.tasks.has(url)) return;
    state.tasks.delete(url);
    state.taskOrder = state.taskOrder.filter(function (key) { return key !== url; });
    renderTasks();
  }

  function taskStateText(task) {
    if (task.status === 'queued') return task.kind === 'live' ? '排队合成' : '排队中';
    if (task.status === 'running') return task.kind === 'live' ? '合成中' : '下载中';
    if (task.status === 'done') return task.kind === 'live' ? '已合成' : '已完成';
    if (task.status === 'failed') return '失败';
    if (task.status === 'cancelled') return '已取消';
    return task.status;
  }

  function renderTasks() {
    if (!els.taskDock || !els.taskList) return;
    var order = state.taskOrder.slice();
    var active = order.filter(function (url) {
      var task = state.tasks.get(url);
      return task && (task.status === 'queued' || task.status === 'running');
    }).length;
    els.taskDock.hidden = order.length === 0;
    if (els.taskBadge) els.taskBadge.textContent = String(active || order.length);
    if (els.taskPanel) els.taskPanel.hidden = !state.taskPanelOpen;
    if (els.taskToggle) els.taskToggle.setAttribute('aria-expanded', state.taskPanelOpen ? 'true' : 'false');
    els.taskList.textContent = '';
    order.forEach(function (url) {
      var task = state.tasks.get(url);
      if (!task) return;
      var percent = task.total > 0 ? Math.min(100, Math.round((task.bytes / task.total) * 100)) : 0;
      var indeterminate = task.status === 'running' && task.total <= 0;
      var track = create('div', { className: 'progress-track' + (indeterminate ? ' indeterminate' : '') });
      var fill = create('div', { className: 'progress-fill' });
      if (task.total > 0) fill.style.width = percent + '%';
      track.appendChild(fill);
      var detail = task.total > 0
        ? formatBytes(task.bytes) + ' / ' + formatBytes(task.total) + ' · ' + percent + '%'
        : (task.bytes > 0 ? '已接收 ' + formatBytes(task.bytes) : (task.status === 'queued' ? '等待开始' : '未知大小'));
      var actions = create('div', { className: 'task-actions' });
      if (task.status === 'queued' || task.status === 'running') {
        actions.appendChild(create('button', { type: 'button', text: '取消', onClick: function () { cancelTask(url); } }));
      }
      if (task.status === 'cancelled' || task.status === 'failed') {
        actions.appendChild(create('button', { type: 'button', text: '继续', onClick: function () { continueTask(url); } }));
      }
      if (task.status !== 'queued' && task.status !== 'running') {
        actions.appendChild(create('button', { type: 'button', text: '移除', onClick: function () { removeTask(url); } }));
      }
      var row = create('li', { className: 'task-row' }, [
        create('div', { className: 'task-row-top' }, [
          create('span', { className: 'task-name', text: task.filename }),
          create('span', { className: 'task-state ' + task.status, text: taskStateText(task) })
        ]),
        track,
        create('div', { className: 'task-row-bottom' }, [
          create('span', { text: task.note || detail }),
          actions
        ])
      ]);
      els.taskList.appendChild(row);
    });
  }

  /* ---------- 结果渲染 ---------- */
  function currentView() {
    if (!state.result) return null;
    var data = state.result.data;
    var pages = core.normalizePages(data);
    var page = null;
    if (pages.length > 0) {
      var index = Math.min(Math.max(state.selectedPart, 0), pages.length - 1);
      page = pages[index];
    }
    var merged = page && page.raw ? Object.assign({}, data, page.raw) : data;
    var videoSources = core.pickVideoSources(merged, state.result.platform).filter(httpUrl);
    var audioSources = core.pickAudioSources(merged).filter(httpUrl);
    var hls = core.isHls(merged) || (videoSources.length > 0 && videoSources.every(function (url) { return core.isHls({ url: url }); }));
    return {
      data: data,
      merged: merged,
      pages: pages,
      page: page,
      platform: state.result.platform,
      sourceUrl: state.result.sourceUrl,
      videoSources: videoSources,
      audioSources: audioSources,
      hls: hls
    };
  }

  function makeCopyButton(text, label) {
    var url = text || state.lastUrl;
    return create('button', {
      className: 'action-button ghost',
      type: 'button',
      text: label || '复制原链接',
      onClick: function () { copyText(url, '已复制原链接'); }
    });
  }

  function renderResult() {
    if (!els.resultPanel) return;
    els.resultPanel.textContent = '';
    var view = currentView();
    if (!view) {
      els.resultPanel.hidden = true;
      return;
    }
    els.resultPanel.hidden = false;
    var data = view.data;
    var isImage = core.isImageNote(data);
    var title = String(data.title || data.desc || view.sourceUrl || '解析结果');
    var platformName = PLATFORM_TEXT[view.platform] || core.platformLabel(view.platform);
    var tags = [create('span', { className: 'tag accent', text: platformName })];
    if (isImage) tags.push(create('span', { className: 'tag', text: '图文' }));
    else tags.push(create('span', { className: 'tag', text: view.hls ? 'HLS 流' : '视频' }));
    var duration = core.formatDuration(data.duration);
    if (duration) tags.push(create('span', { className: 'tag', text: duration }));
    if (view.pages.length > 1 || data.isMultiPart) {
      var pageCount = view.pages.length || (Array.isArray(data.pages) ? data.pages.length : 0) || 1;
      tags.push(create('span', { className: 'tag', text: '共 ' + pageCount + ' P' }));
    }
    var headChildren = [
      create('div', { className: 'result-tags' }, tags),
      create('h3', { className: 'result-title', text: title })
    ];
    if (data.desc && data.desc !== data.title) {
      headChildren.push(create('p', { className: 'result-desc', text: String(data.desc) }));
    }
    els.resultPanel.appendChild(create('div', { className: 'result-head' }, headChildren));

    if (view.pages.length > 1) {
      var parts = create('div', { className: 'parts-row', role: 'group', 'aria-label': '选择分 P' });
      view.pages.forEach(function (page, idx) {
        parts.appendChild(create('button', {
          className: 'part-button',
          type: 'button',
          'aria-pressed': idx === state.selectedPart ? 'true' : 'false',
          text: 'P' + page.index + (page.title && page.title !== 'P' + page.index ? ' · ' + page.title : ''),
          onClick: function () {
            state.selectedPart = idx;
            renderResult();
          }
        }));
      });
      els.resultPanel.appendChild(parts);
    }

    if (isImage) renderImageResult(view);
    else renderVideoResult(view);
  }

  function renderImageResult(view) {
    var data = view.data;
    var images = core.normalizeImages(data);
    if (images.length === 0) {
      els.resultPanel.appendChild(create('p', { className: 'notice-box', text: '没有从解析结果中找到图片地址，可以复制原链接后再试。' }));
      els.resultPanel.appendChild(create('div', { className: 'button-row' }, [makeCopyButton(view.sourceUrl)]));
      return;
    }
    var titleBase = core.cleanBaseName(data.title || 'image', 'image');
    var grid = create('div', { className: 'image-grid' });
    images.forEach(function (image, index) {
      var primary = httpUrl(image.url) || httpUrl(image.downloadUrl);
      var fallback = httpUrl(image.downloadUrl);
      if (!primary) return;
      var img = create('img', {
        loading: 'lazy',
        alt: '图片 ' + image.index,
        src: primary
      });
      var switched = false;
      img.addEventListener('error', function () {
        if (!switched && fallback && fallback !== primary) {
          switched = true;
          img.src = fallback;
        }
      });
      var live = image.live && httpUrl(image.live.videoUrl) ? image.live : null;
      var filename = core.buildFilename(titleBase, live ? 'jpg' : core.extensionFromUrl(primary, 'jpg'), images.length > 1 ? '-' + image.index : '');
      var button = create('button', {
        type: 'button',
        text: live ? '下载实况' : '下载这张',
        onClick: function () {
          if (live) {
            enqueueLivePhoto(live, core.cleanBaseName(titleBase + (images.length > 1 ? '-' + image.index : ''), 'live'));
          } else {
            startNativeDownload(primary, filename, fallback && fallback !== primary ? [fallback] : [], null);
          }
        }
      });
      var caption = create('figcaption', null, [
        create('span', { text: (live ? '实况 · ' : '') + '#' + image.index }),
        button
      ]);
      grid.appendChild(create('figure', { className: 'image-card' }, [img, caption]));
    });
    els.resultPanel.appendChild(grid);
    var all = create('div', { className: 'button-row' }, [
      create('button', {
        className: 'action-button accent',
        type: 'button',
        text: '全部下载',
        onClick: function () {
          images.forEach(function (image) {
            var primary = httpUrl(image.url) || httpUrl(image.downloadUrl);
            var fallback = httpUrl(image.downloadUrl);
            if (!primary) return;
            var live = image.live && httpUrl(image.live.videoUrl) ? image.live : null;
            var suffix = images.length > 1 ? '-' + image.index : '';
            if (live) {
              enqueueLivePhoto(live, core.cleanBaseName(titleBase + suffix, 'live'));
            } else {
              var filename = core.buildFilename(titleBase, core.extensionFromUrl(primary, 'jpg'), suffix);
              startNativeDownload(primary, filename, fallback && fallback !== primary ? [fallback] : [], null);
            }
          });
        }
      }),
      makeCopyButton(view.sourceUrl)
    ]);
    els.resultPanel.appendChild(all);
  }

  function renderVideoResult(view) {
    var data = view.data;
    var merged = view.merged;
    var videoSources = view.videoSources;
    var audioSources = view.audioSources;
    var cover = httpUrl(data.cover);
    if (cover) {
      var coverImg = create('img', { src: cover, alt: '封面', loading: 'lazy' });
      var coverFrame = create('div', { className: 'cover-frame' }, [coverImg]);
      coverImg.addEventListener('error', function () {
        coverFrame.hidden = true;
      });
      els.resultPanel.appendChild(coverFrame);
    }

    var metaParts = [];
    if (data.author) metaParts.push('作者：' + data.author);
    if (data.platform) metaParts.push('来源：' + data.platform);
    if (merged.isMultiPart) metaParts.push('多 P 内容');
    if (metaParts.length > 0) {
      els.resultPanel.appendChild(create('div', { className: 'result-meta' }, [
        create('span', { text: metaParts.join(' · ') })
      ]));
    }

    var previewSlot = create('div', { className: 'preview-slot' });
    var buttonRow = create('div', { className: 'button-row' });

    if (view.hls) {
      els.resultPanel.appendChild(create('p', {
        className: 'notice-box',
        text: '检测到 HLS 分片播放列表：不提供视频直接下载，可提取音频或复制原链接。'
      }));
    } else if (videoSources.length > 0) {
      var previewButton = create('button', {
        className: 'action-button ghost',
        type: 'button',
        text: '预览视频',
        onClick: function () {
          if (previewSlot.firstChild) {
            previewSlot.textContent = '';
            previewButton.textContent = '预览视频';
            return;
          }
          var video = create('video', { controls: true, playsinline: true, preload: 'metadata', src: videoSources[0] });
          previewSlot.appendChild(create('div', { className: 'preview-frame' }, [video]));
          previewButton.textContent = '关闭预览';
        }
      });
      buttonRow.appendChild(previewButton);
      buttonRow.appendChild(create('button', {
        className: 'action-button accent',
        type: 'button',
        text: '下载视频',
        onClick: function () {
          var ext = core.extensionFromUrl(videoSources[0], 'mp4');
          var filename = core.buildFilename(data.title || 'video', ext);
          startNativeDownload(videoSources[0], filename, videoSources.slice(1, 2), null);
        }
      }));
    }

    if (audioSources.length > 0) {
      var audioPreviewButton = create('button', {
        className: 'action-button ghost',
        type: 'button',
        text: '试听音频',
        onClick: function () {
          if (previewSlot.firstChild) {
            previewSlot.textContent = '';
            audioPreviewButton.textContent = '试听音频';
            return;
          }
          var audio = create('audio', { controls: true, preload: 'metadata', src: audioSources[0] });
          previewSlot.appendChild(create('div', { className: 'preview-frame' }, [audio]));
          audioPreviewButton.textContent = '关闭试听';
        }
      });
      buttonRow.appendChild(audioPreviewButton);
      buttonRow.appendChild(create('button', {
        className: 'action-button',
        type: 'button',
        text: '提取音频',
        onClick: function () {
          var ext = core.extensionFromUrl(audioSources[0], 'm4a');
          var filename = core.buildFilename(data.title || 'audio', ext);
          startNativeDownload(audioSources[0], filename, audioSources.slice(1, 2), null);
        }
      }));
    }

    if (videoSources.length === 0 && audioSources.length === 0) {
      els.resultPanel.appendChild(create('p', {
        className: 'notice-box',
        text: view.hls
          ? '该 HLS 结果没有可下载的音频地址，可以复制原链接。'
          : '未获取到可直接下载的媒体地址，可以复制原链接后稍后重试。'
      }));
    }

    els.resultPanel.appendChild(previewSlot);
    buttonRow.appendChild(makeCopyButton(view.sourceUrl));
    els.resultPanel.appendChild(buttonRow);
  }

  /* ---------- 历史记录 ---------- */
  function loadHistory() {
    try {
      var stored = JSON.parse(localStorage.getItem(core.HISTORY_KEY) || '[]');
      state.history = Array.isArray(stored) ? stored.filter(function (item) {
        return item && typeof item.url === 'string';
      }).slice(0, core.HISTORY_LIMIT) : [];
    } catch (_) {
      state.history = [];
    }
  }

  function saveHistory() {
    try {
      localStorage.setItem(core.HISTORY_KEY, JSON.stringify(state.history));
    } catch (_) {}
  }

  function renderHistory() {
    if (!els.historyList) return;
    els.historyList.textContent = '';
    var items = state.history;
    if (els.historyEmpty) els.historyEmpty.hidden = items.length > 0;
    items.forEach(function (item, index) {
      var detail = create('div', { className: 'history-detail', hidden: true }, [
        create('div', { text: '链接：' + item.url }),
        create('div', { text: '平台：' + (PLATFORM_TEXT[item.platform] || item.platform) + ' · 类型：' + (item.kind === 'image' ? '图文' : '视频') }),
        create('div', { text: '解析时间：' + formatTime(item.time) + (item.images ? ' · 图片 ' + item.images + ' 张' : '') })
      ]);
      var viewButton = create('button', {
        className: 'text-button',
        type: 'button',
        text: '查看',
        onClick: function () {
          detail.hidden = !detail.hidden;
          viewButton.textContent = detail.hidden ? '查看' : '收起';
        }
      });
      var retryButton = create('button', {
        className: 'text-button',
        type: 'button',
        text: '重试',
        onClick: function () { parseStoredUrl(item.url); }
      });
      var deleteButton = create('button', {
        className: 'text-button',
        type: 'button',
        text: '删除',
        onClick: function () {
          state.history.splice(index, 1);
          saveHistory();
          renderHistory();
        }
      });
      var node = create('li', { className: 'history-item' }, [
        create('div', { className: 'history-top' }, [
          create('div', null, [
            create('p', { className: 'history-title', text: item.title || item.url }),
            create('p', { className: 'history-url', text: item.url })
          ]),
          create('div', { className: 'history-actions' }, [viewButton, retryButton, deleteButton])
        ]),
        create('div', { className: 'history-meta' }, [
          create('span', { text: PLATFORM_TEXT[item.platform] || item.platform }),
          create('span', { text: item.kind === 'image' ? '图文' : '视频' }),
          create('span', { text: formatTime(item.time) })
        ]),
        detail
      ]);
      els.historyList.appendChild(node);
    });
  }

  function clearHistory() {
    state.history = [];
    saveHistory();
    renderHistory();
    showToast('已清空解析历史');
  }

  /* ---------- 初始化 ---------- */
  function init() {
    els = {
      linkInput: document.getElementById('link-input'),
      parseButton: document.getElementById('btn-parse'),
      pasteButton: document.getElementById('action-paste'),
      clearButton: document.getElementById('action-clear'),
      themeToggle: document.getElementById('theme-toggle'),
      versionText: document.getElementById('version-text'),
      platformChip: document.getElementById('platform-chip'),
      statusBanner: document.getElementById('status-banner'),
      errorBanner: document.getElementById('error-banner'),
      loadingPanel: document.getElementById('loading-panel'),
      loadingText: document.getElementById('loading-text'),
      resultPanel: document.getElementById('result-panel'),
      historyList: document.getElementById('history-list'),
      historyEmpty: document.getElementById('history-empty'),
      historyClear: document.getElementById('history-clear'),
      openDirectory: document.getElementById('open-directory'),
      taskDock: document.getElementById('task-dock'),
      taskToggle: document.getElementById('task-toggle'),
      taskPanel: document.getElementById('task-panel'),
      taskList: document.getElementById('task-list'),
      taskBadge: document.getElementById('task-badge'),
      taskClose: document.getElementById('task-close'),
      toast: document.getElementById('toast')
    };

    if (els.parseButton) els.parseButton.addEventListener('click', parseInput);
    if (els.pasteButton) els.pasteButton.addEventListener('click', pasteFromClipboard);
    if (els.clearButton) {
      els.clearButton.addEventListener('click', function () {
        els.linkInput.value = '';
        updatePlatformChip();
        setError('');
        setStatus('');
        state.result = null;
        renderResult();
        els.linkInput.focus();
      });
    }
    if (els.linkInput) {
      els.linkInput.addEventListener('input', updatePlatformChip);
      els.linkInput.addEventListener('keydown', function (event) {
        if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
          event.preventDefault();
          parseInput();
        }
      });
    }
    if (els.themeToggle) {
      els.themeToggle.addEventListener('click', function () {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark', true);
      });
    }
    if (els.openDirectory) els.openDirectory.addEventListener('click', openDownloadDirectory);
    if (els.historyClear) els.historyClear.addEventListener('click', clearHistory);
    if (els.taskToggle) {
      els.taskToggle.addEventListener('click', function () {
        state.taskPanelOpen = !state.taskPanelOpen;
        renderTasks();
      });
    }
    if (els.taskClose) {
      els.taskClose.addEventListener('click', function () {
        state.taskPanelOpen = false;
        renderTasks();
      });
    }

    window.__nativeDownload = {
      start: function (url) { onNativeStart(url); },
      progress: function (url, bytes, total) { onNativeProgress(url, bytes, total); },
      done: function (url, ok, flag) { onNativeDone(url, ok, flag); },
      cancelled: function (url) { onNativeCancelled(url); }
    };
    window.__nativeNote = function () {};
    if (typeof window.__nativeResolved !== 'function') {
      window.__nativeResolved = function () {};
    }

    applyTheme(loadTheme(), false);
    loadVersion();
    loadHistory();
    renderHistory();
    updatePlatformChip();
    renderTasks();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
