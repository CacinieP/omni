# Omini User Manual / Omini 用户使用手册

---

## 🇬🇧 English Section

### 1. Getting Started
**Setup Folder Structure:**
By default, Omini stores your data in:
`Desktop/Omini/MyDigitalLife`

**Custom Storage Location:**
You can change where your data is stored at any time:
1. Open **Flow** (Alt+Space).
2. Click the **Settings** (Gear) icon.
3. Navigate to the **Storage** tab.
4. Click **Change Location** and select a new folder. Note that existing files are *not* automatically moved.

Inside your storage folder, creating the following subfolders is recommended (though the app will create them if missing):
- `Notes`
- `Library`
- `Inbox`
- `Assets`

- **Collapsible Sidebar**: Every module now features a collapsible sidebar to maximize your workspace. Use the floating **Panel Toggle** button (rounded arrow) to slide the sidebar in or out.
- **Global "Open Folder"**: Click the folder icon in the sidebar header to instantly open your root `MyDigitalLife` folder in the OS file explorer.

### 2. Basic Operations (CRUD)
**Importing Files (Create)**
1. Navigate to **Vault** or **Editor** Sidebar.
2. Click the **Root Access** or **Import** icons. The system dialog automatically filters supported formats:
   - **Notes**: `.md` files.
   - **Media**: `.mp4`, `.png`, etc.
   
**Searching & Reading (Read)**
- **Global Search**: Press `Alt+Space` to open Flow. Find any asset across your entire workspace.
- **Unified Navigator**: Use the sidebar in any view to browse your recent captures, notebook lists, or archive folders.

**Editing & Updating (Update)**
- **Rename/Delete (Editor)**: To keep the interface clean, hover icons have been removed. Right-click any file in the Editor sidebar to access the **Rename Asset** or **Permanent Delete** options.
- **Vault/Flow/Lens**: Use the action icons provided in their respective sidebars.

### 3. AI Configuration
To enable AI features (Chat, OCR, Captioning), go to **Flow** settings panel:
1. **Text (LLM)**: Enter your OpenAI-compatible API URL and Key. model: `gpt-4` or similar.
2. **Vision (VLM)**: Enter your Vision-capable model settings (e.g., `gpt-4-vision-preview`).
3. **Audio (ASR)**: Path to your local `whisper-cpp` or compatible executable.

### 4. Shortcuts
- `Alt+Space`: Toggle Flow Window globally.
- `Space`: Play/Pause video in Editor.
- `Arrow Keys`: Seek video.

---

## 🇨🇳 中文部分

### 1. 快速开始
**设置文件夹结构：**
默认情况下，Omini 将您的数据存储在：
`Desktop/Omini/MyDigitalLife`

**自定义存储位置：**
您可以随时更改数据存储位置：
1. 打开 **Flow** (Alt+Space)。
2. 点击 **设置** (齿轮) 图标。
3. 导航至 **存储 (Storage)** 选项卡。
4. 点击 **更改位置 (Change Location)** 并选择新文件夹。注意：现有文件*不会*自动移动。

在其中，建议创建以下子文件夹（如果缺失，应用会自动创建）：
- `Notes` (笔记)
- `Library` (资料库)
- `Inbox` (收件箱)
- `Assets` (资产)

- **可折叠侧边栏**: 每一个模块现在都配备了可折叠侧边栏，以最大化您的工作空间。使用浮动的 **面板切换** 按钮（圆形箭头）即可滑入或滑出侧边栏。
- **全局“打开文件夹”**: 点击侧边栏顶部的文件夹图标，即可在系统资源管理器中瞬间打开您的 `MyDigitalLife` 根目录。

### 2. 基本操作 (增删改查)
**导入文件 (Create)**
1. 导航至 **Vault** 或 **编辑器 (Editor)** 侧边栏。
2. 点击 **根目录访问** 或 **导入** 图标。对话框会自动过滤支持的格式：
   - **笔记**: `.md` 文件。
   - **媒体**: `.mp4`, `.png` 等。

**搜索与阅读 (Read)**
- **全局搜索**: 按下 `Alt+Space` 打开 Flow，即可查找整个工作区中的任何资产。
- **统一导航**: 在任何视图中，使用侧边栏浏览您的最近捕捉、笔记本列表或归档文件夹。

**编辑与更新 (Update)**
- **重命名/删除 (编辑器)**: 为了保持界面整洁，我们移除了悬停图标。在编辑器侧边栏中**右键点击**任何文件，即可访问“重命名资产”或“永久删除”选项。
- **Vault/Flow/Lens**: 使用其各自侧边栏中提供的操作图标。

### 3. 模型配置指南
要启用 AI 功能（聊天、OCR、字幕），请进入 **Flow** 设置面板：
1. **文本 (LLM)**: 输入您的 OpenAI 兼容 API 地址和密钥。模型建议：`gpt-4` 或类似。
2. **视觉 (VLM)**: 输入支持视觉的模型设置 (例如 `gpt-4-vision-preview`)。
3. **音频 (ASR)**: 输入您本地 `whisper-cpp` 或兼容可执行文件的路径。

### 4. 快捷键
- `Alt+Space`: 全局切换 Flow 窗口。
- `Space`: 在编辑器中 播放/暂停 视频。
- `Arrow Keys`: 快进/快退 视频。
