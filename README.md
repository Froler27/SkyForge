# SkyForge · 天工

Independent 3D Asset Agent Harness | 面向三维资产创作的独立 Agent Harness

**状态：v0.4.0 alpha**。SkyForge 是独立的三维资产创作 Agent Harness，同时提供 DSH 原生插件。独立终端模式无需安装 DSH，复用相同的云端生成、资产处理和 Blender 工具；DSH 集成保留本地 GLB/glTF 预览与设置界面。

## 独立运行（v0.4.0）

SkyForge 不只是 3D 模型 API 的封装。独立 Harness 自己管理 LLM 推理、工具调用、审批和会话，DSH 是可选的另一个宿主。

```mermaid
flowchart TD
    CLI[SkyForge CLI] --> AGENT[独立 Agent Runtime]
    AGENT --> LLM[LLM Provider]
    AGENT --> TOOLS[共享工具目录]
    DSH[DSH 插件] --> TOOLS
    AGENT --> SESSION[本地会话]
    TOOLS --> CLOUD[3D 生成供应商]
    TOOLS --> BLENDER[Blender 本地工具]
```

### 快速上手（Windows PowerShell）

安装 Node.js 22+（推荐 Node 24）。克隆项目，然后直接运行 Node CLI；独立模式不需要 DSH，也不需要先构建 DSH 浏览器 bundle。

```powershell
git clone https://github.com/Froler27/SkyForge.git
cd SkyForge
node src/cli.js help
node src/cli.js config --base-url https://api.deepseek.com --llm-model "<已开通的支持工具调用的模型ID>" --key-env DEEPSEEK_API_KEY
```

在当前终端进程设置 **LLM Key** 和 **3D 生成 Key**（不要把真实密钥写进仓库或聊天记录）：

```powershell
$env:DEEPSEEK_API_KEY = "<你的语言模型 Key>"
$env:ARK_API_KEY = "<你的火山方舟 3D Key>"
node src/cli.js agent
```

也可以选择方舟兼容 Chat Completions 的语言模型接入点：`node src/cli.js config --base-url https://ark.cn-beijing.volces.com/api/v3 --llm-model "<语言模型ID或接入点ID>" --key-env ARK_API_KEY`。LLM 模型 ID 与 `hyper3d` 等 3D 生成模型 ID 是不同的。

**其他兼容服务**：通过 base URL、LLM 模型 ID、凭据环境变量选择支持 Chat Completions function calling 的供应商。支持 HTTPS 和本机 HTTP，不要求使用特定品牌。无鉴权本地模型服务可使用 `--no-auth`。未实现原生 Anthropic Messages / Responses API 等其他协议，也不保证每个兼容端点支持全部工具调用字段。

如果希望使用全局命令 `skyforge`，可在克隆目录中执行 `npm install --legacy-peer-deps` 和 `npm link`，或使用直接的 `node src/cli.js` 命令。npm 包名暂时保留 `dsh-skyforge`，避免破坏已安装的 DSH 插件。

### Agent 交互与恢复

```text
skyforge agent
skyforge agent --prompt "列出可用的 3D 生成模型"
skyforge sessions
skyforge agent --session <session-id>
skyforge config
```

- `agent` 进入多轮终端对话，输入 `/exit` 结束；`--prompt` 执行单轮。
- 使用 `--base-url`、`--llm-model`、`--key-env` 临时覆盖配置，或通过 `config` 保存默认设置。环境变量 `SKYFORGE_LLM_BASE_URL`、`SKYFORGE_LLM_MODEL`、`SKYFORGE_LLM_KEY_ENV` 也可覆盖配置文件。默认 Key 环境变量为 `SKYFORGE_LLM_API_KEY`。
- 会话和非秘密配置存放在用户目录 `~/.skyforge`（Windows：`%USERPROFILE%/.skyforge`）；`SKYFORGE_HOME` 可指定独立目录。配置仅保存 URL、模型和凭据变量名，不保存 Key。会话包含发送给 LLM 的对话、工具参数和结果（含供应商需要的推理字段），以本地 JSON 保存，非加密；不要在对话中粘贴秘密。
- 每次工具执行前都写入会话检查点，成功或错误后保存结果。恢复时未完成的工具调用标记为结果未知，不重新执行。不能跨模型/端点恢复旧会话，避免把历史意外发到另一供应商。崩溃遗留的 `.lock` 文件要先确认原进程已退出，再手动删除。
- 付费生成、下载、Blender 文件操作和任意 Python 执行都需要逐次审批，在真实交互终端输入 `yes` 才授权。非交互终端默认拒绝；无自动全量授权。每轮最多尝试一次付费生成，默认最多 12 个 LLM 推理步骤。
- `skyforge_wait` 有界查询已有任务，绝不重试生成。任意 Blender Python 未沙箱化，须仔细审核脚本；工具输出可能被发送给 LLM。
- 独立模式第一版为 CLI，没有独立桌面 GUI 和内置 GLB 查看器；与 DSH 插件共享同一工具目录，DSH 界面仍可预览资产。独立模式可调用 Blender 生成、检查、渲染和处理 3D 文件，Blender 需自行安装。

开发者可从 `dsh-skyforge/agent` 导入 `SkyForgeAgent`、`ChatCompletionProvider`、会话 API，或从 `dsh-skyforge/tools` 导入共享工具目录，用于以后接入更多宿主、LLM 协议和工具。

## 本版本

### 多视图生成（v0.3.0）

DSH Agent 现在可以直接使用多张参考图生成**一个** 3D 资产，不需要手写供应商参数。

| 模型 | 图片数量 | 本机图片输入 | HTTPS 图片 | 视图约束 |
|---|---:|---|---|---|
| Hyper3D Gen2 | 1–5（也支持纯文本） | JPG/JPEG/PNG | 支持 | 多张参考图按固定顺序发送，供应商不提供独立视角标识 |
| Hitem3D 2.0 | 1–4 | 不支持直接本机路径 | 支持 | 前、后、左、右，自动计算位掩码 |
| Seed3D 2.0 | 1 | JPEG/PNG/WebP/BMP/TIFF/GIF | 支持 | 仅单图，不自动丢弃其他图片 |

图片规格以 [影眸](https://docs.volcengine.com/docs/ark/shadoweye-create-3d-generation-task-api)、[数美](https://docs.volcengine.com/docs/ark/shumei-create-3d-generation-task-api)、[Seed3D](https://docs.volcengine.com/docs/ark/create-3d-generation-task-api) 官方文档为准。Hyper3D 单张不超过 30 MB、总像素低于 4096×4096；Hitem3D 单张不超过 10 MB。URL 需在方舟侧可访问；插件不预下载远程图片或自动上传本机图片到对象存储。

**在 DSH 对话中：** 提供已保存在 DSH Host 所在机器上的完整路径，明确每张图片的方向，例如：

> 使用 SkyForge 的 Hyper3D，把 D:/asset/front.png（正面）、D:/asset/right.png（右面）、D:/asset/top.png（顶面）生成一个 GLB。先估价，审批通过后再提交，完成后下载。

如果 DSH 聊天附件没有可供 Host 读取的文件路径，请先另存为本机文件并告诉 Agent 路径。仅发送聊天附件不保证工具能取得其原始文件。对于本机 WebP，可在已安装 Blender 时先用下述工具转换。

**工具参数示例（三视图）：**

```json
{
  "model": "hyper3d",
  "front": "D:/asset/front.png",
  "right": "D:/asset/right.png",
  "top": "D:/asset/top.png",
  "format": "glb"
}
```

同一参数可用于 `skyforge_estimate_cost` 与 `skyforge_generate`。估价只检查参数/格式/数量，不读取本机图片或请求网络；实际提交需一次性审批，审批列出视图和文件路径。Hyper3D 的 PNG/JPEG 图片可以混用本机路径和 HTTPS URL。以前的 `images` 数组和 Hitem3D `views` 参数依然支持，但不可与命名视图混用。

**Hitem3D 前后左右四视图：** 传入 `front`、`back`、`left`、`right` 的 HTTPS URL 后自动按前、后、左、右排列并生成 `1111`。其他组合如前+左+右为 `1011`。不要把顶视图误标记成后视图。Hitem3D 需要你自行将图片上传至可访问的存储；SkyForge 不会未经授权上传到第三方。

**拼图 / WebP 预处理（可选 Blender）：** `skyforge_prepare_views` 将等分网格的合成图拆为独立 PNG，布局必须明确（从上到下、从左到右）。例如：

```json
{
  "inputPath": "D:/asset/reference.webp",
  "layout": "front,back;left,right",
  "outputDirectory": "D:/asset/reference-views"
}
```

横排三视图为 `front,right,top`；2×2 三视图可用 `front,right;top,skip`；单张 WebP 转 PNG 可用 `front`。工具返回各方向文件路径，供 Agent 传入生成工具。仅支持规则等分布局，不自动识别非规则拼图、文本标签或主体；若带边框、文字、不等宽布局，请先裁切好。不覆盖已有输出目录，本地处理不发起云端请求。

**CLI 示例（与 DSH 共用核心）：**

```bash
node src/cli.js estimate --model hyper3d --front ./front.png --right ./right.png --top ./top.png
node src/cli.js submit --model hyper3d --front ./front.png --right ./right.png --top ./top.png --format glb --yes
node src/cli.js prepare-views --input ./reference.webp --layout "front,back;left,right" --output ./reference-views
```

`--yes` 表示授权付费提交及传输参考图。CLI 接受相对路径；DSH 工具要求 Host 的绝对路径。CLI 通过环境变量 ARK_API_KEY 配置凭据，不使用 DSH UI 的凭据存储。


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
    dsh plugin --profile desktop add github:Froler27/SkyForge#ca6528b7d2dc21cd9eb56449626de006858f9ade
上面的固定提交为 CI 验证通过的 v0.3.0（旧版安全安装入口）；已有安装可直接通过插件详情页「检查更新」升级。安装并启用后，进入插件详情页。API Key 仍通过 DSH 本机 Credentials 保存，不写入项目文件或 GitHub。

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
| Hyper3D Gen2 | 文本 / 1–5 张图片 | ¥1.80 |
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
- 本机参考图仅在生成审批通过后读取并编码；估价不会读取文件。
- 拼图裁切需一次性审批，输出新目录，不访问云端。
- 不自动重试付费生成任务。
