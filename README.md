<p align="center">
  <img src="docs/images/banner.png" alt="hentai-mask — 给 hentai 戴上面具" width="100%">
</p>

> **给 hentai 戴上面具。**

一层看起来很正常的 **Video Downloader**，输入框里敲 `hentai` 才会露出真身 —— 藏在同一个 Android APK 里的 **Hentai-Park**。

---

## 这是什么

- 打开应用，看到的是一个普通的视频下载器：粘贴链接，解析并保存视频、音频或图集。
- 在输入框输入 **`hentai`**（不区分大小写，忽略首尾空格）并点击「解析」或按回车，外层界面会像瓷壳一样碎裂、卸下「面具」，然后跳转到 Hentai-Park。
- 从 Hentai-Park 返回时，碎裂的瓷壳会反向合拢、自动「戴回面具」；进程结束或重新打开应用，依然先看到下载器外壳。
- 只有一个 APK：没有第二个图标，也没有插件；应用名和图标是下载器自己的样子，发布文件名带版本号（`Video.Downloader-vX.Y.Z.apk`）。
- 只发布 **Android** 版本；进入 Hentai-Park 后，里面就是原汁原味的 HentaiPark，界面和功能不做改动。

> 仅供成年人在当地法律允许的范围内使用，详见文末说明。

## 功能

### 外壳：Video Downloader

- 识别并解析抖音、小红书、哔哩哔哩、YouTube、X、Instagram 等链接，也支持直接粘贴分享文案。
- 视频 / 音频预览、下载、提取音频；图文笔记支持逐张或全部下载，支持实况图。
- 下载任务进度、取消与继续，解析历史，浅色 / 深色主题，剪贴板读取，打开下载目录。
- 完整复用作者自有项目 Gitleonan/video-downloader 的原页面、logo 与启动图标，原有功能全部保留（含小红书笔记页直抓、实况图、任务岛等）。
- 自动检查更新：外壳「我的」页提供“检查更新”，启动时静默检测并在发现新版时提示下载安装；Hentai-Park 内部也保留自己的软件更新入口。两边检测同一个合并 Release，更新一次即同时升级外壳与里层。

### 里层：Hentai-Park

- 完整保留 Hentai-Park Android 客户端：跨站检索、阅读与观看、收藏追更、离线下载、站点插件、翻译、备份等。
- 内置软件更新（启动时检查、设置中手动检查与下载安装），更新源与外壳一致。
- 内部名称、界面、图标和数据与上游一致。

## 自动更新机制

- **两个入口、同一个包**：外壳「我的 → 检查更新」和 Hentai-Park 内置的软件更新都会检查本仓库最新 Release。
  两个应用编译在同一个 APK 中，更新会一次性升级外壳和里层，不会分别安装各自上游的 APK。
- **外壳检查**：启动后自动静默检测（6 小时内复用本地缓存，手动点击不受限），发现新版本会弹出提示；也可以
  在「我的」页点击「检查更新」。浏览器预览等无原生桥环境不显示入口。
- **Hentai-Park 检查**：保留客户端的启动自动检查与手动检查，更新源同样指向本仓库 Release。
- **下载与安装**：只接受带版本号的资产 `Video.Downloader-vX.Y.Z.apk`；校验 URL、大小、SHA-256、包名、
  versionName/versionCode 与签名一致后，再调起系统安装器完成升级。
- **更新说明**：Release 正文固定为纯文本 `修复了一些问题。`，不使用 Markdown，更新弹窗按纯文本显示。
- **自动跟随上游**：`.github/workflows/upstream-sync.yml` 每 30 分钟检查 Hentai-Park 与 video-downloader 的
  新 Release；发现新 Release 后自动切换子模块、跑测试、把 patch 版本 +1（如 v0.4.0 → v0.4.1）、打标签并触发
  构建发布。测试失败时保留 `chore/upstream-sync` PR 供人工适配，不会发布有问题的包。
- **版本化资产**：每次发布的 APK 文件名带版本号，例如 `Video.Downloader-v0.4.0.apk`；Release 标题和 APK 内的
  versionName/versionCode 同步带版本号。
- **首次迁移**：≤ v0.3.1 的旧版本仍按旧资产名 `Video.Downloader.apk` 查找更新，升级到首个版本化资产版本
  （v0.4.0）需要手动安装一次；之后的版本可由应用内自动更新。

## 来源与致谢

没有这两个上游项目，就没有这个应用，诚挚感谢原作者与贡献者：

| 项目 | 本项目用到的部分 | 许可 |
| --- | --- | --- |
| [twobirdsfly/Hentai-Park](https://github.com/twobirdsfly/Hentai-Park) | 完整的 Android 客户端、Rust 核心与站点插件 | AGPL-3.0 |
| [Gitleonan/video-downloader](https://github.com/Gitleonan/video-downloader) | 完整 H5 页面、logo/启动图标、Java WebView 壳、下载管线与壳资源（作者自有项目，直接复用） | 见 [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md) |

外壳完整复用作者自有项目 video-downloader 的原页面、样式、脚本、logo 与启动图标，仅在原页面上注入面具转场叠加层
（`src/shell/assets/`）；解析能力调用第三方公开服务 `https://downloader-api.bhwa233.com`（仅运行时请求，不随 APK 分发）。
详细的来源、固定提交、修改内容与许可说明见 [docs/ATTRIBUTION.md](docs/ATTRIBUTION.md)。

## 本地启动

先拉取代码（包含子模块）：

```bash
git clone --recurse-submodules https://github.com/Gitleonan/hentai-mask.git
cd hentai-mask
```

### 只看外壳页面（浏览器预览）

```bash
bash src/scripts/prepare-build.sh
python3 -m http.server 8123 -d .build/hentai-park/clients/android/app/src/main/assets
```

打开 <http://localhost:8123> 即可预览原 Video Downloader 页面与转场。浏览器里没有原生桥，因此无法保存文件或跳转
Hentai-Park；完整能力需要安装 APK。

### 构建 APK

需要 Linux / macOS / WSL 环境，以及以下工具：

- JDK 17、Gradle 9.3.1
- Android SDK：`platforms;android-36`、`build-tools;36.0.0`、`platform-tools`、NDK `28.2.13676358`
- Rust stable，并安装 `aarch64-linux-android`、`armv7-linux-androideabi`、`x86_64-linux-android`
- Node.js 24.22.3、pnpm 10.33.2、Python 3、Git、rsync、Bash

```bash
# 1. 准备集成构建树（从子模块复制并应用补丁）
bash src/scripts/prepare-build.sh

# 2. 安装 Web 依赖
(cd .build/hentai-park && pnpm --dir clients/web install --frozen-lockfile)

# 3. 编译 Release APK
gradle -p .build/hentai-park/clients/android :app:assembleRelease \
  -PmaskVersionName=0.1.0 -PmaskVersionCode=100 \
  --max-workers=2 --no-daemon
```

产物在 `.build/hentai-park/clients/android/app/build/outputs/apk/release/app-release.apk`。

未配置签名时会得到未签名包；正式签名读取 `.build/hentai-park/android/key.properties`，格式与密钥生成步骤见
[docs/RELEASE.md](docs/RELEASE.md)。修改代码后可先跑无 SDK 自测：

```bash
bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

### 发版

平时不需要手动跟上游或打标签：`upstream-sync.yml` 每 30 分钟检查 Hentai-Park 与 video-downloader 的新
Release，自动切换子模块、跑测试、把版本号 patch +1 并触发构建发布。发布说明固定为纯文本「修复了一些问题。」。

也可以手动推送形如 `vX.Y.Z` 的标签：

```bash
git tag -a v0.4.0 -m "Video Downloader v0.4.0"
git push origin v0.4.0
```

GitHub Actions 会自动构建、签名、校验 APK，并把 `Video.Downloader-vX.Y.Z.apk`（例如
`Video.Downloader-v0.4.0.apk`）发布到 Release。应用内更新会检查本仓库的最新 Release；仓库保持公开、并配置好
四个签名 Secrets 才能正常使用，详见 [docs/RELEASE.md](docs/RELEASE.md)。

## 给 AI 协作者的项目速览

让 AI 快速接手本项目时，优先读这一节，再按需查看 [`docs/ATTRIBUTION.md`](docs/ATTRIBUTION.md) 与
[`docs/RELEASE.md`](docs/RELEASE.md)。

**项目目标**

- 单 Android APK：外壳（Video Downloader）+ 里层（Hentai-Park）。
- 唯一入口是 `com.galaxy.downloader.MainActivity`；`clearTaskOnLaunch` 保证重新打开先回到外壳。
- 原页面与图标：直接复用 `src/upstream/video-downloader` 的 `app/src/main/assets/` 和 `res/`，由补丁 `0006`
  仅向 `index.html` 注入转场遮罩与脚本引用；不复制或重写其页面逻辑。
- 自动更新：`src/shell/assets/js/shell-update.js` 在「我的」页注入检查更新入口并自动检测本仓库 Release，
  校验 `Video.Downloader-vX.Y.Z.apk` 的版本化文件名、SHA-256、大小后由 `AppBridge.downloadUpdate()` 下载、校验签名并拉起系统安装器；
  Hentai-Park 的 Rust 更新链同样指向本仓库 Release（补丁 `0004`）。单个 APK 只有一个版本，两个入口更新的是同一个包。
- 面具触发：`src/shell/assets/js/mask.js` 拦截输入框严格等于 `hentai` 的点击/回车，先收键盘并等待视口恢复，
  再由 `js/transition.js` 播放全屏瓷壳碎裂转场（`window.MaskTransition`），结束后调用原生桥 `openHentai()`；
  原生桥、`hideKeyboard()` 与返回钩子 `window.__maskReturn` 在 `src/patches/0002-shell-mask-bridge.patch` 中注入。
- 口令隐匿：原页面输入 `hentai` 不显示任何识别标签；面具叠加层不向页面添加可见提示。
- 版本与 Release：标签 `vX.Y.Z` → `versionName=X.Y.Z`、`versionCode=X*10000+Y*100+Z`；资产固定为
  `Video.Downloader-vX.Y.Z.apk`；应用内更新源指向本仓库 Releases（补丁 `0004`）。
- 自动跟随上游：`upstream-sync.yml` 每 30 分钟检查两个上游的新 Release，自动更新子模块、跑自测、patch 版本 +1
  并发布；发布说明固定为「修复了一些问题。」；测试失败时保留 `chore/upstream-sync` PR 不发布。

**目录地图**

| 路径 | 作用 |
| --- | --- |
| `src/shell/assets/` | 叠加层（面具转场 `css/mask.css`、`js/mask.js`、`js/transition.js`；检查更新 `css/shell-update.css`、`js/shell-update.js`）；原页面与图标由子模块提供 |
| `src/patches/` | 对上游构建树的最小补丁，`0001`–`0007` 按文件名顺序应用 |
| `src/scripts/prepare-build.sh` | 从两个子模块重建 `.build/hentai-park` 集成树，并做关键断言 |
| `src/upstream/` | 两个上游 git submodule，只读，不要直接修改 |
| `tests/` | 无 Android SDK 的纯 Node 自测（面具触发、转场状态机、外壳更新、原页面与图标复用、构建树结构、准备脚本） |
| `.github/workflows/` | `release.yml` 标签发布 / 手动构建验证；`upstream-sync.yml` 自动跟随上游 Release、递增版本并触发发布 |
| `docs/` | 署名许可与发布维护手册 |

**改动约定**

- 原页面、logo 与启动图标来自 `src/upstream/video-downloader`，由 `prepare-build.sh` 原样复制并随上游同步更新；需要注入内容时改 `src/patches/0006-shell-page-overlay.patch`。
- 面具触发、转场与外壳检查更新只改 `src/shell/assets/`。
- 需要改 Hentai-Park 行为时，新增或修改 `src/patches/` 里的补丁，不要改 `src/upstream/` 子模块。
- 页面不得出现会暴露口令的可见标签，转场在输入法收起后必须覆盖全屏。
- 不提交密钥、`key.properties`、`.build/`、`dist/` 与 `.agents/`。
- 每次改动后运行：`rm -rf .build && bash src/scripts/prepare-build.sh && node --test tests/*.test.mjs`。
- 本机没有 Android SDK 时不需要尝试完整编译，推送后可用 `release.yml` 的 `workflow_dispatch`（输入 `version`）做构建验证。
- 推荐给 AI 的一句话：**「先读 README 的『给 AI 协作者的项目速览』和 docs/RELEASE.md，不修改 src/upstream，改完跑 prepare-build.sh 与 tests。」**

## 许可与声明

- 本项目以 **AGPL-3.0-only** 发布，完整条款见 [`LICENSE`](LICENSE)。Hentai-Park 上游同样采用 AGPL-3.0，其版权与
  第三方声明保留在 `src/upstream/hentai-park/`，并打包进 APK。
- 本项目不托管任何内容；Hentai-Park 与解析服务均由第三方提供，可用性、内容与数据处理不由本项目保证。
- **18+**：应用包含面向成年人的内容入口，仅限年满 18 周岁且在当地法律允许的范围内使用。请勿用于违法用途或
  传播侵权内容；软件按“现状”提供，不附带任何担保。

---

**PS：我有一个朋友想要这么个软件，我才开发的。**
