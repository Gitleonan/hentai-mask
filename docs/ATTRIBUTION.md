# 署名与许可

hentai-mask 集成了 Hentai-Park Android 客户端，并复用作者自有项目
[Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader) 的完整外壳（H5 页面、logo/启动图标、
Java WebView 壳与资源）；面具转场叠加层由本项目编写。本文件记录上游来源、实际复用的范围、本项目修改和许可文件位置。

## 本项目原创内容

以下文件由本项目独立编写，不取自上游的现成实现：

- [`src/shell/assets/css/mask.css`](../src/shell/assets/css/mask.css)、
  [`src/shell/assets/js/mask.js`](../src/shell/assets/js/mask.js) 与
  [`src/shell/assets/js/transition.js`](../src/shell/assets/js/transition.js)：口令捕获、收起键盘、瓷壳碎裂/戴回面具转场。
- [`src/shell/assets/css/shell-update.css`](../src/shell/assets/css/shell-update.css) 与
  [`src/shell/assets/js/shell-update.js`](../src/shell/assets/js/shell-update.js)：外壳“检查更新”入口、Release 校验与更新弹层。
- 本仓库的构建准备脚本、补丁、测试、文档及与 Hentai-Park 的集成改动。

上述集成代码与面具转场层按本项目 AGPL-3.0-only 许可发布，可在遵守 AGPL-3.0 的条件下再分发。
video-downloader 的 H5 页面与图标属于作者 Gitleonan 的自有项目，经作者授权在本项目中直接复用。

页面静态资源全部内置，不加载外链字体、样式或脚本；用户发起解析后，封面、图集、视频与音频会按返回地址
在运行时访问其远程来源，这不属于随 APK 打包的静态素材。

## Hentai-Park

- 项目：[twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park)
- 子模块：`src/upstream/hentai-park`
- 本文件编写时固定提交：`3970b270680bd3a895d79fee8a09f1d83be8063f`（上游版本 `0.17.3+94`）
- 用途：Android Kotlin Compose 客户端、Rust 核心、站点插件运行时、书库、下载、备份、应用更新校验与原
  HentaiPark 界面。
- 上游许可：`AGPL-3.0-only`。完整文本在
  [`src/upstream/hentai-park/LICENSE`](../src/upstream/hentai-park/LICENSE)；第三方声明索引在
  [`src/upstream/hentai-park/docs/licenses/README.md`](../src/upstream/hentai-park/docs/licenses/README.md)。
- 本项目处理：不修改上游子模块。`prepare-build.sh` 将其 Android 依赖树复制到 `.build/hentai-park`，再应用
  `src/patches/` 中的最小补丁；原 HentaiPark 内部名称、图标与界面文案保持原样。

每次上游同步都会把新的 Hentai-Park 提交写入 gitlink。发布标签中的 gitlink 是该版本实际使用的客户端源码，
因此可通过该标签和 `git submodule update --init --recursive` 精确重现。

## Video Downloader 外壳（作者自有项目）

- 项目：[Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader)
- 作者署名：`Gitleonan`（本项目作者，已授权直接复用其页面、图标与壳代码）
- 子模块：`src/upstream/video-downloader`
- 本文件编写时固定提交：`44da4475a6d1a5a42822651779e6276962572105`（上游版本 `3.2`）
- 本项目复用范围：
  - H5 页面与脚本：`app/src/main/assets/` 全部文件，包括 `index.html`、`css/style.css`、`js/shared.js`、
    `js/download.js`、`js/app.js`、`img/logo.png` 与平台图标。保留完整下载功能（抖音、小红书含笔记页直抓、
    哔哩哔哩、YouTube、X、Instagram，视频/音频/图文/实况、任务岛、历史、主题等）。
  - logo 与启动图标：`app/src/main/res/mipmap-*`（含 adaptive/round 图标与各密度 PNG）及 `values/colors.xml`。
  - Java 壳：`MainActivity.java`、`MotionPhoto.java`。
  - 壳资源：`strings.xml`、`themes.xml`、`values-night/colors.xml`、`xml/file_paths.xml` 等。
  - 既有安全与下载约束：`WebViewAssetLoader`、`AppBridge` 域名守卫、明文下载配置、下载目录分流、坏内容守卫、
    下载任务事件和 `FileProvider` 打开能力。
- 本项目对原页面只做一处注入：补丁 `0006` 向 `index.html` 添加面具转场遮罩、`css/mask.css`、
  `js/transition.js` 与 `js/mask.js` 的引用；不修改原 HTML 控件结构、样式、logo、图标或业务脚本。
  用户输入 `hentai` 时，原页面不显示任何识别标签，只由 `mask.js` 在捕获阶段拦截并启动转场。

## 本项目修改说明

`prepare-build.sh` 的集成顺序为：

1. 把 Hentai-Park 子模块复制到 `.build/hentai-park`。
2. 从 video-downloader 复制 Java 壳、H5 页面与全部资源（含 logo 与图标）。
3. 依次应用 `src/patches/*.patch`，任一失败即退出。
4. 叠加 `src/shell/assets/` 下的面具转场叠加层（只含 `css/mask.css`、`js/mask.js`、`js/transition.js`），
   再校验来源、页面 ID、图标、ABI、更新地址和 `FileProvider` authorities。

| 文件 | 修改对象 | 修改摘要 |
| --- | --- | --- |
| [`0001-manifest-and-resources.patch`](../src/patches/0001-manifest-and-resources.patch) | AndroidManifest、网络配置、FileProvider 路径 | 应用标签使用 `@string/app_name`，桌面与圆角图标使用 video-downloader 原图标；壳 Activity 成为唯一 MAIN/LAUNCHER 并设置 `clearTaskOnLaunch`；Hentai-Park MainActivity 改为非导出；将 FileProvider authorities 修正为分号分隔的 `${applicationId}.updates;${applicationId}.files`，保留 `${applicationId}.exports`；合并外部文件路径并允许壳下载管线所需的明文连接。 |
| [`0002-shell-mask-bridge.patch`](../src/patches/0002-shell-mask-bridge.patch) | video-downloader `MainActivity.java` | 保留 `appassets.androidplatform.net` 域名守卫，增加 `openHentai()` 原生桥，以显式类名启动同 APK 的 `com.hentaipark.hentai_park.MainActivity`；增加 `hideKeyboard()` 以便转场前收起输入法恢复全屏；增加 `downloadUpdate()` 下载并校验 `Video.Downloader-vX.Y.Z.apk`（仅允许本仓库版本化 Release URL、核对大小与 SHA-256、APK 包名/版本/签名一致、处理安装权限并拉起系统安装器）；从 Hentai-Park 返回时在 `onResume` 调用 `window.__maskReturn()`；壳资源页完成加载时注入 `mask.js`。原桥方法、下载分流、坏内容守卫和 FileProvider 打开流程不改。 |
| [`0003-build-config.patch`](../src/patches/0003-build-config.patch) | Hentai-Park Android `build.gradle.kts` | 包名改为 `com.galaxy.downloader`，版本改由 `maskVersionName`/`maskVersionCode` 注入；关闭 ABI splits，并无条件用 `ndk { abiFilters += abis }` 限制到三套目标 ABI，产出单个 universal APK；加入壳所需 AppCompat；签名配置支持绝对 `storeFile`。 |
| [`0004-update-source.patch`](../src/patches/0004-update-source.patch) | Rust 更新领域与 FFI | 更新 API 和 Release 页面改指向 `Gitleonan/hentai-mask`；按当前 Release 版本只接受 `Video.Downloader-vX.Y.Z.apk`，核对资产 URL、大小与 SHA-256；任一设备 ABI 都选择这个 universal 包。原 semver、下载完整性及安装前包名/versionCode/签名一致性校验保留。 |
| [`0005-plugin-compat-version.patch`](../src/patches/0005-plugin-compat-version.patch) | Hentai-Park 插件安装兼容检查 | 插件 `minAppVersion` 改为对比内嵌 Hentai-Park `pubspec.yaml` 的版本，而不是外壳发布版本；继续拒绝不满足最低版本的插件。 |
| [`0006-shell-page-overlay.patch`](../src/patches/0006-shell-page-overlay.patch) | video-downloader `index.html` | 仅追加 `css/mask.css`、`css/shell-update.css`、面具转场遮罩节点、`js/transition.js`、`js/mask.js` 与 `js/shell-update.js` 引用；原页面结构、脚本和文案不改，不增加任何口令提示标签。 |
| [`0007-featured-site-choice-sheet.patch`](../src/patches/0007-featured-site-choice-sheet.patch) | Hentai-Park `HomeShelves.kt`、`OfflineLibrary.kt` | 将“选择展示站点”从居中 AlertDialog（单选框）改为 `ModalBottomSheet` 底部弹层（标题 + 列表项 + 选中勾号，最大高度 70%），与原版 `showChoiceSheet` 及 Hentai-Park 其他设置选项弹层一致；弹层宿主提升到 `OfflineLibrary` 顶层（与 `HomeScopeSheet` 相同），避免在 `LazyColumn` item 内关闭或被移除时窗口卡死；保留原有保存失败提示、保存中禁用和排序逻辑。 |
| [`src/shell/assets/js/mask.js`](../src/shell/assets/js/mask.js)、[`js/transition.js`](../src/shell/assets/js/transition.js)、[`css/mask.css`](../src/shell/assets/css/mask.css) | 面具钩子与转场 | 捕获阶段监听 `#btn-parse` 点击和 `#link-input` 回车；仅当输入 `trim().toLowerCase()` 后严格等于 `hentai` 时阻止原事件，先通过 `blur()`/`AppBridge.hideKeyboard()` 收起键盘并等待视口恢复，再播放全屏瓷壳碎裂转场并调用 `AppBridge.openHentai()`；返回时由 `window.__maskReturn()` 反向播放。普通链接和其他输入不被拦截。 |

`prepare-build.sh` 还执行可重复构建与防错处理：每次移除旧集成树、保留调用方已有的 `key.properties`，并对
唯一 LAUNCHER、壳 Activity、分号 FileProvider authorities、原页面/图标来源、面具叠加层、三 ABI 过滤和更新地址做断言。

## Hentai-Park 许可与第三方声明的保留

以下上游文件在子模块中保持原样，并随 `prepare-build.sh` 复制到集成构建树：

- [`src/upstream/hentai-park/LICENSE`](../src/upstream/hentai-park/LICENSE)：AGPL-3.0 全文。
- [`src/upstream/hentai-park/docs/licenses/README.md`](../src/upstream/hentai-park/docs/licenses/README.md)：第三方许可索引。
- [`telegram-dependencies.txt`](../src/upstream/hentai-park/docs/licenses/telegram-dependencies.txt)：Telegram 插件依赖与声明。
- [`mtproto-core.txt`](../src/upstream/hentai-park/docs/licenses/mtproto-core.txt)：MTProto 核心许可。
- [`ehtagtranslation.txt`](../src/upstream/hentai-park/docs/licenses/ehtagtranslation.txt)：翻译数据许可文本。
- [`opencc.txt`](../src/upstream/hentai-park/docs/licenses/opencc.txt)：OpenCC 字典来源与许可说明。

Hentai-Park 的 Android 构建任务 `packageContentAssets` 会把这些许可文本复制进 APK 的 `assets/licenses/`。
各第三方组件继续适用自己的许可证，不因本项目整体采用 AGPL-3.0 而改变。

## 第三方运行时服务

外壳页面在用户发起解析时调用：

```text
https://downloader-api.bhwa233.com/api/parse?url=
```

该地址是第三方运行时 API，不随本仓库或 APK 分发，也不包含在本项目的源码许可范围内。页面只发送提取后的
目标链接并读取 JSON 结果；服务可用性、数据处理和内容响应由第三方控制。解析入口位于
`src/upstream/video-downloader/app/src/main/assets/js/app.js` 的 `API_BASE` 常量。

## 本项目许可与对应源码

本仓库集成代码、补丁、脚本、文档与面具转场层以 `AGPL-3.0-only` 提供；video-downloader 原页面与图标由
作者 Gitleonan 授权复用。根 [`LICENSE`](../LICENSE) 保存完整条款，Hentai-Park 上游的 AGPL-3.0 全文保留在子模块中。

公开发布 APK 时：

- Release 对应公开源码标签，标签中固定两个子模块提交。
- 所有人应能从公开仓库取得 `src/shell/`、`src/patches/`、`src/scripts/`、`tests/` 与两份上游许可声明。
- 任何人应能运行 `bash src/scripts/prepare-build.sh` 重建被发布的构建树。
- 不得删除版权、AGPL 与第三方许可声明。

对应版本可按以下方式重建：

```bash
git clone --branch vX.Y.Z --recurse-submodules \
  https://github.com/Gitleonan/hentai-mask.git
cd hentai-mask
bash src/scripts/prepare-build.sh
```
