# VoiceScribe Local

本地多语种**边录边转写 + Ollama AI 逐段修正 + 长文稿实时自动保存** Windows 桌面客户端。  
打包后为独立 `.exe` 安装包 / 绿色便携版，目标电脑**无需安装 Python 或 Node.js 环境**。

## 核心特性

- **多语种离线语音识别**：内置 `whisper.cpp`（Windows x64 CPU 通用版，无需 CUDA 驱动），支持自动检测及中/英/日/韩/法/德/西等语种；软件内支持从国内镜像（`hf-mirror.com`）一键下载 `Tiny / Base / Small / Medium` 量化模型，或手动导入本地 `.bin` 模型。
- **边录边转写（实时切片队列）**：内置人声活动检测（VAD）+ 最长时长自动切片，说话停顿约 0.9 秒即自动切段转写，也可点击「立即出字」手动切段。
- **逐段独立 Ollama AI 修正**：适配 1B~4B 本地小模型，每段独立纠错与补全标点，不依赖跨段上下文，长文本永不截断、不爆上下文；自动过滤 `<think>` 推理标签，Ollama 未启动时自动保留原文不阻塞录音。
- **最右侧完整长文稿区 & 自动防丢失保存**：所有段落自动无损拼接到最右侧大文本区，支持数万字长文稿直接编辑、切换「完整文稿 / 纯 Whisper 原文」、每出一句自动落盘保存、历史文稿管理、一键复制与导出 `.txt` / `.md`。

## 开发与打包命令

> 注意：如果系统 `C:\Windows\System32` 中存在空的 `npm` 占位文件，请在 PowerShell 中使用 `npm.exe` 或将 Node 目录置于 PATH 前列。

```powershell
# 1. 安装依赖
npm.exe install

# 2. 下载 whisper.cpp Windows x64 引擎（已内置在 resources/whisper）
npm.exe run download:whisper

# 3. 本地开发调试
npm.exe run dev

# 4. 仅构建前端与 Electron 主进程
npm.exe run build

# 5. 打包为 Windows 客户端（NSIS 安装包 + 绿色便携版，输出在 release/ 目录）
npm.exe run dist:win
```

## 在目标电脑（如小米 Pro 15）上使用

1. 将 `release/` 目录下生成的安装程序（`VoiceScribe Local-1.0.0-x64-nsis.exe`）或绿色便携版（`VoiceScribe Local-1.0.0-x64-portable.exe`）拷贝到目标电脑直接安装/运行。
2. 首次打开后，在左侧 **「模型下载与管理」** 中点击下载 `Whisper Small (Q5_1 量化·推荐)`（约 190 MB）或导入已有的 `.bin` 模型。
3. 确保目标电脑上已启动本地 Ollama（默认 `http://127.0.0.1:11434`），点击刷新即可自动列出本地 1B~4B 模型并选用。
4. 点击 **「开始边录边转」** 即可开始实时语音录入，最右侧自动汇总完整文稿并持久保存。
