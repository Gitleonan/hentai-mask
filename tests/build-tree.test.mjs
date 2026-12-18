import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BUILD = join(ROOT, '.build/hentai-park');
const APP_MAIN = join(BUILD, 'clients/android/app/src/main');
const HP_UPSTREAM = join(ROOT, 'src/upstream/hentai-park');
const VD_UPSTREAM = join(ROOT, 'src/upstream/video-downloader');
const SHELL_DIR = join(ROOT, 'src/shell');

const read = (...parts) => readFileSync(join(BUILD, ...parts), 'utf8');
const readBytes = (...parts) => readFileSync(join(BUILD, ...parts));
const readUpstream = (...parts) => readFileSync(join(HP_UPSTREAM, ...parts), 'utf8');
const readVd = (...parts) => readFileSync(join(VD_UPSTREAM, ...parts));

function assertSameFile(buildParts, otherParts, label, base = VD_UPSTREAM) {
  const actual = readFileSync(join(BUILD, ...buildParts));
  const expected = readFileSync(join(base, ...otherParts));
  assert.equal(actual.equals(expected), true, `${label} 应与上游一致`);
}

function activityBlock(manifest, name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = manifest.match(
    new RegExp(`<activity\\b[^>]*android:name="${escaped}"[^>]*(?:/>|>[\\s\\S]*?</activity>)`),
  );
  assert.ok(match, `未找到 activity ${name}`);
  return match[0];
}

function kotlinBlock(source, header) {
  const start = source.indexOf(header);
  assert.notEqual(start, -1, `未找到 ${header}`);
  let depth = 0;
  for (let i = start + header.length - 1; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, i + 1);
    }
  }
  assert.fail(`未闭合的块：${header}`);
}

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else if (entry.isFile()) out.push(relative(base, full));
  }
  return out.sort();
}

test('集成构建树已通过 prepare-build.sh 生成', () => {
  assert.equal(existsSync(BUILD), true, '请先运行 bash src/scripts/prepare-build.sh');
  assert.equal(existsSync(join(APP_MAIN, 'AndroidManifest.xml')), true);
});

test('唯一 LAUNCHER 是壳 Activity，且冷启动复位语义完整', () => {
  const manifest = read('clients/android/app/src/main/AndroidManifest.xml');
  const launcherCount = (manifest.match(/android\.intent\.category\.LAUNCHER/g) ?? []).length;
  assert.equal(launcherCount, 1, 'APK 只能有一个 LAUNCHER 入口');

  const shell = activityBlock(manifest, 'com.galaxy.downloader.MainActivity');
  assert.match(shell, /android:exported="true"/);
  assert.match(shell, /android:clearTaskOnLaunch="true"/);
  assert.match(shell, /android:theme="@style\/Theme\.Galaxy"/);
  assert.match(shell, /android:windowSoftInputMode="adjustResize"/);
  for (const flag of ['orientation', 'screenSize', 'keyboardHidden', 'screenLayout', 'smallestScreenSize', 'uiMode']) {
    assert.match(shell, new RegExp(`android:configChanges="[^"]*${flag}`), `壳 configChanges 缺少 ${flag}`);
  }
  assert.match(shell, /android\.intent\.action\.MAIN/);
  assert.match(shell, /android\.intent\.category\.LAUNCHER/);

  const hp = activityBlock(manifest, '.MainActivity');
  assert.match(hp, /android:exported="false"/);
  assert.doesNotMatch(hp, /LAUNCHER|action\.MAIN/, 'Hentai-Park MainActivity 不得再作为启动入口');
});

test('应用名与图标来自 src/shell 自有资源，保留 Hentai-Park 内部图标', () => {
  const manifest = read('clients/android/app/src/main/AndroidManifest.xml');
  const application = manifest.match(/<application\b[^>]*>/)?.[0] ?? '';
  assert.match(application, /android:label="@string\/app_name"/);
  assert.match(application, /android:icon="@mipmap\/ic_launcher"/);
  assert.match(application, /android:roundIcon="@mipmap\/ic_launcher_round"/);
  assert.match(application, /android:name="\.ParkApplication"/);

  const strings = read('clients/android/app/src/main/res/values/strings.xml');
  assert.match(strings, /<string name="app_name">Video Downloader<\/string>/);
  // 沿用 video-downloader 的非图标壳资源。
  assertSameFile(['clients/android/app/src/main/res/values/strings.xml'], ['app/src/main/res/values/strings.xml'], 'strings.xml');
  assertSameFile(['clients/android/app/src/main/res/values/themes.xml'], ['app/src/main/res/values/themes.xml'], 'themes.xml');
  assertSameFile(['clients/android/app/src/main/res/values-night/colors.xml'], ['app/src/main/res/values-night/colors.xml'], 'values-night/colors.xml');
  assertSameFile(['clients/android/app/src/main/res/xml/file_paths.xml'], ['app/src/main/res/xml/file_paths.xml'], 'file_paths.xml');

  const shellIcons = [
    'mipmap-anydpi-v26/ic_launcher.xml',
    'mipmap-anydpi-v26/ic_launcher_round.xml',
    'drawable/shell_icon_foreground.xml',
    'values/colors.xml',
  ];
  for (const rel of shellIcons) {
    assertSameFile(
      [`clients/android/app/src/main/res/${rel}`],
      [`res/${rel}`],
      `自有资源 ${rel}`,
      SHELL_DIR,
    );
  }
  const adaptive = read('clients/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher.xml');
  assert.match(adaptive, /@drawable\/shell_icon_foreground/);
  assert.match(adaptive, /@color\/shell_icon_background/);
  assert.match(read('clients/android/app/src/main/res/mipmap-anydpi-v26/ic_launcher_round.xml'), /@drawable\/shell_icon_foreground/);
  assert.match(read('clients/android/app/src/main/res/values/colors.xml'), /name="ic_launcher_background">#0F766E</);

  const vdIconHashes = new Set();
  const collect = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) collect(full);
      else if (entry.isFile()) vdIconHashes.add(readFileSync(full).toString('base64'));
    }
  };
  collect(join(VD_UPSTREAM, 'app/src/main/res'));
  for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
    for (const fileName of ['ic_launcher.png', 'ic_launcher_round.png', 'ic_launcher_foreground.png']) {
      const rel = `clients/android/app/src/main/res/mipmap-${density}/${fileName}`;
      assertSameFile([rel], [`res/mipmap-${density}/${fileName}`], `自有图标 ${density}/${fileName}`, SHELL_DIR);
      assert.equal(
        vdIconHashes.has(readBytes(...rel.split('/')).toString('base64')),
        false,
        `图标不得与 video-downloader 素材相同：${density}/${fileName}`,
      );
    }
  }
  assertSameFile(
    ['clients/android/app/src/main/res/drawable/ic_launcher_fg.xml'],
    ['clients/android/app/src/main/res/drawable/ic_launcher_fg.xml'],
    'Hentai-Park 通知图标',
    HP_UPSTREAM,
  );
});

test('构建树 H5 完全来自 src/shell 自有页面，不含 video-downloader 素材', () => {
  const shellAssetDir = join(SHELL_DIR, 'assets');
  const buildAssetDir = join(APP_MAIN, 'assets');
  const shellFiles = listFiles(shellAssetDir);
  const buildFiles = listFiles(buildAssetDir);
  assert.deepEqual(buildFiles, shellFiles, '构建树 assets 必须与 src/shell/assets 完全一致');
  for (const rel of shellFiles) {
    assert.equal(
      readFileSync(join(buildAssetDir, rel)).equals(readFileSync(join(shellAssetDir, rel))),
      true,
      `构建树 H5 文件与 src/shell 不一致：${rel}`,
    );
  }
  for (const rel of ['index.html', 'css/style.css', 'js/app.js', 'js/core.js', 'js/mask.js', 'js/transition.js']) {
    assert.equal(buildFiles.includes(rel), true, `缺少自有 H5 文件 ${rel}`);
  }
  assert.equal(existsSync(join(APP_MAIN, 'tools')), false, 'src/shell/tools 不应进入集成构建树');

  const vdAssets = join(VD_UPSTREAM, 'app/src/main/assets');
  const vdFiles = listFiles(vdAssets);
  const vdHashes = new Set(vdFiles.map((rel) => readFileSync(join(vdAssets, rel)).toString('base64')));
  for (const rel of buildFiles) {
    assert.equal(
      vdHashes.has(readFileSync(join(buildAssetDir, rel)).toString('base64')),
      false,
      `构建树 H5 与 video-downloader 素材字节相同：${rel}`,
    );
  }
  for (const rel of ['js/download.js', 'js/shared.js', 'img/logo.png', 'img/bilibili.svg']) {
    assert.equal(existsSync(join(buildAssetDir, rel)), false, `不得复制 video-downloader 资源：${rel}`);
  }
  const html = read('clients/android/app/src/main/assets/index.html');
  assert.match(html, /id="link-input"/);
  assert.match(html, /id="btn-parse"/);
  const appJs = read('clients/android/app/src/main/assets/js/app.js');
  assert.match(appJs, /AppBridge/);
  assert.match(appJs, /__nativeDownload/);
  assert.match(appJs, /MaskTransition/);
  const transitionJs = read('clients/android/app/src/main/assets/js/transition.js');
  assert.match(transitionJs, /MaskTransition/);
  assert.match(transitionJs, /__maskReturn/);
  assert.equal(appJs.includes('galaxy_parse_count_v1'), false);
});

test('壳 MainActivity 保留原始硬性约束并接入 openHentai 原生桥', () => {
  const java = read('clients/android/app/src/main/java/com/galaxy/downloader/MainActivity.java');
  assert.match(java, /^package com\.galaxy\.downloader;/m);
  assert.match(java, /^import com\.hentaipark\.hentai_park\.R;$/m);

  const openHentai = java.match(/@JavascriptInterface\s+public void openHentai\(\)\s*\{[\s\S]*?\n\s*\}/);
  assert.ok(openHentai, '缺少 openHentai 原生桥');
  assert.match(openHentai[0], /"appassets\.androidplatform\.net"\.equals\(currentPageHost\)/);
  assert.match(openHentai[0], /setClassName\(MainActivity\.this, "com\.hentaipark\.hentai_park\.MainActivity"\)/);
  assert.match(openHentai[0], /startActivity\(intent\)/);

  assert.match(java, /onPageFinished\(WebView view, String url\)[\s\S]*injectMaskHook\(view\)/);
  assert.match(java, /awaitingHentaiReturn/);
  assert.match(java, /window\.__maskReturn/);
  assert.match(java, /getAssets\(\)\.open\("js\/mask\.js"\)/);
  assert.match(java, /evaluateJavascript\(/);

  for (const method of [
    'readClipboard', 'writeClipboard', 'appVersion', 'download', 'openDownloadDir',
    'syncSystemBars', 'fetchNoteHtml', 'saveLivePhoto', 'resolveRedirect', 'cancelDownload',
  ]) {
    assert.match(java, new RegExp(`public \\w+ ${method}\\(`), `壳桥方法缺失：${method}`);
  }
  for (const marker of [
    'WebViewAssetLoader', 'appassets.androidplatform.net', 'looksLikeMedia',
    'Environment.DIRECTORY_MOVIES', 'Environment.DIRECTORY_MUSIC', 'Environment.DIRECTORY_PICTURES',
    'com.galaxy.downloader.files', 'FileProvider',
  ]) {
    assert.equal(java.includes(marker), true, `壳硬性约束缺失：${marker}`);
  }
});

test('Android 资源：明文下载、FileProvider 路径与主题颜色', () => {
  const network = read('clients/android/app/src/main/res/xml/network_security_config.xml');
  assert.match(network, /<base-config cleartextTrafficPermitted="true"\/>/);

  const manifest = read('clients/android/app/src/main/AndroidManifest.xml');
  assert.match(manifest, /android:name="\.ExportFileProvider" android:authorities="\$\{applicationId\}\.exports"/);
  assert.match(manifest, /android:name="androidx\.core\.content\.FileProvider" android:authorities="\$\{applicationId\}\.updates;\$\{applicationId\}\.files"/);
  assert.doesNotMatch(manifest, /\$\{applicationId\}\.updates,\$\{applicationId\}\.files/);

  const paths = read('clients/android/app/src/main/res/xml/update_paths.xml');
  assert.match(paths, /<cache-path name="updates" path="app_updates\/"\s*\/>/);
  assert.match(paths, /<external-path name="external_files" path="\."\s*\/>/);

  assert.match(read('clients/android/app/src/main/res/values/themes.xml'), /name="Theme\.Galaxy" parent="Theme\.AppCompat\.DayNight\.NoActionBar"/);
  assert.match(read('clients/android/app/src/main/res/values/colors.xml'), /name="ic_launcher_background"/);
});

test('Gradle 配置：applicationId、版本属性、universal APK、签名与 appcompat', () => {
  const gradle = read('clients/android/app/build.gradle.kts');
  assert.match(gradle, /namespace = "com\.hentaipark\.hentai_park"/);
  assert.match(gradle, /applicationId = "com\.galaxy\.downloader"/);
  assert.match(gradle, /providers\.gradleProperty\("maskVersionName"\)\.orElse\("0\.1\.0"\)/);
  assert.match(gradle, /providers\.gradleProperty\("maskVersionCode"\)\.orElse\("100"\)/);
  assert.match(gradle, /versionCode = maskVersionCode/);
  assert.match(gradle, /versionName = maskVersionName/);
  assert.doesNotMatch(gradle, /pubspec\.yaml/);
  assert.doesNotMatch(gradle, /splits\.abi/);
  assert.doesNotMatch(gradle, /onVariants\(/);
  assert.doesNotMatch(gradle, /releaseCodes/);
  const defaultAbis = gradle.match(/providers\.gradleProperty\("parkAbis"\)\.orElse\("([^"]+)"\)/)?.[1];
  assert.deepEqual(defaultAbis?.split(','), ['armeabi-v7a', 'arm64-v8a', 'x86_64']);
  // 无条件限制打包 ABI，避免 JNA 等依赖自带的 x86/armeabi/mips 库混入缺少 libpark_ffi.so 的 APK。
  const defaultConfig = kotlinBlock(gradle, 'defaultConfig {');
  assert.match(defaultConfig, /ndk \{ abiFilters \+= abis \}/);
  assert.doesNotMatch(defaultConfig, /if \(abis\.size == 1\)/);
  assert.doesNotMatch(gradle, /if \(abis\.size == 1\) ndk/);
  assert.match(gradle, /implementation\("androidx\.appcompat:appcompat:1\.7\.0"\)/);
  assert.match(gradle, /implementation\("androidx\.webkit:webkit:1\.14\.0"\)/);
  assert.match(gradle, /repo\.resolve\("android\/key\.properties"\)/);
  assert.match(gradle, /signingConfigs\.create\("official"\)/);
  assert.match(gradle, /configuredStore\.isAbsolute/);
  assert.match(gradle, /jniLibs\.directories\.add\(/);
});

test('自动更新指向 hentai-mask，接受并校验 Video.Downloader.apk', () => {
  const ffi = read('native/park-ffi/src/source_service/updates.rs');
  assert.match(ffi, /const LATEST: &str = "https:\/\/api\.github\.com\/repos\/Gitleonan\/hentai-mask\/releases\/latest";/);
  assert.doesNotMatch(ffi, /twobirdsfly/);
  for (const marker of ['"github.com".into()', '"release-assets.githubusercontent.com".into()', '"objects.githubusercontent.com".into()']) {
    assert.equal(ffi.includes(marker), true, `更新下载域名缺失：${marker}`);
  }

  const domain = read('native/park-domain/src/updates.rs');
  assert.match(domain, /const GITHUB: &str = "https:\/\/github\.com\/Gitleonan\/hentai-mask\/releases";/);
  assert.match(domain, /const APK_NAME: &str = "Video\.Downloader\.apk";/);
  assert.doesNotMatch(domain, /twobirdsfly/);
  assert.doesNotMatch(domain, /HentaiPark-\{version\}/);
  assert.match(domain, /if name != APK_NAME\s*\{\s*return None;/);
  assert.match(domain, /format!\("\{GITHUB\}\/download\/\{tag\}\/\{APK_NAME\}"\)/);
  assert.match(domain, /row\["browser_download_url"\] != url/);
  assert.match(domain, /strip_prefix\("sha256:"\)/);
  assert.match(domain, /sha256\.len\(\) != 64/);
  assert.match(domain, /\(1\.\.=2_147_483_648\)\.contains\(v\)/);
  assert.match(domain, /pub fn apk\(&self, _abis: &\[String\]\) -> Option<&Apk>\s*\{\s*self\.assets\.iter\(\)\.find\(\|a\| a\.name == APK_NAME\)/);
  // semver 与递增版本校验仍在原有解析与安装模块中。
  assert.match(domain, /Version::parse\(current\)/);
  assert.match(domain, /version == current/);
});

test('Hentai-Park 内部品牌与更新/安装校验逻辑保持原样', () => {  for (const rel of [
    'clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/MainActivity.kt',
    'clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/ClientUpdates.kt',
    'clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/AppInstaller.kt',
    'clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/ExportFileProvider.kt',
    'clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/VoicePlaybackService.kt',
  ]) {
    assert.equal(read(rel) === readUpstream(rel), true, `不应修改上游文件：${rel}`);
  }
  assert.match(readUpstream('clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/MainActivity.kt'), /HentaiPark/);
  const installer = readUpstream('clients/android/app/src/main/kotlin/com/hentaipark/hentai_park/AppInstaller.kt');
  for (const marker of ['archive.packageName == activity.packageName', 'archive.versionName == version', 'newCode > oldCode', 'apkContentsSigners']) {
    assert.equal(installer.includes(marker), true, `安装校验缺失：${marker}`);
  }
  assert.equal(existsSync(join(BUILD, 'LICENSE')), true);
  assert.equal(statSync(join(BUILD, 'docs/licenses')).isDirectory(), true);
});

test('插件兼容性对比内嵌 Hentai-Park 真实版本，避免被外壳发布版本号误拒', () => {
  const install = read('native/park-runtime/src/catalog/install.rs');
  assert.match(install, /fn bundled_release\(\) -> Result<\[u64; 3\], Error>/);
  assert.match(install, /include_str!\("\.\.\/\.\.\/\.\.\/\.\.\/pubspec\.yaml"\)/);
  assert.match(install, /release\(manifest\["minAppVersion"\][\s\S]*? > bundled_release\(\)\?/);
  assert.doesNotMatch(install, /> release\(app\)\?/);

  const pubspec = read('pubspec.yaml');
  const bundled = pubspec.match(/^version: (\d+\.\d+\.\d+)\+/m)?.[1];
  assert.ok(bundled, 'pubspec.yaml 应包含三段式版本');
  const compare = (a, b) => {
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let i = 0; i < 3; i += 1) {
      if (left[i] !== right[i]) return left[i] - right[i];
    }
    return 0;
  };
  const index = JSON.parse(read('assets/sources/index.json'));
  for (const source of index.sources) {
    assert.ok(
      compare(bundled, source.minAppVersion) >= 0,
      `${source.key} 需要 ${source.minAppVersion}，高于内嵌版本 ${bundled}`,
    );
  }
});
