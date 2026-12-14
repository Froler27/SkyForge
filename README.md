# SkyForge · 天工

Agentic 3D Asset Creation Framework | 面向大模型的通用三维资产创作框架

**状态：v0.1.2 alpha**。支持 CLI 与 DSH 原生插件；桌面版图形化配置页现已加入。当前模型后端为火山方舟 Seed3D、Hyper3D、Hitem3D，架构不绑定供应商。

## 安装 DSH 插件

在 DSH 桌面版或 Web 版的「插件」页面添加包名：

    dsh-skyforge

或通过 CLI 安装：

    dsh plugin --profile desktop add github:Froler27/SkyForge
    dsh plugin --profile web add github:Froler27/SkyForge

安装并启用后，打开 DSH「插件」→「已安装插件」→「SkyForge」，即可看到图形化配置页面。

## 图形化配置 API Key

在 SkyForge 插件详情页的「服务配置」区域：

1. 输入火山方舟 API Key。
2. 点击「保存 API Key」。
3. 页面只显示是否已配置，不会回显密钥。
4. 可在同一页面替换或移除密钥。

密钥通过 DSH credentials 服务写入本机凭据存储，不写入 cordis.patch.yml、项目文件、聊天记录或 GitHub。插件每次请求都会重新解析凭据，因此修改后无需重启 DSH。若 DSH 以只读环境变量提供密钥，页面会显示来源并提示在启动环境中修改。

模型默认下载到用户主目录下的 SkyForgeAssets；可选用 SKYFORGE_OUTPUT_DIR 覆盖。

## CLI

需要 Node.js 22+（推荐 Node 24）：

    git clone https://github.com/Froler27/SkyForge.git
    cd SkyForge
    npm test
    node src/cli.js models
    node src/cli.js estimate --model hyper3d --prompt "A treasure chest"

设置 API Key 后，CLI 也可通过环境变量调用：

PowerShell:
    $env:ARK_API_KEY = "<YOUR_KEY>"
    node src/cli.js submit --model hyper3d --prompt "A treasure chest" --yes

Bash:
    export ARK_API_KEY='<YOUR_KEY>'
    node src/cli.js submit --model hyper3d --prompt "A treasure chest" --yes

--yes 表示明确授权本次付费任务。等待超时后复用任务 ID，不要重新提交。下载保存原始 ZIP 或 GLB，不自动解压。

## 当前模型

| 模型 | 能力 | 参考价格 |
|---|---|---:|
| Seed3D 2.0 | 单图生成 | ¥2.40 |
| Hyper3D Gen2 | 文本 / 单图 / 多视图 | ¥1.80 |
| Hitem3D 2.0 | 单图 / 多视图 | ¥5.80–13.05 |

费用以方舟控制台实际计费为准。

## DSH 原生工具

- skyforge_list_models
- skyforge_estimate_cost
- skyforge_generate（付费创建前需一次性审批）
- skyforge_task_status
- skyforge_download

## 项目结构

- src/core/：独立于 DSH 的生成核心与 Provider Registry。
- src/cli.js：命令行入口。
- src/dsh/：DSH Host 插件与原生工具。
- src/client/：DSH 桌面/Web 图形化配置页。
- lib/client.js：DSH 客户端模块加载的 factory bundle。
- providers/：各生成服务适配器。

未来计划：本地图片导入、GLB 自动解压与检查、Three.js 预览、Blender 建模工具、更多云端与本地供应商、MCP。

## 安全边界

- API Key 仅由 DSH Host 凭据服务读取；浏览器配置页只能写入和查看配置状态，不能读取密钥明文。
- 不自动重试付费任务。
- 生成前显示费用估算并要求一次性授权。
- 下载不覆盖已有文件。
- 图片上传到模型供应商前，应由用户明确授权。
