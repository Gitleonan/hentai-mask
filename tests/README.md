# 无 Android SDK 自测

前置：已克隆仓库并初始化子模块。准备脚本依赖 `bash`、`git`、`rsync`，自测依赖 Node 24（仅用内置 `node:test`，无需安装 npm 依赖）。

```bash
git submodule update --init --recursive
```

运行全部自测（先重建 `.build/hentai-park` 构建树）：

```bash
rm -rf .build && bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

也可以单独做语法检查：

```bash
node --check src/shell/assets/js/transition.js
node --check src/shell/assets/js/mask.js
node --check tests/mask.test.mjs
node --check src/shell/assets/js/shell-update.js
node --check tests/transition.test.mjs
node --check tests/update.test.mjs
node --check tests/shell-page.test.mjs
node --check tests/build-tree.test.mjs
node --check tests/prepare.test.mjs
```

测试内容：

- `tests/mask.test.mjs`：验证 `mask.js` 触发规则（`hentai`、大小写、首尾空白、普通链接、点击解析、回车、非 `hentai` 不触发、缺少原生桥时不拦截），以及收起键盘、延迟启动转场、重复点击防护和转场异常兜底。
- `tests/update.test.mjs`：验证外壳检查更新的版本比较、Release 校验（带版本号资产名/SHA-256/URL）、我的页入口注入、自动检查与不再提醒、原生下载桥调用、进度/权限/失败重试及缓存复用；同时校验发布工作流的上游 Release 自动同步、版本 patch +1、发布说明固定「修复了一些问题。」且不含里层项目信息。
- `tests/transition.test.mjs`：验证面具转场状态机、转场回调时机、重复触发与取消、反向返回动画、减弱动效、原页面快照绘制，以及键盘收起导致视口变高时的全屏重新测量。
- `tests/shell-page.test.mjs`：验证 `src/shell/assets/` 只含面具叠加层、原页面/logo/图标来自 video-downloader、补丁 0006 只追加转场注入、页面无可见口令标签、转场全屏样式完整。
- `tests/build-tree.test.mjs`：验证 `.build/hentai-park` 的关键结构（唯一 LAUNCHER、`clearTaskOnLaunch`、应用名与原图标、原页面完整保留且仅叠加转场、FileProvider 分号 authorities、`openHentai`/`hideKeyboard`/`downloadUpdate`/`__maskReturn` 桥、更新地址与 `Video.Downloader-vX.Y.Z.apk` 校验、universal APK 配置与三 ABI 打包过滤、展示站点选择为底部弹层抽屉、插件兼容版本、上游内部品牌未改动）。
- `tests/prepare.test.mjs`：验证补丁失败时非零退出，以及准备脚本可重复运行并保留已写入的 `key.properties`。

说明：本机无需安装 JDK、Gradle 或 Android SDK；完整 APK 编译与签名由 GitHub Actions 验证。自测只在 `tests/` 与 `src/` 内运行，不修改上游子模块。
