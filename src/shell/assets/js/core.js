/* Video Downloader 外壳页面纯逻辑（无 DOM 依赖，可被浏览器与 Node 自测共用）。 */
(function (root) {
  'use strict';

  var API_BASE = 'https://downloader-api.bhwa233.com/api/parse?url=';
  var HISTORY_KEY = 'vdl_shell_history_v1';
  var THEME_KEY = 'vdl_shell_theme_v1';
  var HISTORY_LIMIT = 30;
  var MASK_VALUE = 'hentai';

  var PLATFORM_DEFS = [
    { id: 'douyin', name: '抖音', hosts: ['douyin.com', 'iesdouyin.com'] },
    { id: 'xiaohongshu', name: '小红书', hosts: ['xiaohongshu.com', 'xhslink.com', 'xhslink.cn'] },
    { id: 'bilibili', name: '哔哩哔哩', hosts: ['bilibili.com', 'b23.tv'] },
    { id: 'youtube', name: 'YouTube', hosts: ['youtube.com', 'youtu.be'] },
    { id: 'x', name: 'X', hosts: ['x.com', 'twitter.com', 't.co'] },
    { id: 'instagram', name: 'Instagram', hosts: ['instagram.com', 'instagr.am'] }
  ];

  function isMaskValue(value) {
    return typeof value === 'string' && value.trim().toLowerCase() === MASK_VALUE;
  }

  function stripTrailingPunctuation(value) {
    return String(value || '').replace(/[)\]}>'".,;:!?，。！？、；：）】》]+$/g, '');
  }

  function extractUrl(text) {
    if (typeof text !== 'string') return '';
    var input = text.trim();
    if (!input) return '';
    var scheme = input.match(/https?:\/\/[^\s<>"'，。！？、；：（）【】]+/i);
    if (scheme) return stripTrailingPunctuation(scheme[0]);
    var bare = input.match(
      /(?:^|[^a-z0-9.-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s<>"'，。！？、；：（）【】]*)?)/i
    );
    if (bare) return 'https://' + stripTrailingPunctuation(bare[1]);
    return '';
  }

  function hostMatches(host, domain) {
    var h = String(host || '').toLowerCase().replace(/\.$/, '');
    var d = String(domain || '').toLowerCase().replace(/^\.+|\.+$/g, '');
    if (!h || !d) return false;
    return h === d || h.slice(-(d.length + 1)) === '.' + d;
  }

  function hostOf(input) {
    var value = String(input || '').trim();
    if (!value) return '';
    try {
      return new URL(value.indexOf('://') >= 0 ? value : 'https://' + value).hostname.toLowerCase();
    } catch (_) {
      return '';
    }
  }

  function detectPlatform(input) {
    var url = extractUrl(input) || String(input || '').trim();
    var host = hostOf(url);
    for (var i = 0; i < PLATFORM_DEFS.length; i += 1) {
      var def = PLATFORM_DEFS[i];
      for (var j = 0; j < def.hosts.length; j += 1) {
        if (hostMatches(host, def.hosts[j])) return def.id;
      }
    }
    return 'other';
  }

  function platformLabel(id) {
    for (var i = 0; i < PLATFORM_DEFS.length; i += 1) {
      if (PLATFORM_DEFS[i].id === id) return PLATFORM_DEFS[i].name;
    }
    return '其他';
  }

  function normalizeInstagramUrl(url) {
    var raw = String(url || '').trim();
    if (!raw) return '';
    var parsed;
    try {
      parsed = new URL(extractUrl(raw) || raw);
    } catch (_) {
      return raw;
    }
    if (!hostMatches(parsed.hostname, 'instagram.com') && !hostMatches(parsed.hostname, 'instagr.am')) return raw;
    var match = parsed.pathname.match(/^\/share\/(p|reel|reels|tv)\/([^/]+)\/?$/);
    if (!match) return raw;
    var kind = match[1] === 'reels' ? 'reel' : match[1];
    parsed.pathname = '/' + kind + '/' + match[2];
    parsed.search = '';
    parsed.hash = '';
    return parsed.toString();
  }

  function normalizeDouyinUrl(url) {
    var raw = String(url || '').trim();
    if (!raw) return '';
    var parsed;
    try {
      parsed = new URL(extractUrl(raw) || raw);
    } catch (_) {
      return raw;
    }
    if (!hostMatches(parsed.hostname, 'douyin.com') && !hostMatches(parsed.hostname, 'iesdouyin.com')) return raw;
    var match = parsed.pathname.match(/^\/share\/(note|video)\/(\d+)\/?$/);
    if (!match) return raw;
    return parsed.origin + '/share/' + match[1] + '/' + match[2] + '/';
  }

  function normalizeResolvedUrl(url, platform) {
    if (platform === 'instagram') return normalizeInstagramUrl(url);
    if (platform === 'douyin') return normalizeDouyinUrl(url);
    return String(url || '').trim();
  }

  function isDouyinShortLink(url) {
    return hostMatches(hostOf(url), 'v.douyin.com');
  }

  function isImageNote(data) {
    return !!data && typeof data === 'object' && (data.kind === 'image' || data.noteType === 'image');
  }

  function extractLivePhoto(item) {
    if (!item || typeof item !== 'object') return null;
    var candidates = [item.livePhoto, item.live_photo, typeof item.live === 'object' ? item.live : null];
    for (var i = 0; i < candidates.length; i += 1) {
      var candidate = candidates[i];
      if (!candidate) continue;
      if (candidate === true) {
        var flagVideo = item.liveVideoUrl || item.videoUrl || item.live_video_url || '';
        if (!flagVideo) continue;
        return {
          stillUrl: item.url || item.stillUrl || '',
          videoUrl: flagVideo,
          backupVideoUrl: item.backupVideoUrl || item.backup_video_url || ''
        };
      }
      if (typeof candidate === 'object') {
        var videoUrl = candidate.videoUrl || candidate.video_url || candidate.url || candidate.video || '';
        if (!videoUrl) continue;
        return {
          stillUrl: candidate.stillUrl || candidate.still_url || item.url || '',
          videoUrl: videoUrl,
          backupVideoUrl: candidate.backupVideoUrl || candidate.backup_video_url || candidate.backup ||
            item.backupVideoUrl || item.backup_video_url || ''
        };
      }
    }
    var directVideo = item.liveVideoUrl || item.live_video_url;
    if (directVideo) {
      return {
        stillUrl: item.url || '',
        videoUrl: directVideo,
        backupVideoUrl: item.backupVideoUrl || item.backup_video_url || ''
      };
    }
    return null;
  }

  function normalizeImages(data) {
    if (!data || !Array.isArray(data.images)) return [];
    var result = [];
    for (var i = 0; i < data.images.length; i += 1) {
      var entry = data.images[i];
      var source = null;
      var url = '';
      var downloadUrl = '';
      if (typeof entry === 'string') {
        source = { url: entry };
        url = entry;
      } else if (entry && typeof entry === 'object') {
        source = entry;
        url = entry.url || entry.orig || entry.src || '';
        downloadUrl = entry.downloadUrl || entry.download_url || '';
        if (!url) url = downloadUrl;
        if (!downloadUrl) downloadUrl = url;
      }
      if (!url && !downloadUrl) continue;
      var live = extractLivePhoto(source);
      result.push({
        url: url || downloadUrl,
        downloadUrl: downloadUrl || url,
        index: source && Number.isInteger(source.index) ? source.index : i + 1,
        live: live
          ? {
              stillUrl: live.stillUrl || url || downloadUrl,
              videoUrl: live.videoUrl,
              backupVideoUrl: live.backupVideoUrl || ''
            }
          : null
      });
    }
    return result;
  }

  function isHls(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.mediaActions && data.mediaActions.video === 'browser-hls-download') return true;
    var urls = [data.url, data.downloadVideoUrl, data.originDownloadVideoUrl, data.playUrl].filter(function (value) {
      return typeof value === 'string';
    });
    for (var i = 0; i < urls.length; i += 1) {
      if (/hls_playlist/i.test(urls[i]) || /\.m3u8(?:$|[?#])/i.test(urls[i])) return true;
    }
    return false;
  }

  function uniqueUrls(list) {
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length; i += 1) {
      var text = typeof list[i] === 'string' ? list[i].trim() : '';
      if (!text || seen[text]) continue;
      seen[text] = true;
      out.push(text);
    }
    return out;
  }

  function pickVideoSources(data, platform) {
    if (!data || typeof data !== 'object') return [];
    var direct = typeof data.originDownloadVideoUrl === 'string' ? data.originDownloadVideoUrl.trim() : '';
    var proxy = typeof data.downloadVideoUrl === 'string' ? data.downloadVideoUrl.trim() : '';
    return uniqueUrls(platform === 'douyin' ? [direct, proxy] : [proxy, direct]);
  }

  function pickAudioSources(data) {
    if (!data || typeof data !== 'object') return [];
    var proxy = typeof data.downloadAudioUrl === 'string' ? data.downloadAudioUrl.trim() : '';
    var direct = typeof data.originDownloadAudioUrl === 'string' ? data.originDownloadAudioUrl.trim() : '';
    return uniqueUrls([proxy, direct]);
  }

  function normalizePages(data) {
    if (!data || !Array.isArray(data.pages) || data.pages.length === 0) return [];
    var out = [];
    for (var i = 0; i < data.pages.length; i += 1) {
      var entry = data.pages[i];
      if (typeof entry === 'string') {
        out.push({
          index: i + 1,
          title: 'P' + (i + 1),
          raw: { downloadVideoUrl: entry },
          videoSources: [entry],
          audioSources: []
        });
        continue;
      }
      if (!entry || typeof entry !== 'object') continue;
      out.push({
        index: i + 1,
        title: String(entry.title || entry.name || entry.part || 'P' + (i + 1)),
        raw: entry,
        videoSources: pickVideoSources(entry, entry.platform || data.platform),
        audioSources: pickAudioSources(entry)
      });
    }
    return out;
  }

  function cleanBaseName(raw, fallback) {
    var base = typeof raw === 'string' ? raw : '';
    base = base
      .replace(/#/g, ' ')
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^\.+|\.+$/g, '')
      .trim();
    return base || (fallback || 'download');
  }

  function normalizeExtension(ext, fallback) {
    var value = String(ext || '').replace(/^\.+/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
    return value || fallback || '';
  }

  function buildFilename(title, ext, suffix) {
    var extension = normalizeExtension(ext, 'bin');
    var tail = suffix ? String(suffix) : '';
    var base = cleanBaseName(title, 'download');
    if (extension && base.toLowerCase().slice(-(extension.length + 1)) === '.' + extension) {
      base = base.slice(0, -(extension.length + 1)).trim();
    }
    var budget = Math.max(1, 80 - extension.length - 1 - tail.length);
    if (base.length > budget) base = base.slice(0, budget).trim();
    base = base.replace(/[. ]+$/g, '') || 'download';
    return extension ? base + tail + '.' + extension : base + tail;
  }

  function extensionFromUrl(url, fallback) {
    try {
      var path = new URL(String(url)).pathname;
      var match = path.match(/\.([a-z0-9]{2,5})$/i);
      return match ? match[1].toLowerCase() : (fallback || '');
    } catch (_) {
      return fallback || '';
    }
  }

  function formatDuration(value) {
    var seconds = Number(value);
    if (!Number.isFinite(seconds) || seconds <= 0) return '';
    var total = Math.floor(seconds);
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var pad = function (n) { return ('0' + n).slice(-2); };
    return hours > 0 ? hours + ':' + pad(minutes) + ':' + pad(secs) : minutes + ':' + pad(secs);
  }

  function buildParseUrl(url) {
    return API_BASE + encodeURIComponent(String(url || '').trim());
  }

  function unwrapApiResponse(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      return { ok: false, error: '解析服务返回了无法识别的数据' };
    }
    function messageOf(value, fallback) {
      if (typeof value.error === 'string' && value.error) return value.error;
      if (typeof value.message === 'string' && value.message) return value.message;
      if (typeof value.msg === 'string' && value.msg) return value.msg;
      return fallback;
    }
    if (payload.success === false) {
      return { ok: false, error: messageOf(payload, '解析失败') };
    }
    var data = payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data) ? payload.data : payload;
    if (data.success === false) {
      return { ok: false, error: messageOf(data, '解析失败') };
    }
    return { ok: true, data: data };
  }

  function makeHistoryItem(sourceUrl, platform, data) {
    var title = data && (data.title || data.desc) ? String(data.title || data.desc).trim() : sourceUrl;
    var images = isImageNote(data) ? normalizeImages(data).length : 0;
    return {
      url: sourceUrl,
      platform: platform || 'other',
      title: title.slice(0, 120),
      kind: isImageNote(data) ? 'image' : 'video',
      cover: data && typeof data.cover === 'string' ? data.cover : '',
      duration: data && data.duration != null ? data.duration : null,
      images: images,
      time: Date.now()
    };
  }

  function addHistory(list, item, limit) {
    var max = Number.isInteger(limit) && limit > 0 ? limit : HISTORY_LIMIT;
    var current = Array.isArray(list) ? list.slice() : [];
    var filtered = current.filter(function (row) {
      return row && row.url !== item.url;
    });
    filtered.unshift(item);
    return filtered.slice(0, max);
  }

  root.ShellCore = {
    API_BASE: API_BASE,
    HISTORY_KEY: HISTORY_KEY,
    THEME_KEY: THEME_KEY,
    HISTORY_LIMIT: HISTORY_LIMIT,
    isMaskValue: isMaskValue,
    extractUrl: extractUrl,
    hostMatches: hostMatches,
    hostOf: hostOf,
    detectPlatform: detectPlatform,
    platformLabel: platformLabel,
    normalizeInstagramUrl: normalizeInstagramUrl,
    normalizeDouyinUrl: normalizeDouyinUrl,
    normalizeResolvedUrl: normalizeResolvedUrl,
    isDouyinShortLink: isDouyinShortLink,
    isImageNote: isImageNote,
    extractLivePhoto: extractLivePhoto,
    normalizeImages: normalizeImages,
    isHls: isHls,
    pickVideoSources: pickVideoSources,
    pickAudioSources: pickAudioSources,
    normalizePages: normalizePages,
    cleanBaseName: cleanBaseName,
    buildFilename: buildFilename,
    extensionFromUrl: extensionFromUrl,
    formatDuration: formatDuration,
    buildParseUrl: buildParseUrl,
    unwrapApiResponse: unwrapApiResponse,
    makeHistoryItem: makeHistoryItem,
    addHistory: addHistory
  };
})(typeof window !== 'undefined' ? window : globalThis);
