# 无 Android SDK 自测

前置：已克隆仓库并初始化子模块。准备脚本依赖 `bash`、`git`、`rsync`，自测依赖 Node 22+（仅用内置 `node:test` 与 `node:zlib` 等内置模块，无需安装 npm 依赖）。

```bash
git submodule update --init --recursive
```

运行全部自测（先重建 `.build/hentai-park` 构建树）：

```bash
bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

也可以单独做语法检查：

```bash
node --check src/shell/assets/js/core.js
node --check src/shell/assets/js/transition.js
node --check src/shell/assets/js/mask.js
node --check src/shell/assets/js/app.js
node --check src/shell/tools/generate-icons.mjs
node --check tests/core.test.mjs
node --check tests/mask.test.mjs
node --check tests/app.test.mjs
node --check tests/shell-page.test.mjs
node --check tests/build-tree.test.mjs
node --check tests/prepare.test.mjs
```

重新生成自有启动图标（输出确定性 PNG，无第三方依赖）：

```bash
node src/shell/tools/generate-icons.mjs
```

测试内容：

- `tests/core.test.mjs`：验证 `src/shell/assets/js/core.js` 纯逻辑：链接提取与裸域名、平台识别、`hentai` 判定、文件名清理（含 `#` 去除与长度）、图文/HLS/实况判定、媒体地址主备选择、Instagram/抖音链接归一、解析响应与历史摘要。
- `tests/mask.test.mjs`：验证 `src/shell/assets/js/mask.js` 的触发规则（`hentai`、大小写、首尾空白、普通链接、点击解析、回车、非 `hentai` 不触发、缺少原生桥时不拦截）。
- `tests/transition.test.mjs`：验证面具转场状态机、转场回调时机、重复触发与取消、反向返回动画、减弱动效以及原生桥调用。
- `tests/app.test.mjs`：用轻量伪 DOM 验证新页面交互：版本/主题与系统栏同步、剪贴板与目录、面具入口、视频/图文解析、任务岛真实事件与取消继续、备用地址重试、实况串行队列、历史记录、HLS 处理与错误提示。
- `tests/shell-page.test.mjs`：验证自有 H5/图标离线自包含、无外链资源、与 video-downloader 素材不同、图标尺寸与自适应配置齐全、图标生成脚本可重复生成一致 PNG。
- `tests/build-tree.test.mjs`：验证 `.build/hentai-park` 的关键结构（唯一 LAUNCHER、`clearTaskOnLaunch`、应用名、自有 H5 与图标、FileProvider 分号 authorities、壳硬性约束、更新地址与 `Video.Downloader.apk` 校验、universal APK 配置与三 ABI 打包过滤、插件兼容版本、上游内部品牌未改动）。
- `tests/prepare.test.mjs`：验证补丁失败时非零退出，以及准备脚本可重复运行并保留已写入的 `key.properties`。

说明：本机无需安装 JDK、Gradle 或 Android SDK；完整 APK 编译与签名由 GitHub Actions 验证。自测只在 `tests/` 与 `src/` 内运行，不修改上游子模块。新页面不包含小红书笔记页直抓/离屏 WebView 水合等平台特化兜底，相关简化边界以仓库文档为准。
