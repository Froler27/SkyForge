# SkyForge · 天工

Agentic 3D Asset Creation Framework | 面向大模型的通用三维资产创作框架

**状态：v0.2.1 alpha**。SkyForge 是面向大模型和 Agent 的通用 3D 资产创作框架，支持多供应商生成服务、DSH 原生工具、本地 GLB/glTF 预览和 Blender 自动化。

## 本版本

### 阶段一：本地 3D 资产查看器
在 DSH → Plugins → Installed → SkyForge → 3D 资产预览 中：
- 本地选择或拖入 GLB / glTF，不上传服务器。
- GLB 单文件直接加载；glTF 可同时选择主文件、外部 BIN 和贴图。
- Three.js + GLTFLoader，支持 PBR 材质、环境光照、轨道旋转、缩放、平移。
- 前、后、左、右、顶视角，线框切换。
- 显示网格、顶点、三角面、材质、贴图、骨骼网格、动画数量和模型尺寸。
- 播放 / 暂停 glTF 动画并选择动画片段。

### 阶段二：Blender 自动化
DSH Agent 获得以下工具：
| 工具 | 功能 |
|---|---|
| skyforge_blender_info | 检查本机 Blender 安装与版本 |
| skyforge_blender_inspect | 检查几何、尺寸、材质、贴图、动画 |
| skyforge_blender_render_views | 使用 Cycles 输出前后左右四视图 |
| skyforge_blender_export_glb | 导出新 GLB，可选 Decimate 面数优化 |
| skyforge_blender_run_python | 在一次性审批后执行 Blender Python |

Blender 工具直接在 DSH Host 所在机器运行。需要本机已安装 Blender；不会自动下载或安装。默认通过 PATH 检测，也可设置 SKYFORGE_BLENDER_PATH。

所有 Blender 文件操作均要求一次性审批。渲染创建新目录，导出拒绝覆盖已有文件。任意 Python 工具会显示完整脚本和 SHA-256，并明确要求审批。

## 安装与构建
需要 Node.js 22+（推荐 Node 24）。
从 GitHub 安装时，SkyForge 使用 prepare 生命周期脚本构建 DSH 浏览器 bundle。安装器若询问是否允许构建脚本，请确认来源为 SkyForge 仓库后允许。若本地克隆：
    npm install
    npm test
    npm run check
    npm run build:client
prepare 和 prepack 会调用 esbuild 将 Three.js、GLTFLoader、OrbitControls、RoomEnvironment 打包到 lib/client.js；React 由 DSH ModuleLoader 提供，不会被重复打包。

## DSH 插件安装
在 DSH Plugins 页面添加 dsh-skyforge，或使用：
    dsh plugin --profile desktop add github:Froler27/SkyForge#11e918ac87d3a068d168b3dff82d39a8a636bb95
安装并启用后，进入插件详情页。API Key 仍通过 DSH 本机 Credentials 保存，不写入项目文件或 GitHub。

### 插件更新

SkyForge 插件详情页提供「检查更新」按钮。更新检查读取 GitHub `main` 分支的最新提交和 `package.json` 版本；只有版本号递增时才提供更新。

为了让 DSH 能够安全回滚 Git 插件，安装源必须固定到完整 commit SHA。旧版通过未固定分支安装的用户，需要先执行上面的固定 commit 安装命令一次。此后可在插件详情页检查并更新到新版本。每次发布新版本时，维护者必须递增 `package.json` 的 SemVer 版本号。

## Blender 安装路径
PowerShell:
    $env:SKYFORGE_BLENDER_PATH = "C:\Program Files\Blender Foundation\Blender 4.5\blender.exe"
macOS / Linux:
    export SKYFORGE_BLENDER_PATH="/path/to/blender"
也可以直接将 Blender 可执行文件加入 PATH。插件不会尝试联网安装 Blender。

## 当前云端生成模型
| 模型 | 能力 | 参考价格 |
|---|---|---:|
| Seed3D 2.0 | 单图生成 | ¥2.40 |
| Hyper3D Gen2 | 文本 / 图片 | ¥1.80 |
| Hitem3D 2.0 | 单图 / 多视图 | ¥5.80–13.05 |
费用以供应商控制台实际计费为准。

## DSH Agent 工作流
用户描述资产 → 查询模型与费用并授权 → 生成 GLB → 下载本地 → SkyForge 本地预览 → Blender 检查与四视图渲染 → 可选优化并导出新 GLB。

## 安全边界
- API Key 仅由 DSH Host Credentials 读取。
- 本地预览器使用浏览器 File API，不上传模型。
- Blender 运行本地进程；读写文件、渲染、导出均需一次性审批。
- 不自动覆盖已有文件。
- 任意 Blender Python 代码需要单独审批，且会显示脚本预览与 SHA-256。
- 不自动重试付费生成任务。
