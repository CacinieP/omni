# Changelog

## 1.3.1 — 2026-12-31

- **macOS 图标与品牌资产** (#97) · 新增原生 Icon Composer `build/icon.icon` 包并接入 `electron-builder` 的 `Assets.car` / `CFBundleIconName` 打包链路，解决 macOS 26/27 图标黑底未填满问题；为 `app.dock.setIcon` 补齐 `is.dev` 守卫防止正式包运行时覆盖原生图标；重制完整无损抠图的满幅 Windows `.ico`、全尺寸回退 `.icns` 及高分菜单栏 `trayTemplate` 图标。
- **开屏动画与无闪烁启动** (#97) · 为透明开屏窗补充 `hasShadow: false` 消除 macOS 600×400 矩形灰影盒；并行预加载主窗口并基于 `ready-to-show` 协调平滑交叉淡出衔接，紧裁并清洗开屏图白边（1.17 MB → 262 KB），同步前置主题初始化与 `colorScheme` 并移除外链 Google Fonts 消除首屏闪白与 FOUT。
- **交互回归与界面打磨** (#97) · 修复 Lens 区域录屏拖拽松手即取消的回归缺陷与工具条拖拽延迟，优化确认/倒计时弹层在小窗下的呈现；修复 VideoEditor 默认 1200px 宽度下工具栏右侧 `Snapshot` 按钮被裁切与 `History` 弹层错位；全面补齐 FindReplace、MindMap、TextNode 与 Vault EPUB 阅读器的明暗主题适配及 `.ProseMirror` 列表/行内代码/链接排版，单元测试扩充至 136 项。
- **工程与依赖更新** (#94, #95, #96) · 冒烟测试增加主框架就绪重试，更新 TipTap `3.35.3`、`lucide-react 1.96.0`、`marked 18.4.4`、`vite 8.4.6` 及 `softprops/action-gh-release 3.1.1`。
- **安装包** · 提供 Apple Silicon 的 macOS DMG / ZIP 和 Windows x64 的 NSIS 安装程序（附 `SHA256SUMS.txt`）。macOS 版使用 Developer ID Application 签名并通过 Apple 公证（App 与 DMG 均附票据）。

## 1.3.0 — 2026-12-21

- **安全与隔离加固** (#70, #77) · 网页剪藏阻断内网/私网 SSRF 与危险重定向，净化渲染 HTML 与外部链接协议；收紧 `atom://` 资源协议与主进程 IPC 入参校验，强化资料库路径隔离。
- **数据与存储可靠性** (#72, #75, #77) · 损坏的 `Settings.json` / `Tags.json` 不再被默认值静默覆盖；独占重命名防覆盖，AI 密钥存储、清理与端点地址校验更稳健。
- **编辑器、视频笔记与 Lens 修复** (#71, #73, #74, #77, #91) · 查找替换加入正则防 ReDoS 与防抖；修复重命名防重提交、视频/媒体播放器资源回收与错误恢复、Lens 覆盖层鼠标穿透同步与选区边界钳制，并清理全部 React Hook 规范告警。
- **运行时与工具链升级** (#88, #91) · Electron 升级至 `45.8.2`（Node 24 / Chromium 156），构建与测试栈升级至 `electron-vite 6`、`Vite 8`、`Vitest 5`、`@xyflow/react 13`、`lucide-react 1.94`、`TipTap 3.35`、`marked 18`、`jsdom 31`、`electron-builder 26.18`，单元测试扩充至 131 项（#76）。
- **发布工程与自动化** (#88, #91) · 补齐 README 实机截图与双阶段 Apple 公证脚本/工作流；GitHub Actions 迁移至 v7/v8 与 Node 22，启用 Dependabot 分组与阻塞大版本固定策略，修复打包冒烟重命名竞态。
- **安装包** · 提供 Apple Silicon 的 macOS DMG / ZIP 和 Windows x64 的 NSIS 安装程序（附 `SHA256SUMS.txt`）。macOS 版已使用 Developer ID Application 签名并通过 Apple 公证（App 与 DMG 均已附票据）。

## 1.2.0 — 2026-11-18

- **编辑与保存** (#67, #68) · 普通笔记和视频笔记在切换、关窗和退出前完成保存。重命名打开中的笔记后可以继续写入，遇到同名目标时保留两份文件。写盘失败的草稿可重试。
- **Markdown 原文** (#67) · 含公式、表格、任务列表或 YAML 的笔记自动进入 Source 模式，保留换行和排版。原文支持查找替换和只读导图预览。
- **导入与查找** (#67) · Markdown、书籍和媒体按类型归档，同名导入保留编号副本。Flow 支持单字搜索，可打开命中的具体文件。
- **视频笔记** (#67) · 注释和截图按来源目录及完整文件名区分。能唯一匹配的旧笔记可继续使用，存在歧义时保留原稿。已标注视频的改名支持另见 #69。
- **桌面体验** (#56, #57, #59, #62, #64, #66) · 修复小窗口下的 Lens 工具栏及 Flow 标题，调整 Lens 浮窗范围、阴影和鼠标穿透；合并重复的 New Asset 入口，修复 AI 密钥保存、清除和设置合并。
- **安装包** · 提供 Apple Silicon 的 macOS DMG / ZIP 和 Windows x64 的 NSIS 安装程序（附 `SHA256SUMS.txt`）。macOS 版已使用 Developer ID Application 签名并通过 Apple 公证（App 与 DMG 均已附票据）。

## 1.1.0 — 2026-11-17

本轮把审计 issue #3 / #4 / #5 全部闭环，交付一个真正可用的本地优先笔记应用。
7 个 PR（#36–#42），每个都经本地门禁 + 审核记录后合并；三个 issue 已附逐项核验并关闭。

### 笔记核心（#36）

- 图片不再被吞：Editor / VideoEditor 加 `@tiptap/extension-image`，视频快照与 AI 分析图保存得下来
- 自动保存（停止输入 1.2s 落盘）+ 保存失败可见可重试，写失败不再静默丢数据
- VideoEditor 转写按钮去重（单一带时间戳入口）
- 新增 **AI Assist**：接任意 OpenAI 兼容文本端点，改写/总结/续写当前笔记

### Flow（#37）

- 重命名改内联输入框（`window.prompt` 在 Electron 渲染进程不可用）；保留目录与扩展名、容忍多点名
- 数据目录**真持久化**：`app:set-root` 校验+可写探测+写 AppConfig.json，重启生效；存储页不再永远 Loading
- 计时 NaN 防护、Tags 输入框、每周总结时间/星期 UI
- 启动自动创建 vault 目录（新装不再丢 Tags/日志）

### Vault（#38）

- 播放器错误不再锁死；倍速命中真播放器（不再误中缩略图）
- 笔记点击直达该笔记；真实文件时间排序（未知=—）

### Lens（#39）

- **区域录制真实现**：全屏选区 + canvas 裁剪（Retina 安全），不再是摆设
- 音频选项诚实化：macOS/Linux 禁用 system/mixed 并说明回环设备；Windows 试系统声回环
- `setContentProtection` 让自身 UI 不出现在录制里

### 打包 / 分发（#40）

- **生产可用 PPTX 导出**：marp 入口按 packaged/dev 正确解析 + 全量 `node_modules` asarUnpack + Chrome 前置检测
- 移除占位自动更新地址；三平台构建门禁统一（都先 typecheck）+ CI `npm ci`
- 收紧 macOS entitlements；真实化 author/homepage/maintainer

### 工程 / 质量（#41、#42）

- **CI 真门禁**（删全部 `|| true`）+ 启用被禁用的仓库级 Actions
- **40 个单元测试**（vitest）：markdown 往返、重命名、计时、API base、**路径穿越/符号链接逃逸**、打包 marp 解析、Chrome 探测
- 删 8 个过期日志 + 6 个未用依赖 + 死代码；依赖分类规范化
- `Window.api` 类型单一来源；`exhaustive-deps` off→warn；全量 Prettier（eslint 0/0）
- `Alt+Space`→`Cmd/Ctrl+Shift+Space`（避开中文输入法冲突）
- `bg-matte-black` 成为真 Tailwind 令牌，透明度修饰符生效
- README 重写为真实产品文档

### 验证

- 本地：eslint 0 problems · typecheck 0 errors · 40/40 tests · build 通过
- dev 与 packaged 双链路各生成真 .pptx；packaged app 启动正常
