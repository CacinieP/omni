# Omni Application Technical Report / Omni 应用技术报告

---

## 🇬🇧 English Section

### 1. Functional Overview

Omni is a cognitive-flow-oriented desktop application built on Electron. It integrates four specialized modules:

- **Flow (Center)**: Dashboard for Global Search, Pomodoro logging, and cross-module settings (including Lens Audio Sync).
- **Editor (Fusion)**: A Markdown editor with integrated video synthesis and an intelligent unified creation modal.
- **Vault (Archive)**: A hierarchical asset manager for digital documentation and media libraries.
- **Lens (Capture)**: A precision screen recorder with a 2-phase initiation flow (Confirmation and Countdown).

### 2. Architecture & Data Flow

**Architecture:** Standard Electron Multi-Window system with a shared `contextBridge`.
**State Management:** High-speed inter-window synchronization via `localStorage` (used for theme syncing and Lens audio source propagation).

**The Recording Flow (Lens):**

1. **Request (`requestCapture`)**: User clicks "Record". Shows a summary overlay (Mode + Audio).
2. **Confirm (`confirmCapture`)**: User clicks "Confirm". Triggers a 3-second animated countdown.
3. **Execute (`executeCapture`)**: Countdown hits 0. `navigator.mediaDevices.getUserMedia` is invoked.

**The Creation Flow (Editor):**

- **Unified Modal**: A central functional component that handles both `createNote` (blank file system write) and `clipUrl` (scraping and formatting).

### 3. Data Structure & Models

**Storage Root:** `~/Desktop/Omni/MyDigitalLife` (User Configurable).
**Tags Database (`Tags.json`)**: Persistent JSON mapping relative paths to tag arrays.
**Inter-window Sync:**

- `omni-lens-audio`: Broadcasts audio mode changes from Flow to Lens instances.
- `omni-theme`: Tracks dark/light mode preference across all windows.

---

## 🇨🇳 中文部分

### 1. 功能概述

Omni 是一款基于 Electron 的认知流导向桌面应用。它集成了四个专业模块：

- **Flow (中心)**：提供全局搜索、番茄钟日志和跨模块设置（包括 Lens 音频同步）的仪表盘。
- **Editor (编辑器)**：集成了视频合成与智能统一创建弹窗的 Markdown 编辑器。
- **Vault (资料库)**：用于数字文档和媒体库的分层资产管理器。
- **Lens (镜头)**：具备两阶段启动流（确认与倒计时）的精密录屏工具。

### 2. 架构与数据流

**架构**：标准的 Electron 多窗口系统，配有共享的 `contextBridge`。
**状态管理**：通过 `localStorage` 进行高速的跨窗口同步（用于主题同步和 Lens 音频源传播）。

**录制流程 (Lens):**

1. **请求 (requestCapture)**: 用户点击“开始录制”。显示模式汇总覆盖层（模式 + 音频）。
2. **确认 (confirmCapture)**: 用户点击“确认”。触发 3 秒动画倒计时。
3. **执行 (executeCapture)**: 倒计时归零。调用 `navigator.mediaDevices.getUserMedia`。

**创建流程 (Editor):**

- **统一弹窗**: 一个中心功能组件，同时处理 `createNote`（空白文件写入）和 `clipUrl`（抓取与格式化）。

### 3. 数据结构与模型

**存储根目录**: `~/Desktop/Omni/MyDigitalLife`（用户可配置）。
**标签数据库 (Tags.json)**: 持久化的 JSON，将相对路径映射到标签数组。
**跨窗口同步**:

- `omni-lens-audio`: 将音频模式更改从 Flow 广播至 Lens 实例。
- `omni-theme`: 在所有窗口中追踪深色/浅色模式偏好。
