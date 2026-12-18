# 发布与上游同步维护手册

本手册面向 hentai-mask 维护者，说明发布密钥、GitHub Secrets、标签发版、手动构建验证和上游同步流程。
所有涉及 GitHub 写入、标签或 Release 的操作都应在确认目标仓库与版本后执行。

## 固定约定

- 仓库：`Gitleonan/hentai-mask`
- 包名：`com.galaxy.downloader`
- 桌面标签：`Video Downloader`
- Release 资产：`Video.Downloader.apk`（GitHub Release 会把文件名中的空格规范化为点，应用内更新按这个名称匹配）
- 标签：`vX.Y.Z`，`Y`、`Z` 为 `0`–`99`，不能有前导零
- `versionName`：`X.Y.Z`
- `versionCode`：`X * 10000 + Y * 100 + Z`
- 发布 APK：单个 universal APK，包含 `arm64-v8a`、`armeabi-v7a`、`x86_64`

发布必须从同一签名密钥覆盖升级旧版本。`versionName` 可以用于展示，但 Android 安装器最终要求新
`versionCode` 严格大于已安装版本，应用内更新也会在调起系统安装器前再次校验。不要发布版本号回退的正式版。

## 一次性配置发布密钥

### 1. 在仓库外生成 PKCS12 密钥

使用 JDK 17 自带的 `keytool`。把文件放在仓库目录之外，并把目录权限限制为当前用户。下面的命令通过交互式
提示输入口令和证书主题，不要把真实口令写进脚本或命令历史。

```bash
umask 077
mkdir -p "$HOME/.config/hentai-mask-release"
keytool -genkeypair -v \
  -keystore "$HOME/.config/hentai-mask-release/release.p12" \
  -storetype PKCS12 \
  -alias hentai-mask \
  -keyalg RSA -keysize 4096 -validity 10000
```

记录生成的 keystore 口令、密钥别名与密钥口令。PKCS12 通常要求 key password 与 store password 相同；
如果所用工具支持不同口令，则分别保存实际值。检查条目时仍使用交互式输入：

```bash
keytool -list -v -storetype PKCS12 \
  -keystore "$HOME/.config/hentai-mask-release/release.p12" \
  -alias hentai-mask
```

### 2. 离线备份

GitHub Actions Secrets 写入后不能重新读回明文，因此必须先做好离线备份：

- 备份 `release.p12` 本身，并记录校验和以检查损坏。
- 使用独立的密码管理器或离线方式保存 `storePassword`、`keyAlias`、`keyPassword`。
- 不要把 keystore、口令、Base64 文本或 `.env` 放进仓库、Issue、PR、聊天记录或普通网盘同步目录。
- 丢失私钥后无法再为既有用户覆盖升级；更换私钥必须让用户卸载旧版，原应用数据也会被系统清除。

### 3. 配置四个 Actions Secrets

仓库必须已公开或至少已配置好 Actions。使用具备仓库 Secrets 写权限的账户，先确认当前登录：

```bash
gh auth status
gh repo view Gitleonan/hentai-mask
```

上传 Base64 时直接走管道，不把编码值打印到终端。`tr` 会去掉不同平台产生的换行：

```bash
base64 < "$HOME/.config/hentai-mask-release/release.p12" \
  | tr -d '\r\n' \
  | gh secret set ANDROID_KEYSTORE_BASE64 --repo Gitleonan/hentai-mask
```

另外三个值通过交互式提示设置，不要把口令作为 `--body` 参数写入 shell 历史：

```bash
gh secret set ANDROID_KEYSTORE_PASSWORD --repo Gitleonan/hentai-mask
gh secret set ANDROID_KEY_ALIAS --repo Gitleonan/hentai-mask
gh secret set ANDROID_KEY_PASSWORD --repo Gitleonan/hentai-mask
```

确认四个名称都存在，且仓库没有误提交任何密钥文件：

```bash
gh secret list --repo Gitleonan/hentai-mask
git status --short
```

`.gitignore` 已排除 `.build/`、`dist/`、`key.properties`、`*.jks`、`*.keystore` 和 `*.p12`，但这只是防线，
提交前仍应检查暂存区。发布工作流只把 Secrets 注入签名配置步骤，并把密钥解码到被忽略的
`.build/signing/release.jks`；构建结束时会删除该目录和生成的 `key.properties`。

## 发布前检查

在切出发布标签前，确认工作区和目标提交：

```bash
git fetch origin --tags
git switch main
git pull --ff-only
git submodule status
node src/shell/tools/generate-icons.mjs
git diff --exit-code -- src/shell/res
bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

图标生成脚本不依赖第三方包，并用固定坐标与配色输出确定性 PNG。在干净工作区重跑后必须没有 diff，证明
`src/shell/res/` 中提交的图标与维护脚本一致。未修改图标时该步骤仅用于发布前一致性校验。

还应在真实 Android 设备上确认：

- 从桌面启动只看得到 Video Downloader 入口，并显示原创 H5 页面和自有图标。
- 静态页面无外链字体、CDN 或图片；普通链接使用第三方解析 API 工作，解析后的远程封面、图集与媒体可预览
  或下载，任务岛、历史、主题、剪贴板、打开目录与版本显示可用。
- 只有输入 `hentai`（含大小写与首尾空白变形）后点击或回车才播放瓷壳碎裂转场并进入 Hentai-Park；无原生桥的网页预览只提示；系统开启「减弱动效」时跳过动画直接进入。
- 在 Hentai-Park 按返回时反向播放「戴回面具」转场回到壳；结束进程后重新启动仍先进入壳。
- 应用显示应用名、图标和版本信息正确，更新检查能匿名访问公开仓库。

当前 CI 不运行真机 UI 自动化，以上交互需人工确认。

## 手动构建验证

[`release.yml`](../.github/workflows/release.yml) 的 `workflow_dispatch` 入口只做构建验证，不创建
Release。它仍会写入签名配置，因此四个 Secrets 必须已经齐全：

```bash
gh workflow run release.yml \
  --repo Gitleonan/hentai-mask \
  --ref main \
  -f version=0.1.0
```

`version` 可以写成 `0.1.0` 或 `v0.1.0`，但格式必须符合 `X.Y.Z`。查看运行：

```bash
gh run list --repo Gitleonan/hentai-mask --workflow release.yml --limit 5
gh run watch <run-id> --repo Gitleonan/hentai-mask
```

成功后下载 `video-downloader-apk` 工件进行人工检查。手动运行不会进入 `publish` job，也不会改变
`releases/latest`。失败时先用 `gh run view <run-id> --repo Gitleonan/hentai-mask --log-failed`
定位，不要带病打正式标签。

流水线会验证：

- `prepare-build.sh` 是否能在当前子模块提交上无冲突应用全部补丁，并确认 H5/图标完全来自 `src/shell/`、
  video-downloader 的 assets 与图标未进入集成树、FileProvider authorities 使用分号。
- `node --test tests/*.test.mjs` 的页面逻辑、交互、图标、原创性、构建树与准备脚本自测是否全部通过。
- Gradle 是否生成签名后的 universal APK。
- `apksigner` 是否显示 v2/v3 签名验证成功。
- `aapt` badging 中的标签、包名、版本、`versionCode` 是否正确，并确认 `native-code` 集合恰好是
  `arm64-v8a`、`armeabi-v7a` 与 `x86_64`。

## 打标签发布

只在一个已通过自测和手动构建验证的提交上创建版本标签：

```bash
git switch main
git pull --ff-only
git rev-parse HEAD
git tag -a v0.1.0 -m "Video Downloader v0.1.0"
git push origin v0.1.0
```

版本号和 `versionCode` 必须递增。不要移动或覆盖已经发布过的标签；同一标签上的流水线重跑会重新构建并
更新该标签对应的 Release 资产，但版本号本身不会变化。如果发现功能错误，修复后发布更高的 `X.Y.Z`。

[`release.yml`](../.github/workflows/release.yml) 将按以下顺序工作：

1. `build` 校验标签，安装固定版本的 Node、Java、Gradle、Rust 目标和 Android SDK。
2. 运行 `prepare-build.sh` 与 `node --test tests/*.test.mjs`，再用四个 Secrets 生成临时签名配置。
3. 安装 Web 依赖并执行 Android `:app:assembleRelease`。
4. 把 APK 复制为 `dist/Video.Downloader.apk`，运行 `apksigner` 与 badging 校验，上传 7 天有效的构建工件。
5. 无条件清理签名材料和 `key.properties`。
6. 仅在标签事件运行 `publish`：用独立、无 Secrets 的 `contents: write` 任务创建或更新 GitHub Release 并上传唯一 APK 资产。

发布完成后核对：

```bash
gh release view v0.1.0 \
  --repo Gitleonan/hentai-mask \
  --json tagName,isDraft,isPrerelease,assets,url
```

从公开网络、不携带令牌访问 Release API，确认标签和资产可匿名读取：

```bash
curl -fsSL https://api.github.com/repos/Gitleonan/hentai-mask/releases/latest
```

响应中应包含正式标签与名为 `Video.Downloader.apk` 的资产。再下载一次做独立校验：

```bash
release_dir="$(mktemp -d)"
gh release download v0.1.0 \
  --repo Gitleonan/hentai-mask \
  --pattern "Video.Downloader.apk" \
  --dir "$release_dir"

build_tools="$ANDROID_HOME/build-tools/36.0.0"
"$build_tools/apksigner" verify --verbose --print-certs \
  "$release_dir/Video.Downloader.apk"
"$build_tools/aapt" dump badging \
  "$release_dir/Video.Downloader.apk" | sed -n '1,20p'
```

预期标签为 `Video Downloader`，包名为 `com.galaxy.downloader`，版本与标签一致，`native-code` 恰好列出
`arm64-v8a`、`armeabi-v7a` 和 `x86_64`，不含其它 ABI。在 Android 真机安装上一正式版后，再确认应用内
下载、摘要校验、签名一致性和系统安装确认流程；该项目前是发布后人工验收项。

## 上游同步

[`upstream-sync.yml`](../.github/workflows/upstream-sync.yml) 每周一 03:17 UTC 自动运行，也可手动运行：

```bash
gh workflow run upstream-sync.yml \
  --repo Gitleonan/hentai-mask \
  --ref main
gh run list --repo Gitleonan/hentai-mask --workflow upstream-sync.yml --limit 5
```

工作流执行 `git submodule update --init --remote`，把 `src/upstream/hentai-park` 与
`src/upstream/video-downloader` 更新到各自远程默认分支的最新提交。无变化时正常结束；有变化时把
gitlink 更新提交到 `chore/upstream-sync` 并创建或更新 PR。已有开放 PR 时，工作流会强制更新同一分支，
不会自动合并或发布。

video-downloader 子模块指针会随工作流更新，但就 APK 内容而言，`prepare-build.sh` 只消费白名单中的 Java
壳与非图标资源；其 `assets/`、H5 脚本、图片、logo 与 `mipmap*` 图标不会被复制。上游 H5/图标变化既不会
覆盖 `src/shell/`，也不应被手工搬入本仓库。实际需要审查的联动范围是 video-downloader Java 壳与
非图标资源，以及 Hentai-Park Android 客户端、核心与补丁兼容性。

### 审核上游同步 PR

1. 检查两个子模块的新旧提交与上游差异。video-downloader 只看 Java 壳与白名单非图标资源，确认上游 H5 与
   图标没有被复制进本项目；Hentai-Park 重点看 AndroidManifest、Activity、WebView 桥、构建配置、Rust
   更新逻辑、下载/插件接口与许可声明。
2. 在 PR 分支上运行无 SDK 自测：

   ```bash
   gh pr checkout <pr-number> --repo Gitleonan/hentai-mask
   git submodule update --init --recursive
   bash src/scripts/prepare-build.sh
   node --test tests/*.test.mjs
   ```

3. 若 `prepare-build.sh` 报告“补丁应用失败”，按下一节适配，而不是绕过失败。
4. 用 PR 分支触发只构建验证：

   ```bash
   gh workflow run release.yml \
     --repo Gitleonan/hentai-mask \
     --ref chore/upstream-sync \
     -f version=0.1.0
   ```

5. 构建成功后，在真机人工检查面具触发、冷启动复位、返回键、下载和更新相关页面，再合并 PR。

同步 PR 合并本身不会发版。如需把上游更新交付给用户，应使用新的递增版本标签单独发布，并让 README、
`ATTRIBUTION.md` 中的固定提交说明重新核对。

## 自有 H5 与图标维护

页面、视觉资源和脚本都由本项目独立维护：

- `src/shell/assets/`：HTML、CSS、`core.js`、`app.js` 与 `mask.js`。页面不得引用外链字体、CDN、静态
  图片或第三方脚本；离线自包含只指随 APK 的静态资源，发起解析和加载结果中的远程封面/图集/音视频仍需联网。
- `src/shell/res/`：vector 前景、adaptive/round icon XML、壳配色，以及 mdpi 到 xxxhdpi 的 PNG。不得用
  video-downloader 的 assets/mipmap 资源覆盖。
- `src/shell/tools/generate-icons.mjs`：使用 Node.js 内置模块生成全部密度 PNG。修改图形或配色时，同时修改
  vector/adaptive 资源与生成脚本，运行 `node src/shell/tools/generate-icons.mjs`，并提交 PNG 的新结果。
  `tests/shell-page.test.mjs` 会检查尺寸、完整性、无外链资源和重复生成的字节一致性。

解析服务地址集中在 `src/shell/assets/js/core.js` 的 `API_BASE`：

```text
https://downloader-api.bhwa233.com/api/parse?url=
```

它是第三方运行时 API，不在本仓库或 APK 内分发。若要替换地址或调整响应适配，需同步更新 `core.js`、
`tests/core.test.mjs`、`tests/app.test.mjs` 与 README/ATTRIBUTION 中的说明。不得在页面中写入解析服务
密钥，也不得把 API 不可用时的失败伪装成解析结果。

修改页面时还必须保持以下边界：

- 新页面保留 `#link-input`、`#btn-parse`，并让 `mask.js` 在捕获阶段继续拦截 `hentai`。
- 不恢复小红书笔记页直抓、离屏 WebView 水合、实况队列 ETA、HLS 分片合并等已移出范围的特化兜底。
- 不接入新的外链静态资源；Hentai-Park 的通知图标 `drawable/ic_launcher_fg` 不被自有桌面图标覆盖。
- 集成后桌面图标必须仍由 `src/shell/res/` 提供，`mipmap-anydpi-v26/ic_launcher.xml` 与
  `ic_launcher_round.xml` 引用有效。

## 补丁冲突与适配

`prepare-build.sh` 每次都先删除 `.build/hentai-park`，再从子模块重建，所以手工修改生成目录不会保存。
它只把 video-downloader 的 Java 壳与非图标资源复制到集成树，随后应用 `src/patches/` 并叠加
`src/shell/assets/`、`src/shell/res/`。补丁失效时必须修改 `src/patches/` 或 `src/shell/`：

1. 记录失败的补丁名，例如 `0003-build-config.patch`。`git apply` 会在无法完整应用时让脚本非零退出，不要
   添加容忍失败的选项。
2. 以该补丁应用前的干净集成树为基线，只对目标文件做与新上游相容的最小修改。保留 `a/...`、`b/...`
   路径和统一 diff 格式，并保持补丁按编号顺序可独立应用。
3. 不得直接修改 `src/upstream/` 子模块工作区。所有可复现变更都必须落在主仓库的补丁或 overlay 中。
4. 如果新 upstream 改变了接口或目录，先更新补丁，再同步更新 `tests/` 中的结构断言，而不是删除关键断言。
5. 从空 `.build` 开始重复运行 `bash src/scripts/prepare-build.sh`，确认输出与第一次一致；随后运行
   `node --test tests/*.test.mjs` 和 PR 分支的 `release.yml` 手动构建。
6. 在 PR 说明中写清上游变化、补丁调整、仍保留的安全约束，以及哪些真机项目尚待确认。

适配时必须继续保留以下边界：

- 壳 Activity 是唯一 LAUNCHER；Hentai-Park MainActivity 不导出。
- `clearTaskOnLaunch` 与返回键语义不被改掉。
- 面具只在完整输入为 `hentai` 时触发，普通链接保持原解析。
- WebViewAssetLoader、`Appassets` 域名守卫、明文下载配置、下载目录分流、坏内容守卫与 FileProvider 打开链路不被删除。
- FileProvider authorities 必须保持分号分隔：单个 FileProvider 为
  `${applicationId}.updates;${applicationId}.files`，另保留 `${applicationId}.exports`，不得退回复合
  authority 使用的逗号写法。
- ABI 必须无条件用 `ndk { abiFilters += abis }` 限制到三目标；发布校验要求 APK 的 native ABI 集合精确相等。
- 更新检查仍指向本仓库公开 Releases，只接受 `Video.Downloader.apk`，并保留 semver、摘要、versionCode 与签名一致性校验。
- H5 页面、脚本与图标必须继续来自 `src/shell/`，不得重新复制 video-downloader 的 assets 或图标素材。
- Hentai-Park 内部界面品牌不替换；`LICENSE`、`docs/licenses/` 与 AGPL/署名声明不被移除。

## 清理与回退

本地构建后清理工作树内的签名配置与临时材料：

```bash
rm -f .build/hentai-park/android/key.properties
rm -rf .build/signing
git status --short
```

如果 keystore 放在仓库外，不要误删长期备份；只清理临时复制到 `.build/` 的版本。

若刚推送的标签构建失败且 Release 尚未创建，可修复流水线或构建问题后重跑同一提交/标签的工作流；若不可
避免地需要重建标签，应先确认没有客户端已把该 Release 当作最新版。已经发布的版本不要原地改签名或降低
`versionCode`，应发布更高的补丁版本。无法修复的 Release 应先评估自动更新行为，再决定撤下资产或发布
修复版，并保留审计记录。
