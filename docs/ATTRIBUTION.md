# 署名与许可

hentai-mask 集成了 Hentai-Park Android 客户端，并继续使用 video-downloader 的 Java WebView 壳；外壳页面、
样式、脚本和图标已由本项目原创实现。本文件记录上游来源、实际复用的范围、本项目修改和许可文件位置。

## 本项目原创内容

以下文件由本项目独立编写或绘制，不取自 video-downloader 的 H5 与图标资源：

- [`src/shell/assets/index.html`](../src/shell/assets/index.html)、
  [`css/style.css`](../src/shell/assets/css/style.css)、
  [`js/core.js`](../src/shell/assets/js/core.js)、
  [`js/transition.js`](../src/shell/assets/js/transition.js) 与
  [`js/app.js`](../src/shell/assets/js/app.js)。
- [`src/shell/res/drawable/shell_icon_foreground.xml`](../src/shell/res/drawable/shell_icon_foreground.xml)、
  [`mipmap-anydpi-v26/ic_launcher.xml`](../src/shell/res/mipmap-anydpi-v26/ic_launcher.xml)、
  [`ic_launcher_round.xml`](../src/shell/res/mipmap-anydpi-v26/ic_launcher_round.xml)、
  [`values/colors.xml`](../src/shell/res/values/colors.xml) 和各密度 PNG。
- [`src/shell/tools/generate-icons.mjs`](../src/shell/tools/generate-icons.mjs)，以及本项目在
  [`src/shell/assets/js/mask.js`](../src/shell/assets/js/mask.js) 中维护的面具钩子。
- 本仓库的构建准备脚本、补丁、测试、文档及与 Hentai-Park 的集成改动。

上述自有页面、图标与集成代码按本项目 AGPL-3.0-only 许可发布，可在遵守 AGPL-3.0 的条件下再分发。页面
不加载外链字体、样式或脚本，静态界面图片也已内置；用户发起解析后，封面、图集、视频与音频会按返回地址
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
  `src/patches/` 中的最小补丁并用 `src/shell/` 叠加自有页面和图标。HentaiPark 内部名称、图标与界面文案保持原样。

每次上游同步都会把新的 Hentai-Park 提交写入 gitlink。发布标签中的 gitlink 是该版本实际使用的客户端源码，
因此可通过该标签和 `git submodule update --init --recursive` 精确重现。

## Video Downloader Java 壳

- 项目：[Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader)
- 作者署名：`Gitleonan`
- 子模块：`src/upstream/video-downloader`
- 本文件编写时固定提交：`44da4475a6d1a5a42822651779e6276962572105`（上游版本 `3.2`）
- 本项目复用范围：
  - Java 壳：`MainActivity.java`、`MotionPhoto.java`。
  - 非图标壳资源：`strings.xml`、`themes.xml`、`values-night/colors.xml`、`xml/file_paths.xml` 等承载主题、
    应用文案、FileProvider 路径和下载行为的文件。
  - 既有安全与下载约束：`WebViewAssetLoader`、`AppBridge` 域名守卫、明文下载配置、下载目录分流、坏内容守卫、
    下载任务事件和 `FileProvider` 打开能力。
- 本项目**不采用**其 `app/src/main/assets/` 下的 H5 页面、CSS、JavaScript、图片或标志，也不采用其
  `mipmap*` 下的 logo、桌面图标、圆形图标和前景图标。`prepare-build.sh` 不复制这些目录和文件，并以逐字节
  比对和缺失断言防止它们重新进入集成树。
- 上游同步工作流仍会更新整个 video-downloader 子模块指针，但构建只从白名单路径取 Java 壳与非图标资源；
  就 APK 内容而言，上游 H5 与图标变化不会生效。页面和图标应在 `src/shell/` 中独立维护。

## 本项目修改说明

`prepare-build.sh` 的集成顺序为：

1. 把 Hentai-Park 子模块复制到 `.build/hentai-park`。
2. 从 video-downloader 只复制 Java 壳和非图标资源，排除 `assets/`、`mipmap*`、`values/colors.xml`。
3. 依次应用 `src/patches/*.patch`，任一失败即退出。
4. 叠加 `src/shell/assets/` 与 `src/shell/res/`，再校验来源、页面 ID、图标、ABI、更新地址和
   `FileProvider` authorities。

| 文件 | 修改对象 | 修改摘要 |
| --- | --- | --- |
| [`0001-manifest-and-resources.patch`](../src/patches/0001-manifest-and-resources.patch) | AndroidManifest、网络配置、FileProvider 路径 | 应用标签改为 `@string/app_name`，桌面与圆角图标改用 `src/shell/res` 的自有资源；壳 Activity 成为唯一 MAIN/LAUNCHER 并设置 `clearTaskOnLaunch`；Hentai-Park MainActivity 改为非导出；将 FileProvider authorities 修正为分号分隔的 `${applicationId}.updates;${applicationId}.files`，保留 `${applicationId}.exports`；合并外部文件路径并允许壳下载管线所需的明文连接。 |
| [`0002-shell-mask-bridge.patch`](../src/patches/0002-shell-mask-bridge.patch) | video-downloader `MainActivity.java` | 保留 `appassets.androidplatform.net` 域名守卫，增加 `openHentai()` 原生桥，以显式类名启动同 APK 的 `com.hentaipark.hentai_park.MainActivity`；仅在壳资源页完成加载时注入 `mask.js`。原桥方法、下载分流、坏内容守卫和 FileProvider 打开流程不改。 |
| [`0003-build-config.patch`](../src/patches/0003-build-config.patch) | Hentai-Park Android `build.gradle.kts` | 包名改为 `com.galaxy.downloader`，版本改由 `maskVersionName`/`maskVersionCode` 注入；关闭 ABI splits，并无条件用 `ndk { abiFilters += abis }` 限制到三套目标 ABI，产出单个 universal APK；加入壳所需 AppCompat；签名配置支持绝对 `storeFile`。 |
| [`0004-update-source.patch`](../src/patches/0004-update-source.patch) | Rust 更新领域与 FFI | 更新 API 和 Release 页面改指向 `Gitleonan/hentai-mask`；只接受 `Video.Downloader.apk`，核对资产 URL、大小与 SHA-256；任一设备 ABI 都选择这个 universal 包。原 semver、下载完整性及安装前包名/versionCode/签名一致性校验保留。 |
| [`0005-plugin-compat-version.patch`](../src/patches/0005-plugin-compat-version.patch) | Hentai-Park 插件安装兼容检查 | 插件 `minAppVersion` 改为对比内嵌 Hentai-Park `pubspec.yaml` 的版本，而不是外壳发布版本；继续拒绝不满足最低版本的插件。 |
| [`src/shell/assets/js/mask.js`](../src/shell/assets/js/mask.js)、[`js/transition.js`](../src/shell/assets/js/transition.js) | 壳页面行为与面具转场 | 捕获阶段监听 `#btn-parse` 点击和 `#link-input` 回车；仅当输入 `trim().toLowerCase()` 后严格等于 `hentai` 时阻止原事件。转场模块先播放瓷壳碎裂绘制，结束后调用 `AppBridge.openHentai()`；返回时由 `window.__maskReturn()` 反向播放。普通链接和其他输入不被拦截。 |
| [`src/shell/tools/generate-icons.mjs`](../src/shell/tools/generate-icons.mjs) | 自有启动图标 | 无第三方依赖的 Node.js 脚本；按固定设计坐标与配色生成各密度 PNG。脚本输出确定，生成结果提交在 `src/shell/res/`。 |

`prepare-build.sh` 还执行可重复构建与防错处理：每次移除旧集成树、保留调用方已有的 `key.properties`，并对
唯一 LAUNCHER、壳 Activity、分号 FileProvider authorities、H5/图标来源、三 ABI 过滤和更新地址做断言。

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

原创页面在用户发起解析时调用：

```text
https://downloader-api.bhwa233.com/api/parse?url=
```

该地址是第三方运行时 API，不随本仓库或 APK 分发，也不包含在本项目的源码许可范围内。页面只发送提取后的
目标链接并读取 JSON 结果；服务可用性、数据处理和内容响应由第三方控制。解析入口集中在
`src/shell/assets/js/core.js` 的 `API_BASE` 常量，方便审计和替换。

## 本项目许可与对应源码

本仓库自有集成代码、补丁、脚本、文档、H5 页面、图标与图标生成脚本以 `AGPL-3.0-only` 提供。根
[`LICENSE`](../LICENSE) 保存完整条款，Hentai-Park 上游的相同许可全文保留在子模块中。

公开发布 APK 时：

- Release 对应公开源码标签，标签中固定两个子模块提交。
- 所有人应能从公开仓库取得 `src/shell/`、`src/patches/`、`src/scripts/`、`tests/` 与两份上游许可声明。
- 任何人应能运行 `bash src/scripts/prepare-build.sh` 重建被发布的构建树。
- 不得删除版权、AGPL 与第三方许可声明，也不得把 `src/shell/` 的原创页面与图标替换为来源不明的素材。

对应版本可按以下方式重建：

```bash
git clone --branch vX.Y.Z --recurse-submodules \
  https://github.com/Gitleonan/hentai-mask.git
cd hentai-mask
bash src/scripts/prepare-build.sh
```

若要修改自有图标，可运行 `node src/shell/tools/generate-icons.mjs` 重新生成确定性 PNG，并同时提交脚本与
`src/shell/res/` 下的结果。
