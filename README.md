# SkyForge · 天工

Agentic 3D Asset Creation Framework | 面向大模型的通用三维资产创作框架

**状态：v0.1 开发预览（alpha）**。不绑定任何供应商或 Harness。当前核心、CLI 与 DSH 原生工具通过离线测试；DSH 0.3.0-rc.1 Web 宿主已完成安装、启动与工具/Skill 注册验证；尚待真实方舟 API 联调。无 npm 正式发布。

## 快速开始

需要 Node.js 22+（推荐 24）。从仓库调用独立 CLI，无需 Python 或第三方 HTTP 库：

```sh
git clone https://github.com/Froler27/SkyForge.git
cd SkyForge
node src/cli.js models
node src/cli.js estimate --model hyper3d --prompt "A treasure chest"
npm test
```

### 配置 API（只在个人环境）

在火山方舟开通 Seed3D 2.0、Hyper3D Gen2、Hitem3D 2.0，并为宿主进程配置有权限的 `ARK_API_KEY`。不要提交或共享密钥。DSH 必须从配置了环境变量的终端启动。真实生成会产生费用。

PowerShell（仅当前进程）：

```powershell
$env:ARK_API_KEY = "<YOUR_KEY>"
$env:SKYFORGE_OUTPUT_DIR = "$HOME\SkyForgeAssets"
```

Bash：

```sh
export ARK_API_KEY='<YOUR_KEY>'
export SKYFORGE_OUTPUT_DIR="$HOME/SkyForgeAssets"
```

### CLI

```sh
node src/cli.js submit --model hyper3d --prompt "A treasure chest" --yes
node src/cli.js status --id cgt-EXAMPLE
node src/cli.js wait --id cgt-EXAMPLE
node src/cli.js download --id cgt-EXAMPLE --output ./skyforge-output
```

`--yes` 表示明确授权本次费用与输入图片传输；没有该参数则不会创建任务。提交返回真实 ID 后使用该 ID 替换示例。等待超时后复用任务 ID；不应重新提交付费任务。方舟通常提供 ZIP 下载包，本版本保存完整原始压缩包（若直接返回 GLB 则保存 GLB），不自动解压。

- Seed3D：单图，CLI 支持本地文件或 HTTPS URL。
- Hyper3D：英文文本或 1–5 图，CLI 支持本地文件或 HTTPS URL。
- Hitem3D：1–4 图，仅 HTTPS URL；多图显式设置 `--views 1111`（顺序前后左右，按实际视图设置）。TOS 自动上传暂未实现。

## DSH 原生插件

安装目标为支持 Cordis bundle 和 native approval API 的 DSH 0.2.x / 0.3.0 预发行版；已验证 0.3.0-rc.1 Web 宿主；其他版本尚未实测。源码安装：

```sh
dsh plugin --profile web add github:Froler27/SkyForge
dsh --profile web --dump-config
dsh web
```

或在已克隆仓库的父目录：
```sh
dsh plugin --profile web add ./SkyForge
```

插件通过 `dsh.bundle` / `cordis.patch.yml` 注册，不修改 DSH 本体。五个工具：`skyforge_list_models`、`skyforge_estimate_cost`、`skyforge_generate`、`skyforge_task_status`、`skyforge_download`。生成前调用 DSH 一次性原生审批；无审批应答时禁止付费请求。当前插件仅接收 HTTPS 图片地址，避免宿主越权读取本地文件；下载只能写入宿主配置的 SKYFORGE_OUTPUT_DIR，不能覆盖已有文件。内置 Skill 注册。

## 结构

- `src/core/`：无 DSH 依赖的可复用模型注册表、Ark 客户端、任务与下载。
- `src/cli.js`：命令行入口。
- `src/dsh/`：DSH native tools 与 skill。
- `tests/`：模拟网络与宿主测试。

核心采用 Node ESM，让 CLI 与 DSH 插件直接共享实现，避免双语言部署；未来可添加 Python SDK、MCP、Blender 工具和更多 provider。

## 计划与边界

- [x] Core / 三个 Ark 模型适配 / 费用估算 / 异步任务 / 文件下载 / CLI
- [x] DSH bundle / 原生 tool 注册 / 内置 Skill / 审批逻辑（mock 测试）
- [x] DSH 0.3.0-rc.1 Web 宿主安装、启动、工具及 Skill 注册测试
- [ ] 真实 API 集成测试（需要本地 API Key 和费用授权）
- [ ] DSH 本地图片输入、安全解压、TOS 临时 URL、任务持久化
- [ ] DSH Web 侧栏、Three.js 模型查看器、历史记录
- [ ] 通用 Tool Registry、Blender、其他供应商、MCP

方舟 API 文档：https://docs.volcengine.com/docs/ark/create-3d-generation-task-api?lang=zh 、https://docs.volcengine.com/docs/ark/shadoweye-create-3d-generation-task-api?lang=zh 、https://docs.volcengine.com/docs/ark/shumei-create-3d-generation-task-api?lang=zh 。

DSH 插件规范：https://github.com/deepseek-ai/deepseek-harness/blob/master/docs/user/develop/basic/publish.md 。
