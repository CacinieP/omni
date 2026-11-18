# Omni

**全能个人工作空间** —— 一个基于 Electron + React + TypeScript 的桌面应用，把「专注计时、Markdown 笔记、媒体资料库、屏幕录制」收进同一个本地优先的数字生活空间。

所有数据都是你磁盘上的普通文件（Markdown / PNG / WebM / EPUB…），没有私有格式、没有云端锁定。

## 功能

| 模块               | 能力                                                                                                                                                                                                                                                                                                 |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Flow**（主窗口） | 全局搜索（文件名 + 标签）、最近活动直达、番茄钟专注计时（任务/标签/时长、每日/每周总结提醒、专注历史与效率统计）、数据目录管理、AI/存储/Lens 设置                                                                                                                                                    |
| **Editor**         | TipTap 富文本编辑，**磁盘上是真 Markdown**；粘贴 Markdown 自动转块；图片（视频快照/AI 分析图）完整保留；自动保存 + 失败可见可重试；查找替换（含正则）；Mind-Nexus 思维导图视图（大纲↔导图双向）；网页剪藏（Readability 清洗）；AI Assist（改写/总结/续写，接任意 OpenAI 兼容端点）；导出 PPTX / DOCX |
| **Vault**          | 书架（EPUB 阅读 + 划线摘录成笔记）、笔记本、媒体画廊；真实文件时间排序；全屏播放器（倍速）；图片 AI 分析（VLM OCR → 生成分析笔记）；标签系统                                                                                                                                                         |
| **VideoEditor**    | 视频 + 笔记并排；时间戳插入/点击跳转；全帧/区域快照；转写（whisper.cpp）与 OCR（VLM）结果带时间戳入笔记；History 面板回跳                                                                                                                                                                            |
| **Lens**           | 屏幕/窗口/**区域**录制（区域为真实 canvas 裁剪）；麦克风/无声（Windows 另支持系统声回环）；录制画面自动排除自身 UI；3 秒倒计时；产出 WebM 存入 Inbox                                                                                                                                                 |

## 数据布局

默认根目录 `~/Desktop/Omni/MyDigitalLife`（可在 Flow → System Settings → Storage 更换，**持久化到 AppConfig.json，重启生效**）：

```
MyDigitalLife/
├── Notes/      Markdown 笔记（.md）
├── Library/    书籍（pdf/epub）、视频、图片
├── Inbox/      Lens 录制的 WebM
├── VideoNotes/ 视频笔记和快照（按来源目录和完整视频文件名分开）
├── Assets/     旧版本的视频快照
├── Logs/       Pomodoro.md 专注日志
├── Tags.json   文件 → 标签映射
└── Settings.json  番茄钟与 AI 配置（不含密钥）
```

AI API Key 用系统 `safeStorage`（macOS Keychain）加密存放在 userData，**不落 vault、不进渲染进程**。

## 从导入到找回

1. 在 Flow 导入 Markdown、书籍或媒体。Markdown 进入 `Notes/`，书籍和媒体进入 `Library/`。再次导入同名文件时，新副本会带编号。
2. 在 Flow 输入文件名或标签。点笔记进入 Editor，点图片、视频或 EPUB 进入 Vault 查看所选文件。PDF 交给系统默认阅读器。
3. 编辑笔记后可以直接切换或关闭。写入失败时，编辑器保留草稿并显示错误。重命名正在编辑的笔记后，可以继续向新文件写入。
4. 在视频笔记中写注释或截图，再次打开同一视频即可继续。旧版笔记能唯一关联时会复制进新目录；有多种可能时可单独查看原稿。已关联笔记或快照的视频暂时保留原名。

含表格、公式、YAML 或任务列表的笔记会自动使用 **Source**。可以直接改原文、查找替换，并通过 Mind-Nexus 预览大纲。

更换数据目录前，请先结束录制并关闭 Editor、Vault 和 Lens。已有文件保留在原目录。

## 快捷键

- `Cmd/Ctrl + Shift + Space`：显示/隐藏 Flow（全局；旧版 Alt+Space 与中文输入法全/半角切换冲突，已更换）
- `Cmd/Ctrl + S`：保存笔记（平时也会自动保存）
- `Cmd/Ctrl + F`：查找替换（Editor）
- 视频笔记：`空格` 播放/暂停，`←/→` 快退/快进 5 秒

## AI 配置（可选）

Flow → System Settings → AI Models：

- **VLM（OCR/视觉）**、**General Intelligence（文本）**：任意 OpenAI 兼容端点（base URL 含版本段，如 `https://api.openai.com/v1`），「Detect Models」一键列出可用模型；Key 加密存储、只写不回显
- **ASR**：本机 [whisper.cpp](https://github.com/ggerganov/whisper.cpp) 可执行文件 + 模型路径；需要 `ffmpeg` 在 PATH 中

## 导出依赖

- **PPTX**：需要本机安装 Google Chrome / Chromium / Edge（Marp 用其渲染幻灯片）；可用 `CHROME_PATH` 指定
- **DOCX**：需要 [pandoc](https://pandoc.org) 在 PATH 中
- 两者都在导出前预检，缺依赖会给出明确安装指引

## 开发

```bash
npm ci          # 安装依赖（含 Electron）
npm run dev     # 开发模式（热更新）
npm test        # vitest 单元测试
npm run lint    # eslint
npm run typecheck
npm run build   # typecheck + electron-vite build
```

### 打包

```bash
npm run build:mac:local # 本机试用 / 无开发者证书，ad-hoc 签名 DMG
npm run build:mac     # 使用已配置的 macOS 开发者签名
npm run build:win     # typecheck + NSIS（Windows）
npm run build:linux   # typecheck + AppImage/deb/snap
npm run build:unpack  # 免安装目录（调试打包问题用）
```

CI（`.github/workflows/ci.yml`）对每个 PR 强制 lint / typecheck / test / build 四道门禁；`build.yml` 在 main 上产出 mac/win 安装包。

> 测试覆盖：Markdown 往返（含 atom:// 图片）、重命名路径逻辑、计时钳制、API base 归一化、**vault 路径穿越/符号链接逃逸防护**、打包 marp 入口解析与 Chrome 探测。

## 已知限制

- macOS/Linux 录制系统声音需要虚拟回环设备（如 BlackHole），设置页已按平台禁用不可用选项
- 未公证的 macOS 包首次打开需「右键 → 打开」
- 自动更新未接线：请通过 GitHub Releases 手动更新

## 更多文档

- [产品报告](handbook/Product_Report.md) · [技术报告](handbook/Technical_Report.md) · [用户手册](handbook/User_Manual.md)

## License

见 [LICENSE](LICENSE)。
