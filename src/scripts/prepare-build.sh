#!/usr/bin/env bash
# 准备集成构建树：Hentai-Park 子模块 + video-downloader Java 壳/非图标资源 + 外置补丁 + src/shell 自有 H5 与图标。
# 可重复运行；补丁应用失败时以非零状态退出。
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
HP_SRC="$ROOT/src/upstream/hentai-park"
VD_SRC="$ROOT/src/upstream/video-downloader"
BUILD="${HENTAI_MASK_BUILD_DIR:-$ROOT/.build/hentai-park}"
PATCH_DIR="${HENTAI_MASK_PATCH_DIR:-$ROOT/src/patches}"
SHELL_DIR="$ROOT/src/shell"

log() { printf '[prepare-build] %s\n' "$*"; }
fail() { printf '[prepare-build] 错误：%s\n' "$*" >&2; exit 1; }
assert_grep() {
  grep -Fq -- "$2" "$1" || fail "断言失败：$1 缺少 $2"
}
assert_same() {
  [ -f "$1" ] || fail "缺少文件：$1"
  cmp -s "$1" "$2" || fail "断言失败：$1 与 $2 不一致"
}

[ -f "$HP_SRC/pubspec.yaml" ] || fail "缺少 Hentai-Park 子模块，请先运行 git submodule update --init --recursive"
[ -f "$VD_SRC/app/src/main/AndroidManifest.xml" ] || fail "缺少 video-downloader 子模块，请先运行 git submodule update --init --recursive"

APP_MAIN="$BUILD/clients/android/app/src/main"
MANIFEST="$APP_MAIN/AndroidManifest.xml"
MAIN_ACTIVITY="$APP_MAIN/java/com/galaxy/downloader/MainActivity.java"
GRADLE_FILE="$BUILD/clients/android/app/build.gradle.kts"

# 保留调用方可能在准备前写入的签名配置（位于忽略目录，绝不进入 Git）。
KEY_PROPS_BACKUP=""
if [ -f "$BUILD/android/key.properties" ]; then
  KEY_PROPS_BACKUP="$(mktemp)"
  cp "$BUILD/android/key.properties" "$KEY_PROPS_BACKUP"
fi

log "复制 Hentai-Park 子模块到 $BUILD"
rm -rf "$BUILD"
mkdir -p "$BUILD"
rsync -a \
  --exclude='.git' --exclude='.agents' --exclude='.github' \
  --exclude='/test' --exclude='/build' \
  --exclude='/clients/android/.gradle' --exclude='/clients/android/build' \
  --exclude='/clients/android/app/build' \
  --exclude='/clients/web/node_modules' \
  "$HP_SRC/" "$BUILD/"

if [ -n "$KEY_PROPS_BACKUP" ]; then
  mkdir -p "$BUILD/android"
  mv "$KEY_PROPS_BACKUP" "$BUILD/android/key.properties"
fi

log "叠加 video-downloader 的 Java 壳、H5 页面与资源（作者自有项目，直接复用）"
mkdir -p "$APP_MAIN/java" "$APP_MAIN/assets" "$APP_MAIN/res"
cp -R "$VD_SRC/app/src/main/java/." "$APP_MAIN/java/"
cp -R "$VD_SRC/app/src/main/assets/." "$APP_MAIN/assets/"
cp -R "$VD_SRC/app/src/main/res/." "$APP_MAIN/res/"

log "应用外置补丁"
shopt -s nullglob
patches=("$PATCH_DIR"/*.patch)
shopt -u nullglob
[ "${#patches[@]}" -gt 0 ] || fail "未找到补丁文件：$PATCH_DIR"
for patch_file in "${patches[@]}"; do
  log "  $(basename "$patch_file")"
  if ! (cd "$BUILD" && git apply -p1 "$patch_file"); then
    fail "补丁应用失败：$(basename "$patch_file")（上游可能已变更，请更新 src/patches/ 中对应补丁）"
  fi
done

if [ -d "$SHELL_DIR" ]; then
  log "叠加 src/shell 面具转场脚本与样式（不改动原页面与图标）"
  mkdir -p "$APP_MAIN/assets"
  cp -R "$SHELL_DIR/assets/." "$APP_MAIN/assets/"
fi

log "校验关键集成结果"
[ -f "$MANIFEST" ] || fail "缺少 AndroidManifest.xml"
[ -f "$MAIN_ACTIVITY" ] || fail "缺少壳 MainActivity.java"
[ -f "$APP_MAIN/assets/js/mask.js" ] || fail "缺少 mask.js"
[ -f "$APP_MAIN/assets/js/transition.js" ] || fail "缺少 transition.js"
[ -f "$APP_MAIN/assets/css/mask.css" ] || fail "缺少 mask.css"
[ -f "$APP_MAIN/assets/js/shell-update.js" ] || fail "缺少 shell-update.js"
[ -f "$APP_MAIN/assets/css/shell-update.css" ] || fail "缺少 shell-update.css"
[ -f "$APP_MAIN/assets/index.html" ] || fail "缺少 Video Downloader 原页面 index.html"
[ "$(grep -c 'android.intent.category.LAUNCHER' "$MANIFEST")" -eq 1 ] || fail "LAUNCHER 入口必须唯一"
assert_grep "$MANIFEST" 'android:name="com.galaxy.downloader.MainActivity"'
assert_grep "$MANIFEST" 'android:clearTaskOnLaunch="true"'
assert_grep "$MANIFEST" 'android:label="@string/app_name"'
assert_grep "$MANIFEST" 'android:icon="@mipmap/ic_launcher"'
assert_grep "$MANIFEST" 'android:roundIcon="@mipmap/ic_launcher_round"'
assert_grep "$MANIFEST" 'android:authorities="${applicationId}.updates;${applicationId}.files"'
if grep -Fq '${applicationId}.updates,${applicationId}.files' "$MANIFEST"; then
  fail "FileProvider authorities 必须使用分号分隔"
fi
assert_grep "$MAIN_ACTIVITY" 'public void openHentai()'
assert_grep "$MAIN_ACTIVITY" 'public void hideKeyboard()'
assert_grep "$MAIN_ACTIVITY" 'public void downloadUpdate('
assert_grep "$MAIN_ACTIVITY" 'Video.Downloader-v'
assert_grep "$MAIN_ACTIVITY" 'com.hentaipark.hentai_park.MainActivity'
assert_grep "$MAIN_ACTIVITY" 'window.__maskReturn'
assert_grep "$GRADLE_FILE" 'applicationId = "com.galaxy.downloader"'
assert_grep "$GRADLE_FILE" 'ndk { abiFilters += abis }'
if grep -Fq 'if (abis.size == 1)' "$GRADLE_FILE"; then
  fail "打包 ABI 必须无条件限制到 abis，不能依赖默认三目标之外的依赖自身 ABI 库"
fi
assert_grep "$BUILD/native/park-ffi/src/source_service/updates.rs" 'https://api.github.com/repos/Gitleonan/hentai-mask/releases/latest'
assert_grep "$BUILD/native/park-domain/src/updates.rs" 'Video.Downloader-v'

log "校验原 Video Downloader 页面与资源未被替换"
for rel in index.html css/style.css js/app.js js/download.js js/shared.js img/logo.png; do
  [ -f "$VD_SRC/app/src/main/assets/$rel" ] || fail "上游缺少素材：$rel"
done
for rel in css/style.css js/app.js js/download.js js/shared.js img/logo.png img/bilibili.svg img/youtube.svg; do
  assert_same "$APP_MAIN/assets/$rel" "$VD_SRC/app/src/main/assets/$rel"
done
for rel in mipmap-anydpi-v26/ic_launcher.xml mipmap-anydpi-v26/ic_launcher_round.xml \
  mipmap-mdpi/ic_launcher.png mipmap-xxxhdpi/ic_launcher_foreground.png \
  values/colors.xml values/themes.xml values/strings.xml values-night/colors.xml; do
  assert_same "$APP_MAIN/res/$rel" "$VD_SRC/app/src/main/res/$rel"
done

log "校验面具转场叠加层"
for rel in assets/css/mask.css assets/css/shell-update.css assets/js/mask.js assets/js/transition.js assets/js/shell-update.js; do
  assert_same "$APP_MAIN/$rel" "$SHELL_DIR/$rel"
done
assert_grep "$APP_MAIN/assets/index.html" 'id="mask-fx"'
assert_grep "$APP_MAIN/assets/index.html" 'css/mask.css'
assert_grep "$APP_MAIN/assets/index.html" 'js/transition.js'
assert_grep "$APP_MAIN/assets/index.html" 'js/mask.js'
assert_grep "$APP_MAIN/assets/index.html" 'js/shell-update.js'
assert_grep "$APP_MAIN/assets/index.html" 'css/shell-update.css'
assert_grep "$APP_MAIN/assets/index.html" 'js/shared.js'
assert_grep "$APP_MAIN/assets/index.html" 'js/download.js'
assert_grep "$APP_MAIN/assets/index.html" 'js/app.js'
assert_grep "$APP_MAIN/assets/index.html" 'id="link-input"'
assert_grep "$APP_MAIN/assets/index.html" 'id="btn-parse"'
if grep -R -I -q '面具入口' "$APP_MAIN/assets"; then
  fail "页面不得出现会暴露口令的可见提示（面具入口）"
fi

log "完成：$BUILD"
