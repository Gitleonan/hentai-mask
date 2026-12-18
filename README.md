# hentai-mask

> **给 hentai 戴上面具。**
>
> 外层是 **Video Downloader**：使用本项目原创的离线 H5 页面和自绘图标；只有在外壳输入框输入 `hentai`
> 并解析，才会进入同一 APK 内的 **Hentai-Park**。

hentai-mask 把两个 Android 项目合成一个可签名、可发布、可应用内更新的 APK。外层 Java WebView 壳沿用
[Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader) 的非图标壳代码与资源，
但 H5 页面、样式、脚本、内联标志和桌面/启动图标全部改为本仓库 `src/shell/` 下的原创实现。里面包含
[twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park) 的 Android 客户端，其界面名称、
图标、文案与业务功能保持原样。

- **单 APK**：外壳和 Hentai-Park 是同一个 APK 内的 Activity，不是插件，也不是第二个快捷方式。
- **自有页面与图标**：页面静态资源随 APK 离线自包含，不依赖外链字体、CDN 或静态图片；解析结果中的
  封面、图集与音视频仍会在运行时访问其远程地址。不复制 video-downloader 的 H5 页面与图标，也不使用
  其他项目的受限页面或视觉素材。
- **唯一入口**：桌面只保留 `com.galaxy.downloader.MainActivity` 这个 LAUNCHER，冷启动先显示外壳。
- **显式触发**：只有输入 `hentai` 并点击解析或按回车才进入 Hentai-Park；普通链接继续走下载器解析流程。
- **只做 Android**：只构建和发布 Android universal APK，不构建 Hentai-Park 的其他平台客户端。
- **可持续同步**：两个上游以 git submodule 固定提交，本项目通过白名单复制、外置补丁和 overlay 集成。

## 下载与安装

从 [Releases](https://github.com/Gitleonan/hentai-mask/releases/latest) 下载唯一资产
`Video Downloader.apk`。发布包是 universal APK，只包含 `arm64-v8a`、`armeabi-v7a` 和
`x86_64` 三套 ABI，最低支持 Android 7.0（API 24）。

应用包名为 `com.galaxy.downloader`。覆盖升级必须延续同一发布签名；应用内更新也依赖这一点。首次侧载时，
系统可能要求允许文件管理器或浏览器“安装未知应用”。

## 使用方式

1. 打开 **Video Downloader**。页面提供链接输入、读剪贴板、清空、解析、解析历史和下载任务岛。
2. 输入完整链接、带分享文案的链接或裸域名链接，点击“解析”或按回车。页面识别抖音、小红书、哔哩哔哩、
   YouTube、X、Instagram 和通用 `other` 链接，并把提取出的 URL 交给解析服务。
3. 解析成功后，视频结果可预览、下载视频或提取音频；图文结果以网格显示，可逐张或全部下载。
4. 在输入框输入 `hentai`。首尾空白和大小写不影响识别，例如 `hentai`、`Hentai` 或
   `  hentai  ` 都会触发。
5. 点击“解析”或按回车，外壳不会请求解析接口，而是通过原生桥打开同包内的 Hentai-Park 主页面。
6. 在 Hentai-Park 中按返回键回到外壳。进程结束或冷启动后，从桌面图标重新进入时仍先显示外壳页面。

触发条件是**整个输入去除首尾空白后不区分大小写地等于 `hentai`**。普通 URL、带其他文字的输入、其他关键词、
空输入和近似拼写都不会触发面具，仍走普通解析逻辑。无原生桥的浏览器预览只显示提示，不会把 `hentai`
发送给解析服务。

## 功能

### 原创 H5 外壳

页面位于 `src/shell/assets/`，使用自有 HTML、CSS、JavaScript 和内联 SVG 标志，不依赖外部静态资源：

- **输入与链接识别**：输入、读剪贴板、清空、点击解析、回车解析；从分享文案中提取完整 URL 或裸域名，
  精确匹配子域名并标出平台。抖音短链会先调用 `AppBridge.resolveRedirect`，Instagram 的
  `/share/...` 链接会先归一为普通帖子路径。
- **视频与音频**：显示封面、标题、简介、平台、时长和多 P 信息；可切换分 P、预览视频、下载视频、
  试听并提取音频。抖音优先原始直链，其余平台优先解析服务给出的下载地址；主地址失败时重试一次备用地址。
  HLS 播放列表不提供视频直接下载，但可在服务返回音频地址时提取音频，并始终可复制原链接。
- **图文与实况图**：将 `kind=image` 或 `noteType=image` 的结果显示为网格，支持逐张和全部下载；预览失败时
  切换备用图片地址。若 API 明确返回实况静帧与视频字段，则通过壳的 `saveLivePhoto` 串行合成并排队；
  没有实况字段时只按普通图片下载。
- **真实下载任务岛**：监听原生桥的 `window.__nativeDownload.start/progress/done/cancelled` 事件，显示文件名、
  真实字节数、进度、失败和取消状态；支持取消与继续，失败时自动尝试一个备用地址。继续会重新发起下载，
  不使用定时器伪造进度。浏览器预览缺少原生桥时只提示无法保存文件。
- **历史与状态**：解析历史保存在本机 `localStorage`，支持查看详情、重试、单条删除和清空；主题可在
  浅色/深色间切换，并把底色与状态栏图标明暗同步给原生壳；标题区通过 `AppBridge.appVersion()` 显示版本，
  浏览器预览显示占位状态。
- **原生协作**：通过受域名守卫保护的 `AppBridge` 读取/写入剪贴板、打开下载目录并执行下载；剪贴板在无桥
  环境回退到 `navigator.clipboard`。页面消费原生注入的 `--safe-t`、`--safe-b` 安全区变量，并保留基本
  `aria-*`、焦点、对比度和键盘操作。
- **面具钩子**：`src/shell/assets/js/mask.js` 在捕获阶段监听 `#btn-parse` 点击和 `#link-input` 回车，
  仅对严格等于 `hentai` 的输入阻止原事件并调用 `AppBridge.openHentai()`。`app.js` 也保留同一路径的无桥提示，
  不把面具词发送到解析服务。

### 解析服务与简化边界

页面唯一的解析入口是 `src/shell/assets/js/core.js` 中的常量：

```text
https://downloader-api.bhwa233.com/api/parse?url=
```

它是**第三方运行时服务**，不随本仓库或 APK 分发。解析时需要联网，并把提取出的目标链接提交给该服务；
服务可用性、限流、数据策略和内容响应由第三方控制。更换解析服务时只需替换这个常量，并核对返回字段与测试。
随 APK 分发的 HTML、CSS、JavaScript、字体、图片、内联 SVG 与图标均来自本仓库，没有 CDN 或外链静态资源。
解析结果中的封面、图集、视频与音频地址仍会在运行时由 WebView 向其远程来源发起请求或交给原生下载。

新页面按通用 API 结果工作，不复制旧页面的全部平台特化兜底。当前明确简化：

- 不抓取小红书笔记页面，不使用离屏 WebView 注水/水合兜底；API 不返回结果时如实显示错误。
- 不实现实况队列的 ETA 估算、特定 CDN 限速规避或平台专属的重试节奏；实况任务只串行提交给原生桥。
- 除抖音短链还原和 Instagram 链接归一外，不另写平台抓取器；每条视频/音频只有解析结果提供的主地址和
  一个备用地址，失败后不对全部地址反复穷举。
- 不下载、解密或合并 HLS 分片；只识别 HLS 并隐藏视频直接下载入口，在 API 提供音频地址时允许提取音频。
- 下载任务的“继续”是重新发起下载，不提供断点续传或应用重启后的任务恢复。
- 服务不可达、返回非 JSON、HTTP 错误或业务 `success=false` 时只显示真实错误，不生成示例或假结果。

### Hentai-Park

进入后是原版 HentaiPark Android 客户端，内部名称、标志、界面文案和业务逻辑不替换。它保留上游的跨站检索、
阅读与观看、收藏与追更、离线下载、站点插件、翻译与过滤、备份等 Android 功能；站点和插件能力随
Hentai-Park 上游更新。面具只改变外层应用身份、入口和视觉素材，不把 Hentai-Park 改成另一套界面。

## 仓库结构与上游关系

| 路径 | 用途 |
| --- | --- |
| `src/upstream/video-downloader` | Java WebView 壳与非图标壳资源的子模块来源；不采用其 H5 页面、JS/CSS/图片或图标 |
| `src/upstream/hentai-park` | Hentai-Park 上游子模块，提供 Kotlin Compose 客户端、Rust 核心与许可文件 |
| `src/shell/assets/` | 本项目原创 HTML、CSS、JavaScript、内联标志和 `mask.js` |
| `src/shell/res/` | 本项目原创 vector/adaptive icon、各密度 PNG 与壳配色 |
| `src/shell/tools/generate-icons.mjs` | 无第三方依赖的确定性 icons 生成脚本 |
| `src/patches/` | 对集成构建树应用的最小补丁，替代直接修改上游 |
| `src/scripts/prepare-build.sh` | 从两个子模块重建 `.build/hentai-park` 集成构建树 |
| `tests/` | 无 Android SDK 的页面逻辑、交互、图标/原创性、构建树与准备脚本自测 |
| `.github/workflows/` | 标签发布、手动构建验证与上游同步流水线 |
| `docs/` | 首页说明、[署名与许可](docs/ATTRIBUTION.md)及[发布维护手册](docs/RELEASE.md) |

`src/shell/` 中的 H5 文件与图标均为本项目原创实现。图标使用青绿色圆角底、下载箭头与托盘图形，和
video-downloader 的图标及 H5 资源不同；生成脚本只使用 Node.js 内置模块，重复运行产生相同 PNG 字节。完整
资源包括 108dp vector 前景、adaptive/round icon XML，以及 `mdpi` 到 `xxxhdpi` 的桌面、圆形和前景 PNG。

`prepare-build.sh` 每次从干净的 Hentai-Park 子模块开始重建：

1. 复制 Hentai-Park 完整 Android 依赖树到 `.build/hentai-park`。
2. 只从 video-downloader 复制 Java 壳（`MainActivity.java`、`MotionPhoto.java`）和非图标资源
   （strings、themes、values-night、xml 等），明确排除其 `assets/`、`mipmap*` 与 `values/colors.xml`。
3. 按文件名顺序应用 `src/patches/*.patch`；任一补丁失败都以非零状态退出。
4. 叠加 `src/shell/assets/` 与 `src/shell/res/`，并断言集成树页面与图标逐字节来自 `src/shell/`、没有
   video-downloader 的 H5 文件或图标残留。

`src/shell/tools/` 只用于维护图标，不会复制进 APK。集成改动集中在以下补丁：

- `0001`：应用标签仍为 `Video Downloader`；桌面与圆角图标改用自有资源；壳 Activity 成为唯一 LAUNCHER 并设置
  `clearTaskOnLaunch`；Hentai-Park MainActivity 不再导出；FileProvider authorities 使用 Android 要求的分号，
  为 `${applicationId}.updates;${applicationId}.files`，同时保留 `${applicationId}.exports`；保留外部文件路径
  与壳下载所需的明文连接配置。
- `0002`：保留 `appassets.androidplatform.net` 域名守卫，增加 `openHentai()` 原生桥并注入 `mask.js`。
- `0003`：保持 `applicationId = "com.galaxy.downloader"`，用 `maskVersionName`/`maskVersionCode` 注入版本；
  无条件把打包 ABI 限制在 `parkAbis`（默认三套），产出单个 universal APK。
- `0004`：把 Hentai-Park 的更新源改到本仓库，并只接受 `Video Downloader.apk`。
- `0005`：让插件兼容性对比内嵌 Hentai-Park 版本，避免外壳发布号小于插件 `minAppVersion` 时误拒插件。

### 持续同步上游

两个上游仍固定为子模块提交。[`upstream-sync.yml`](.github/workflows/upstream-sync.yml) 每周一 03:17 UTC 和
手动触发时更新两个子模块；没有变化直接结束，有变化则提交到 `chore/upstream-sync` 并创建或更新 PR，不自动合并。

video-downloader 子模块指针会随工作流更新，但准备脚本只消费白名单中的 Java 壳、非图标壳资源；其 H5 页面、
脚本、图片与图标变化不会进入本 APK。实际需要评审的联动范围是 video-downloader Java 壳与非图标资源，以及
Hentai-Park Android 客户端与 patches 的兼容性。补丁冲突显式失败，适配流程见
[docs/RELEASE.md](docs/RELEASE.md)。

## 自动更新

自动更新复用 Hentai-Park 原有的 Android 更新界面和校验链，检查地址为：

```text
https://api.github.com/repos/Gitleonan/hentai-mask/releases/latest
```

- 进入 Hentai-Park 后，首页按“启动时检查软件更新”设置检查；也可在“我的 → 关于”关闭启动检查或点击
  “检查软件更新”手动检查。
- 只识别本仓库的非草稿、非预发布 GitHub Release，以及名称严格为 `Video Downloader.apk` 的唯一资产。
  更新器按 semver 解析标签；本仓库的正式发布流程只创建 `vX.Y.Z` 标签。
- 下载前核对资产 URL、大小与 Release API 给出的 SHA-256 digest；下载后再次核对长度和 SHA-256。
- 调起安装前检查包名仍为 `com.galaxy.downloader`、`versionName` 与 Release 一致、`versionCode` 严格高于已安装
  版本，且签名证书集合与当前应用一致。通过后才交给系统安装器，最终安装由用户确认。

因此发布版本必须让 `versionCode` 递增并使用同一发布密钥。仓库必须保持公开，客户端才能匿名访问 Release
API 和下载资产。

## 发版与 Secrets

推送 `vX.Y.Z` 标签会触发 [`release.yml`](.github/workflows/release.yml)，自动准备集成树、运行无 Android SDK
自测、编译并签名 universal APK、校验产物并创建/更新 GitHub Release：

- 标签匹配 `vX.Y.Z`；`X` 为非负整数，`Y`、`Z` 为 `0`–`99` 且不能有前导零。
- `versionName = X.Y.Z`。
- `versionCode = X * 10000 + Y * 100 + Z`。
- 发布资产名固定为 `Video Downloader.apk`，应用标签为 `Video Downloader`，包名为 `com.galaxy.downloader`。

流水线会校验 v2/v3 签名、应用标签、包名、版本、`native-code` 恰好是
`arm64-v8a / armeabi-v7a / x86_64` 三套 ABI，并上传构建工件。构建 job 只读取源码并在签名步骤注入 Secrets；
发布 job 使用独立的 `contents: write` 权限且不接触签名材料。签名临时文件在任务结束时无条件清理。

仓库需配置四个 Actions Secrets，名称不可更改：

| Secret | 内容 |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | PKCS12 发布密钥文件的 Base64 编码 |
| `ANDROID_KEYSTORE_PASSWORD` | keystore 口令 |
| `ANDROID_KEY_ALIAS` | 发布密钥别名 |
| `ANDROID_KEY_PASSWORD` | 密钥口令 |

生成、备份、配置 Secrets、手动构建验证、标签发布和故障处理见
[docs/RELEASE.md](docs/RELEASE.md)。密钥文件与口令不得进入 Git。

## 本地验证与构建

无需 Android SDK 的准备与页面/构建树自测：

```bash
git submodule update --init --recursive
bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

自测覆盖页面纯逻辑与伪 DOM 交互、面具触发、静态资源离线自包含、图标尺寸与生成确定性、构建树来源、FileProvider 分号
authorities、唯一 LAUNCHER、更新地址、ABI 过滤和补丁失败退出。更多说明见 [`tests/README.md`](tests/README.md)。

修改图标时，先在 `src/shell/tools/generate-icons.mjs` 调整图形/配色，再运行：

```bash
node src/shell/tools/generate-icons.mjs
```

脚本只使用 Node.js 内置模块，会将 15 个确定性 PNG 写回 `src/shell/res/`。干净的 release 构建直接使用已提交
的生成结果，不要求 CI 重新生成；若修改图标，需同时提交脚本和生成后的资源。

完整构建需要 Linux、macOS 或 WSL 上的以下工具链：

| 工具 | 要求 |
| --- | --- |
| Java / Gradle | JDK 17、Gradle 9.3.1 |
| Android SDK | `platforms;android-36`、`build-tools;36.0.0`、`platform-tools`、NDK `28.2.13676358` |
| Rust | stable，加装 `aarch64-linux-android`、`armv7-linux-androideabi`、`x86_64-linux-android` |
| Node.js / pnpm | `.nvmrc` 指定的 Node（当前为 24.22.3）、pnpm 10.33.2 |
| 其他 | Python 3、Git、rsync、Bash |

准备构建树、安装 Web 依赖并生成签名配置：

```bash
git submodule update --init --recursive
bash src/scripts/prepare-build.sh
(cd .build/hentai-park && pnpm --dir clients/web install --frozen-lockfile)
```

正式 release 构建读取被 Git 忽略的 `.build/hentai-park/android/key.properties`，格式和密钥生成步骤见
[docs/RELEASE.md](docs/RELEASE.md)。不要把真实口令写入仓库。

```bash
gradle -p .build/hentai-park/clients/android :app:assembleRelease \
  -PmaskVersionName=0.1.0 -PmaskVersionCode=100 \
  --max-workers=2 --no-daemon
```

产物位于
`.build/hentai-park/clients/android/app/build/outputs/apk/release/app-release.apk`，发布时复制并重命名为
`dist/Video Downloader.apk`。`.build/`、`dist/`、`key.properties` 和常见密钥扩展名均已被 `.gitignore` 排除。

## 许可与署名

本项目以 **GNU Affero General Public License v3.0（AGPL-3.0-only）** 发布。`src/shell/assets/` 中的 H5 页面、
样式与脚本，`src/shell/res/` 中的 logo/启动图标，以及 `src/shell/tools/generate-icons.mjs` 均为本项目原创，
可在遵守 AGPL-3.0 的条件下再分发和修改。每个公开标签都固定两个子模块提交，仓库同时提供补丁、overlay 与
重建脚本，足以从标签重建对应源码。

- **Hentai-Park**：Android 客户端与核心来自
  [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park)，按其 AGPL-3.0 许可使用。完整文本在
  [`src/upstream/hentai-park/LICENSE`](src/upstream/hentai-park/LICENSE)，第三方声明在
  [`src/upstream/hentai-park/docs/licenses/`](src/upstream/hentai-park/docs/licenses/README.md)；Android 构建任务
  会把许可文本继续打包到 APK 的 `assets/licenses/`。
- **Video Downloader 外壳**：Java 壳代码与非图标壳资源沿用
  [Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader) 并保留作者署名。本项目不复制其
  H5 页面、样式、脚本、图片、内联标志或启动图标；这些位置全部由 `src/shell/` 的原创资源覆盖。
- **解析服务**：`https://downloader-api.bhwa233.com/api/parse?url=` 是运行时调用的第三方服务，不包含在本仓库
  或 APK 中，也不属于本项目的源码交付。

详细来源、固定提交、修改摘要和第三方许可位置见 [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md)。完整 AGPL 条款以
根 [`LICENSE`](LICENSE) 为准。

## 范围与已知边界

- 仅构建 Android APK；Hentai-Park 的 Windows、Apple、Linux、Web 客户端及其流水线不在范围内。
- Hentai-Park 内部品牌与界面不改名；只替换外壳名称、图标、APK 文件名和启动入口。
- 解析依赖第三方 API；它不返回结果、限流或不可达时不会回退到站点直抓。新页面也不包含小红书笔记页直抓、
  离屏 WebView 水合、实况队列 ETA、HLS 分片合并或断点续传等平台特化能力。
- `video-downloader` 子模块仍会被上游同步工作流更新，但准备脚本只白名单使用 Java 壳与非图标资源；上游
  H5/图标变化不会进入发布包，自有页面只由本仓库 `src/shell/` 维护。
- 自动自测不运行 Android SDK，也不包含真机 UI 自动化。冷启动复位、返回键回壳、面具点击/回车、真实下载和
  应用内安装更新仍需在 Android 真机或模拟器上人工确认。
- 本项目不通过应用商店或备案分发，不承诺通过各厂商的侧载合规提示。

## 18+ 与免责声明

**本应用包含面向成年人的内容聚合入口，仅限年满 18 周岁且在当地法律允许范围内的人使用。**
Hentai-Park 及其站点插件只提供客户端检索与访问能力，不托管原站内容；内容版权、访问权限和传播责任仍由
原站与使用者承担。请勿使用本应用获取、传播或存储违法内容，也不要分享账号、Cookie、Token、签名链接或
备份文件。

解析服务由第三方运行，其可用性与数据处理不由本项目保证。软件按“现状”提供，不附带任何明示或默示担保。
维护者不对因使用、无法使用、第三方站点或 API 变化、数据丢失或违反当地法律造成的损失负责。
AGPL-3.0 的完整条款以根 [`LICENSE`](LICENSE) 为准。
