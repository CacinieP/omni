# Changelog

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
