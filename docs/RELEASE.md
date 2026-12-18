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
bash src/scripts/prepare-build.sh
node --test tests/*.test.mjs
```

还应在真实 Android 设备上确认：

- 从桌面启动只看得到 Video Downloader 入口，首页与原 video-downloader 一致（原页面、logo 与启动图标），
  普通链接解析、小红书直抓/实况、任务岛、历史、主题、剪贴板、打开目录与版本显示可用。
- 输入 `hentai` 时页面不显示任何识别标签或入口提示；点击解析或回车后先收起键盘，再播放覆盖全屏的瓷壳碎裂
  转场（不出现半屏）。无原生桥的网页预览不跳转；系统开启「减弱动效」时跳过动画直接进入。
- 在 Hentai-Park 按返回时反向播放「戴回面具」转场回到壳；结束进程后重新启动仍先进入壳。
- 应用显示应用名、图标和版本信息正确；外壳「我的 → 检查更新」与 Hentai-Park「软件更新」都能匿名访问公开仓库，发现新版后完成下载、SHA-256/签名校验并拉起系统安装器。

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

- `prepare-build.sh` 是否能在当前子模块提交上无冲突应用全部补丁，并确认原页面/logo/图标与 video-downloader
  一致、面具叠加层只来自 `src/shell/assets/`、页面无口令提示标签、FileProvider authorities 使用分号。
- `node --test tests/*.test.mjs` 的面具触发与转场、外壳更新、原页面复用、构建树结构与准备脚本自测是否全部通过。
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

video-downloader 子模块指针会随工作流更新；`prepare-build.sh` 直接复用其 H5 页面、logo、启动图标、Java 壳与
全部资源。上游页面或图标更新会随子模块同步进入集成树，需要确认补丁 `0006` 仍能只追加面具转场遮罩；实际需要
审查的联动范围是 video-downloader 原页面/资源/Java 壳，以及 Hentai-Park Android 客户端、核心与补丁兼容性。

### 审核上游同步 PR

1. 检查两个子模块的新旧提交与上游差异。video-downloader 重点确认原页面/logo/图标更新与补丁 `0006` 页面
   注入仍相容；Hentai-Park 重点看 AndroidManifest、Activity、WebView 桥、构建配置、Rust 更新逻辑、下载/插件
   接口与许可声明。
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

## 面具叠加层与原页面维护

原页面、logo、启动图标与业务脚本直接复用作者自有项目 video-downloader，不在本仓库复制或改写：

- `src/upstream/video-downloader/app/src/main/assets/`：原 H5 页面、样式、脚本、平台图标与 `img/logo.png`。
- `src/upstream/video-downloader/app/src/main/res/`：logo、adaptive/round 启动图标、各密度 PNG、配色与壳资源。
- 页面静态资源全部内置；发起解析后仍会联网调用第三方解析 API，并按返回地址加载远程封面、图集与音视频。
  解析入口 `API_BASE` 位于 `src/upstream/video-downloader/app/src/main/assets/js/app.js`：
  `https://downloader-api.bhwa233.com/api/parse?url=`。该服务是第三方运行时 API，不在本仓库或 APK 内分发。
- `src/shell/assets/` 只保存面具叠加层：`css/mask.css`、`js/mask.js`、`js/transition.js`。
- `src/patches/0006-shell-page-overlay.patch` 仅向原 `index.html` 追加转场遮罩、样式与脚本引用；不得删改原页面
  控件、脚本或文案，也不得添加任何会暴露口令的提示标签。
- 面具钩子捕获 `#btn-parse` 点击与 `#link-input` 回车；严格匹配 `hentai` 后先通过 `blur()` 与
  `AppBridge.hideKeyboard()` 收起键盘并等待视口恢复，再播放全屏瓷壳碎裂转场。修改后需在真机确认转场覆盖全屏。

修改面具叠加层时保持以下边界：

- 普通链接与其他输入不被拦截，原页面 `startParse`、下载、历史、主题等功能保持原样。
- 页面不显示「面具入口」等可见标签；输入 `hentai` 时也不出现已识别提示。
- 原页面、logo 与启动图标继续来自 video-downloader 子模块；Hentai-Park 通知图标 `drawable/ic_launcher_fg` 不被覆盖。
- 转场画布尺寸使用 CSS `100%` 跟随全屏容器并在窗口 `resize` 时重新测量，不得写死键盘弹出时的半屏高度。

`src/shell/assets/js/shell-update.js` 负责“我的”页检查更新入口与弹层：只读取本仓库公开 Release，校验 `Video.Downloader.apk` 的名称、SHA-256 与大小后调用 `AppBridge.downloadUpdate()`；原生侧再次校验 URL、大小、摘要、包名、versionName/versionCode 与签名，任一不符即拒绝安装。Hentai-Park 的软件更新使用它自己的 Rust 更新链与 `AppInstaller`，两边最终升级的是同一个合并 APK，无法分别安装两个上游 APK。

## 补丁冲突与适配

`prepare-build.sh` 每次都先删除 `.build/hentai-park`，再从子模块重建，所以手工修改生成目录不会保存。
它把 video-downloader 的 Java 壳、原页面与全部资源复制到集成树，随后应用 `src/patches/` 并叠加
`src/shell/assets/` 的面具叠加层。补丁失效时必须修改 `src/patches/` 或 `src/shell/`：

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
- 原页面、logo 与启动图标必须继续来自 video-downloader 子模块，补丁 `0006` 只做转场叠加层注入。
- 页面不得出现暴露口令的可见标签；转场前必须收起键盘并覆盖全屏。
- 外壳更新与 Hentai-Park 更新必须继续指向本仓库 Release，且保留摘要、版本、包名与签名校验。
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
