import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const CORE_PATH = new URL('../src/shell/assets/js/core.js', import.meta.url);
const source = readFileSync(CORE_PATH, 'utf8');

function loadCore() {
  const sandbox = { URL, console };
  sandbox.window = sandbox;
  const factory = new Function('window', 'URL', 'console', source + '\nreturn window.ShellCore;');
  return factory(sandbox, URL, console);
}

const core = loadCore();

test('core.js 语法可解析且暴露纯逻辑 API', () => {
  assert.doesNotThrow(() => new vm.Script(source, { filename: 'core.js' }));
  for (const name of [
    'isMaskValue', 'extractUrl', 'hostMatches', 'detectPlatform', 'normalizeInstagramUrl',
    'isImageNote', 'extractLivePhoto', 'normalizeImages', 'isHls', 'pickVideoSources',
    'pickAudioSources', 'normalizePages', 'buildFilename', 'formatDuration', 'buildParseUrl',
  ]) {
    assert.equal(typeof core[name], 'function', `缺少函数 ${name}`);
  }
  assert.equal(core.API_BASE, 'https://downloader-api.bhwa233.com/api/parse?url=');
});

test('hentai 判定忽略首尾空白与大小写', () => {
  for (const value of ['hentai', 'Hentai', 'HENTAI', '  hentai  ', '\n\tHeNtAi\r\n']) {
    assert.equal(core.isMaskValue(value), true, JSON.stringify(value));
  }
  for (const value of ['', '   ', 'hentai2', 'hen tai', 'https://example.com/hentai', null, undefined, 123]) {
    assert.equal(core.isMaskValue(value), false, JSON.stringify(value));
  }
});

test('extractUrl 支持完整链接、分享文案与裸域名', () => {
  assert.equal(core.extractUrl('https://v.douyin.com/abc123'), 'https://v.douyin.com/abc123');
  assert.equal(
    core.extractUrl('  https://www.bilibili.com/video/BV1xx/?p=2  '),
    'https://www.bilibili.com/video/BV1xx/?p=2',
  );
  assert.equal(
    core.extractUrl('复制打开抖音 https://v.douyin.com/iRNBho6/ 看看'),
    'https://v.douyin.com/iRNBho6/',
  );
  assert.equal(core.extractUrl('https://example.com/a?x=1，'), 'https://example.com/a?x=1');
  assert.equal(core.extractUrl('v.douyin.com/abc123'), 'https://v.douyin.com/abc123');
  assert.equal(core.extractUrl('复制v.douyin.com/abc123。'), 'https://v.douyin.com/abc123');
  assert.equal(core.extractUrl('www.bilibili.com/video/BV1xx'), 'https://www.bilibili.com/video/BV1xx');
  assert.equal(core.extractUrl('b23.tv/abc'), 'https://b23.tv/abc');
  assert.equal(core.extractUrl('这里没有链接'), '');
  assert.equal(core.extractUrl(''), '');
  assert.equal(core.extractUrl(null), '');
});

test('hostMatches 精确匹配子域名且区分相似后缀', () => {
  assert.equal(core.hostMatches('v.douyin.com', 'douyin.com'), true);
  assert.equal(core.hostMatches('douyin.com', 'douyin.com'), true);
  assert.equal(core.hostMatches('DOUYIN.COM.', 'douyin.com'), true);
  assert.equal(core.hostMatches('notdouyin.com', 'douyin.com'), false);
  assert.equal(core.hostMatches('douyin.com.evil.test', 'douyin.com'), false);
  assert.equal(core.hostMatches('', 'douyin.com'), false);
  assert.equal(core.hostMatches('x.com', ''), false);
  assert.equal(core.hostOf('https://v.douyin.com/x'), 'v.douyin.com');
  assert.equal(core.hostOf('www.bilibili.com/video/BV1'), 'www.bilibili.com');
  assert.equal(core.hostOf(''), '');
});

test('平台识别覆盖六个站点、裸域名与 other', () => {
  const cases = [
    ['https://v.douyin.com/abc', 'douyin'],
    ['https://www.iesdouyin.com/share/video/123/', 'douyin'],
    ['https://www.xiaohongshu.com/explore/123', 'xiaohongshu'],
    ['http://xhslink.cn/abc', 'xiaohongshu'],
    ['https://xhslink.com/abc', 'xiaohongshu'],
    ['https://www.bilibili.com/video/BV1xx', 'bilibili'],
    ['b23.tv/abc', 'bilibili'],
    ['https://youtu.be/abc', 'youtube'],
    ['https://www.youtube.com/watch?v=abc', 'youtube'],
    ['https://x.com/user/status/1', 'x'],
    ['https://twitter.com/user/status/1', 'x'],
    ['https://www.instagram.com/reel/ABC/', 'instagram'],
    ['instagram.com/share/reel/ABC', 'instagram'],
    ['https://example.com/video/1', 'other'],
    ['复制 https://v.douyin.com/abc 打开', 'douyin'],
  ];
  for (const [input, expected] of cases) {
    assert.equal(core.detectPlatform(input), expected, input);
  }
  assert.equal(core.platformLabel('douyin'), '抖音');
  assert.equal(core.platformLabel('xiaohongshu'), '小红书');
  assert.equal(core.platformLabel('other'), '其他');
});

test('Instagram /share 链接归一', () => {
  assert.equal(
    core.normalizeInstagramUrl('https://www.instagram.com/share/reel/ABC123/?igsh=xyz'),
    'https://www.instagram.com/reel/ABC123',
  );
  assert.equal(
    core.normalizeInstagramUrl('https://www.instagram.com/share/p/PID88/'),
    'https://www.instagram.com/p/PID88',
  );
  assert.equal(
    core.normalizeInstagramUrl('https://www.instagram.com/share/reels/R1'),
    'https://www.instagram.com/reel/R1',
  );
  assert.equal(
    core.normalizeInstagramUrl('https://www.instagram.com/share/tv/T9'),
    'https://www.instagram.com/tv/T9',
  );
  assert.equal(
    core.normalizeInstagramUrl('https://www.instagram.com/p/EXISTING/'),
    'https://www.instagram.com/p/EXISTING/',
  );
  assert.equal(
    core.normalizeInstagramUrl('https://example.com/share/reel/ABC'),
    'https://example.com/share/reel/ABC',
  );
});

test('抖音分享链接归一与短链识别', () => {
  assert.equal(
    core.normalizeDouyinUrl('https://www.iesdouyin.com/share/note/71234567890/?region=CN&foo=1'),
    'https://www.iesdouyin.com/share/note/71234567890/',
  );
  assert.equal(
    core.normalizeDouyinUrl('https://www.iesdouyin.com/share/video/123456/'),
    'https://www.iesdouyin.com/share/video/123456/',
  );
  assert.equal(
    core.normalizeDouyinUrl('https://www.douyin.com/video/123456'),
    'https://www.douyin.com/video/123456',
  );
  assert.equal(core.isDouyinShortLink('https://v.douyin.com/abc/'), true);
  assert.equal(core.isDouyinShortLink('https://www.douyin.com/video/1'), false);
  assert.equal(
    core.normalizeResolvedUrl('https://www.instagram.com/share/reel/A/', 'instagram'),
    'https://www.instagram.com/reel/A',
  );
  assert.equal(
    core.normalizeResolvedUrl('https://www.iesdouyin.com/share/note/99/', 'douyin'),
    'https://www.iesdouyin.com/share/note/99/',
  );
  assert.equal(core.normalizeResolvedUrl('https://example.com/a', 'other'), 'https://example.com/a');
});

test('图文判定与图片列表归一（含实况字段）', () => {
  assert.equal(core.isImageNote({ kind: 'image' }), true);
  assert.equal(core.isImageNote({ noteType: 'image' }), true);
  assert.equal(core.isImageNote({ type: 'video', noteType: 'image' }), true);
  assert.equal(core.isImageNote({ kind: 'video' }), false);
  assert.equal(core.isImageNote(null), false);

  const images = core.normalizeImages({
    images: [
      'https://img/a.jpg',
      { url: 'https://img/b.jpg', downloadUrl: 'https://img/b-dl.jpg', index: 7 },
      { downloadUrl: 'https://img/c.jpg' },
      { foo: 'bar' },
      {
        url: 'https://img/d.jpg',
        livePhoto: { stillUrl: 'https://img/d.jpg', videoUrl: 'https://vid/d.mp4', backupVideoUrl: 'https://backup/d.mp4' },
      },
      { url: 'https://img/e.jpg', livePhoto: true, videoUrl: 'https://vid/e.mp4' },
    ],
  });
  assert.equal(images.length, 5);
  assert.deepEqual(images[0], { url: 'https://img/a.jpg', downloadUrl: 'https://img/a.jpg', index: 1, live: null });
  assert.equal(images[1].index, 7);
  assert.equal(images[1].downloadUrl, 'https://img/b-dl.jpg');
  assert.equal(images[2].url, 'https://img/c.jpg');
  assert.equal(images[3].live.videoUrl, 'https://vid/d.mp4');
  assert.equal(images[3].live.backupVideoUrl, 'https://backup/d.mp4');
  assert.equal(images[4].live.stillUrl, 'https://img/e.jpg');
  assert.equal(images[4].live.videoUrl, 'https://vid/e.mp4');
});

test('实况字段判定兼容对象、布尔与缺省', () => {
  assert.equal(core.extractLivePhoto(null), null);
  assert.equal(core.extractLivePhoto({ livePhoto: true }), null);
  assert.equal(core.extractLivePhoto({ livePhoto: '' }), null);
  assert.deepEqual(
    core.extractLivePhoto({ url: 'https://s.jpg', livePhoto: true, videoUrl: 'https://v.mp4' }),
    { stillUrl: 'https://s.jpg', videoUrl: 'https://v.mp4', backupVideoUrl: '' },
  );
  assert.deepEqual(
    core.extractLivePhoto({ live_photo: { photo: 'x', video_url: 'https://v2.mp4', backup_video_url: 'https://b2.mp4' }, url: 'https://s2.jpg' }),
    { stillUrl: 'https://s2.jpg', videoUrl: 'https://v2.mp4', backupVideoUrl: 'https://b2.mp4' },
  );
  assert.deepEqual(
    core.extractLivePhoto({ url: 'https://s3.jpg', liveVideoUrl: 'https://v3.mp4' }),
    { stillUrl: 'https://s3.jpg', videoUrl: 'https://v3.mp4', backupVideoUrl: '' },
  );
});

test('HLS 判定覆盖 .m3u8、hls_playlist 与 mediaActions', () => {
  assert.equal(core.isHls({ url: 'https://cdn/a.m3u8?token=1' }), true);
  assert.equal(core.isHls({ downloadVideoUrl: 'https://cdn/playlist.m3u8' }), true);
  assert.equal(core.isHls({ originDownloadVideoUrl: 'https://cdn/master?type=hls_playlist' }), true);
  assert.equal(core.isHls({ mediaActions: { video: 'browser-hls-download' } }), true);
  assert.equal(core.isHls({ downloadVideoUrl: 'https://cdn/video.mp4' }), false);
  assert.equal(core.isHls(null), false);
});

test('媒体地址选择：抖音直链优先，其余代理优先，并去重', () => {
  const both = {
    originDownloadVideoUrl: 'https://direct/v.mp4',
    downloadVideoUrl: 'https://proxy/v.mp4',
  };
  assert.deepEqual(core.pickVideoSources(both, 'douyin'), ['https://direct/v.mp4', 'https://proxy/v.mp4']);
  assert.deepEqual(core.pickVideoSources(both, 'bilibili'), ['https://proxy/v.mp4', 'https://direct/v.mp4']);
  assert.deepEqual(core.pickVideoSources({ originDownloadVideoUrl: ' https://same ' }, 'bilibili'), ['https://same']);
  assert.deepEqual(
    core.pickVideoSources({ originDownloadVideoUrl: 'https://a', downloadVideoUrl: 'https://a' }, 'douyin'),
    ['https://a'],
  );
  assert.deepEqual(core.pickVideoSources({}, 'douyin'), []);
  assert.deepEqual(
    core.pickAudioSources({
      downloadAudioUrl: 'https://proxy/a.m4a',
      originDownloadAudioUrl: 'https://direct/a.m4a',
    }),
    ['https://proxy/a.m4a', 'https://direct/a.m4a'],
  );
  assert.deepEqual(core.pickAudioSources({ originDownloadAudioUrl: 'https://direct/a.m4a' }), ['https://direct/a.m4a']);
  assert.deepEqual(core.pickAudioSources(null), []);
});

test('分 P 数据归一', () => {
  const pages = core.normalizePages({
    platform: 'bilibili',
    pages: [
      { title: '开场', downloadVideoUrl: 'https://cdn/p1.mp4', downloadAudioUrl: 'https://cdn/p1.m4a' },
      'https://cdn/p2.mp4',
      null,
    ],
  });
  assert.equal(pages.length, 2);
  assert.equal(pages[0].index, 1);
  assert.equal(pages[0].title, '开场');
  assert.deepEqual(pages[0].videoSources, ['https://cdn/p1.mp4']);
  assert.deepEqual(pages[0].audioSources, ['https://cdn/p1.m4a']);
  assert.equal(pages[1].title, 'P2');
  assert.deepEqual(pages[1].videoSources, ['https://cdn/p2.mp4']);
  assert.deepEqual(core.normalizePages({ pages: [] }), []);
  assert.deepEqual(core.normalizePages({}), []);
});

test('文件名清理：去除 #、非法字符、控制长度并保留扩展名', () => {
  assert.equal(core.cleanBaseName(' 视频#话题 / 测试:1? '), '视频 话题 测试 1');
  assert.equal(core.cleanBaseName('...', 'fallback'), 'fallback');
  assert.equal(core.cleanBaseName('', 'fallback'), 'fallback');
  const name = core.buildFilename('标题#带话题/非法:字符?', 'mp4', '-2');
  assert.equal(name.includes('#'), false);
  assert.match(name, /-2\.mp4$/);
  assert.ok(name.length <= 80, `文件名过长：${name.length}`);
  assert.equal(core.buildFilename('clip.mp4', 'mp4'), 'clip.mp4');
  assert.equal(core.buildFilename('', 'jpg'), 'download.jpg');
  const longName = core.buildFilename('长'.repeat(200), 'webm', '-12');
  assert.ok(longName.length <= 80);
  assert.ok(longName.endsWith('-12.webm'));
  assert.equal(core.extensionFromUrl('https://cdn/a/b.MP4?x=1', 'bin'), 'mp4');
  assert.equal(core.extensionFromUrl('https://cdn/noext', 'jpg'), 'jpg');
});

test('时长格式化与解析 API 单一常量', () => {
  assert.equal(core.formatDuration(0), '');
  assert.equal(core.formatDuration('bad'), '');
  assert.equal(core.formatDuration(65), '1:05');
  assert.equal(core.formatDuration('3661'), '1:01:01');
  assert.equal(core.formatDuration(59.9), '0:59');
  assert.equal(
    core.buildParseUrl('https://v.douyin.com/a b?x=1'),
    'https://downloader-api.bhwa233.com/api/parse?url=' + encodeURIComponent('https://v.douyin.com/a b?x=1'),
  );
});

test('解析响应解包与错误信息', () => {
  assert.deepEqual(core.unwrapApiResponse({ success: true, data: { title: 't' } }), { ok: true, data: { title: 't' } });
  assert.deepEqual(core.unwrapApiResponse({ success: false, error: '链接失效' }), { ok: false, error: '链接失效' });
  assert.deepEqual(core.unwrapApiResponse({ success: false, message: '服务限制' }), { ok: false, error: '服务限制' });
  assert.deepEqual(core.unwrapApiResponse({ success: true, data: { success: false, msg: '无结果' } }), { ok: false, error: '无结果' });
  assert.equal(core.unwrapApiResponse(null).ok, false);
  assert.deepEqual(core.unwrapApiResponse({ title: 'raw' }), { ok: true, data: { title: 'raw' } });
});

test('解析历史去重、限量与摘要字段', () => {
  const item = core.makeHistoryItem('https://v.douyin.com/x', 'douyin', {
    title: '示例视频',
    cover: 'https://img/c.jpg',
    duration: 15,
  });
  assert.equal(item.title, '示例视频');
  assert.equal(item.kind, 'video');
  assert.equal(item.platform, 'douyin');
  const imageItem = core.makeHistoryItem('https://xhs/1', 'xiaohongshu', {
    title: '图文',
    kind: 'image',
    images: ['https://img/1.jpg', { url: 'https://img/2.jpg' }],
  });
  assert.equal(imageItem.kind, 'image');
  assert.equal(imageItem.images, 2);
  let history = core.addHistory([], item, 2);
  history = core.addHistory(history, imageItem, 2);
  history = core.addHistory(history, item, 2);
  assert.equal(history.length, 2);
  assert.equal(history[0].url, item.url);
  assert.ok(history[0].time >= item.time);
});
