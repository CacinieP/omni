# Omini Application Technical Report / Omini 应用技术报告

---

## 🇬🇧 English Section

### 1. Functional Overview
Omini is an Electron-based desktop application designed for digital asset management, knowledge creation, and cognitive flow. It integrates four primary modules:
- **Flow (Hub)**: The central dashboard for Global Search, Pomodoro Timer, and Focus History. It serves as the gateway to all other modules.
- **Editor (Fusion)**: A rich-text Markdown editor with integrated video playback, allowing users to take notes while watching content. It supports file management, tagging, and AI-assisted creation.
- **Vault (Archive)**: A digital asset management system for managing Books (Markdown) and Media (Videos/Images). It supports filtering, sorting, and bulk imports.
- **Lens (Capture)**: A screen capture tool for recording specific windows or screen areas, integrated with the Inbox.

### 2. Architecture & Data Flow
The application follows a standard **Electron Multi-Window Architecture**:
- **Main Process (`src/main/index.ts`)**: Manages window lifecycle, filesystem operations (via Node.js `fs`), and AI service integration.
- **Renderer Process (React)**: Four separate windows (Flow, Editor, Vault, Lens) sharing a unified **Interface Design Pattern**:
    - **Collapsible Sidebar**: A flexible navigation/control column with a floating toggle.
    - **Main Content Area (Stage)**: The primary workspace for writing, viewing, or capturing.
    - **Frontend Stability**: Standardized `React` and `lucide-react` import patterns to ensure compilation consistency across modules.
- **Preprocessing (`src/preload/index.ts`)**: Exposes safe APIs to the renderer via `contextBridge` to enforce a security boundary.

**Data Flow:**
1.  **User Action**: User clicks "Import" or checks "Search".
2.  **IPC Invocation**: Renderer calls `window.api.fs.importFile()` or `window.api.tags.get()`.
3.  **Main Handler**: Main process executes the file system operation or database query.
4.  **Security Layer**: Inputs are validated against Path Traversal checks.
5.  **Response**: Data (file content, search results) is returned to the UI.

### 3. Data Structure
The application uses a user-configurable folder structure. The default location is `~/Desktop/Omini/MyDigitalLife`, but this can be changed via the application settings (persisted in `AppConfig.json`). The structure includes:
- **`Notes/`**: Stores Markdown (`.md`) files.
- **`Library/`**: Stores long-form media (Movies, Lectures) and Books.
- **`Inbox/`**: Default location for new screen captures and unsorted imports.
- **`Assets/`**: Stores images and metadata associated with specific notes.
- **`Logs/`**: Stores Pomodoro session logs (`Pomodoro.md`).

### 4. Data Models
**File Model (Runtime)**
```typescript
interface File {
  name: string;
  path: string; // Relative path from Root
  type: 'note' | 'video' | 'image';
  tags?: string[];
}
```

**Tags Database (`Tags.json`)**
A simple Key-Value store mapping file paths to arrays of tags.
```json
{
  "Notes/ProjectAlpha.md": ["work", "priority"],
  "Library/Tutorial.mp4": ["learning", "tech"]
}
```

**Configuration (`Settings.json`)**
Stores preferences for AI and Timer.
```json
{
  "pomodoro": { "dailyTime": "22:00", ... },
  "ai": {
    "text": { "url": "...", "apiKey": "..." },
    "vlm": { "url": "...", "apiKey": "..." },
    "asr": { "localModelPath": "..." }
  }
}
```

**Application Configuration (`AppConfig.json` - in `userData`)**
Stores the root path.
```json
{
  "rootPath": "C:\\Users\\User\\MyDigitalLife"
}
```

---

## 🇨🇳 中文部分

### 1. 功能概述
Omini 是一款基于 Electron 的桌面应用程序，专为数字资产管理、知识创作和认知心流而设计。它集成了四个核心模块：
- **Flow (中枢)**：全局仪表盘，提供全局搜索、番茄钟计时和专注历史记录。它是通往其他模块的入口。
- **Editor (编辑器)**：富文本 Markdown 编辑器，集成了视频播放功能，允许用户在观看内容的同时做笔记。支持文件管理、标签系统和 AI 辅助创作。
- **Vault (资料库)**：数字资产管理系统，用于管理书籍（Markdown）和媒体（视频/图片）。支持筛选、排序和批量导入。
- **Lens (镜头)**：屏幕录制工具，用于捕捉特定窗口或屏幕区域，并自动保存至收件箱（Inbox）。

### 2. 架构与数据流
本应用采用标准的 **Electron 多窗口架构**：
- **主进程 (`src/main/index.ts`)**：管理窗口生命周期、文件系统操作（通过 Node.js `fs`）和 AI 服务集成。
- **渲染进程 (React)**：四个独立的窗口（Flow, Editor, Vault, Lens），共享统一的 **界面设计模式**：
    - **可折叠侧边栏 (Collapsible Sidebar)**：带有浮动切换按钮的灵活导航/控制区域。
    - **主内容区 (Stage)**：用于写作、观看或捕捉的核心工作空间。
    - **前端稳定性 (Frontend Stability)**：标准化了 `React` 和 `lucide-react` 的导入模式，确保跨模块的编译一致性。
- **预加载脚本 (`src/preload/index.ts`)**：通过 `contextBridge` 向渲染层暴露安全 API，确立安全边界。

**数据流向：**
1.  **用户操作**：用户点击“导入”或进行“搜索”。
2.  **IPC 调用**：渲染层调用 `window.api.fs.importFile()` 或 `window.api.tags.get()`。
3.  **主处理程序**：主进程执行文件系统操作或数据库查询。
4.  **安全层**：输入经过路径遍历（Path Traversal）检查。
5.  **响应**：数据（文件内容、搜索结果）返回给 UI。

### 3. 数据结构
应用使用可配置的文件夹结构。默认位置位于 `~/Desktop/Omini/MyDigitalLife`，但可以通过应用设置进行更改（持久化于 `AppConfig.json`）。结构包括：
- **`Notes/`**：存储 Markdown (`.md`) 笔记文件。
- **`Library/`**：存储长视频（电影、讲座）和书籍。
- **`Inbox/`**：屏幕截图和未分类导入文件的默认位置。
- **`Assets/`**：存储与特定笔记相关的图片和元数据。
- **`Logs/`**：存储番茄钟会话日志 (`Pomodoro.md`)。

### 4. 数据模型
**文件模型 (运行时)**
```typescript
interface File {
  name: string; // 文件名
  path: string; // 根目录相对路径
  type: 'note' | 'video' | 'image'; // 类型
  tags?: string[]; // 标签
}
```

**标签数据库 (`Tags.json`)**
一个简单的键值对存储，将文件路径映射到标签数组。
```json
{
  "Notes/ProjectAlpha.md": ["work", "priority"],
  "Library/Tutorial.mp4": ["learning", "tech"]
}
```

**配置模型 (`Settings.json`)**
存储 AI 和 计时器的偏好设置。
```json
{
  "pomodoro": { "dailyTime": "22:00", ... },
  "ai": {
    "text": { "url": "...", "apiKey": "..." }, // 文本大模型
    "vlm": { "url": "...", "apiKey": "..." },  // 视觉模型
    "asr": { "localModelPath": "..." }         // 本地语音转文字模型
  }
}
```

**应用配置 (`AppConfig.json` - 位于 `userData`)**
存储根路径。
```json
{
  "rootPath": "C:\\Users\\User\\MyDigitalLife"
}
```
