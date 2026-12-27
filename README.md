# dsh-approve-for-me

中文 | [English](README.en.md)

[![npm](https://img.shields.io/npm/v/dsh-approve-for-me)](https://www.npmjs.com/package/dsh-approve-for-me)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

为 DeepSeek Harness 提供自动审批功能，采用偏保守的安全策略。

把 `git status` 加入规则后，代理查看仓库状态需要扩权时，插件会先检查风险，再请会话模型复核。通过后只批准本次请求。`git push` 等高风险操作仍由你确认。

## 安装到 Web

这份源码支持 DSH `0.3.0-rc.5` 和 `0.4.0-rc.1`，npm 上的插件 `0.3.3` 尚不包含这两版适配。这两版 DSH 要求 Node.js `^24.22.3 || >=26.13.1`。请准备好 pnpm `11.7.0`，下载或克隆本项目后，在项目根目录运行以下 PowerShell 命令。已有对应版本的 DSH 可跳过第一行。

```powershell
npm install -g @deepseek-ai/dsh@0.3.0-rc.5
pnpm install --frozen-lockfile
$tgz = npm pack --silent | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { throw "npm pack failed" }
dsh plugin --profile web add (Resolve-Path $tgz).Path
dsh web --host 127.0.0.1 --port 3080
```

下文列出的 DSH 0.1 版本，以及 `0.2.0-rc.2`、`0.2.1-rc.1`、`0.2.1-rc.5`、`0.2.2-rc.1`，可直接运行 `dsh plugin --profile web add dsh-approve-for-me@0.3.3`。

## 设置第一条规则

1. 在 Web 的 **Plugins** 中打开 **dsh-approve-for-me**。旧版入口为 **Settings → Plugins → Plugin configuration → Approve for me**。
2. 选择 Shell，填写 `git status` 并保存。使用 PowerShell 时，可以先添加 `Get-Location`。
3. 在目标代理或会话的 **Access** 中选择 **Approve for me**。

**默认规则为空。** 只有当前预设生效、命令匹配规则，而且 DSH 发起扩权请求时，插件才有机会自动批准。沙箱内原本就能运行的命令不会触发复核。

<img width="560" alt="Approve for me 设置页面" src="https://github.com/user-attachments/assets/ba3df97b-3d35-47b7-a8a4-cd7772c48eb6" />

## 哪些请求还会问我？

假设只添加了一条 Shell 规则 `git status`：

| 命令 | 处理方式 |
| --- | --- |
| `git status --short` | 前缀匹配，通过固定风险检查后进入模型复核 |
| `git diff` | 未匹配，交给你确认 |
| `git status && git diff` | 第二段未匹配，整条命令交给你确认 |
| `git push` | 即使另加同名规则，也要人工确认 |

插件按解析后的命令和参数逐项匹配前缀，后面可以追加参数。Shell 和 PowerShell 分开配置。尽量写明子命令和路径，例如 `Get-Content -LiteralPath README.md`，避免只写 `git` 或 `npm`。

### 复核模式

| `mode` | 行为 |
| --- | --- |
| `rules-and-llm`（默认） | 通过固定检查和规则匹配后，还需模型明确返回 `allow` |
| `rules-only` | 通过固定检查和规则匹配后，批准当前请求一次，不调用模型 |

模型只能收紧规则。默认沿用当前会话的模型；要指定其他模型，同时填写 `reviewer.provider` 和 `reviewer.model`。模型不可用、超时、取消或返回内容无效时，仍由你确认。保存设置只影响后续请求。

### 安全与隐私

- 插件只处理能对应到当前本地 Bash 或 PowerShell 调用的扩权请求。指定执行主机（`host`）的请求、无法解析的命令、常见的文件写入、凭据访问和动态执行等操作交回 DSH 人工审批。
- 模型复核会把命令、扩权理由和部分会话内容发给所选服务商。插件限制输入长度、分开处理工具数据和会话说明，并遮盖常见凭据。复核模型不能调用工具。若不想发送这些内容，选择 `rules-only`。
- 这是第三方插件，未经独立安全审计，不提供担保。风险检查无法覆盖所有参数和运行环境。请只添加你了解的命令，重要操作保留人工审批。

## 其他 Profile 与升级

插件按 Profile 安装和配置。使用 Headless 时，把安装命令中的 `--profile web` 换成 `--profile headless`，再按下方 YAML 示例配置。

升级前先停止正在运行的 Host。使用源码包时，重新打包并安装；使用已发布的兼容版本时，执行以下命令。确认版本后重启 Host，再刷新页面。

```powershell
dsh plugin --profile web add dsh-approve-for-me@latest
dsh plugin --profile web list dsh-approve-for-me --depth 0
```

如果仍显示旧版本，用 `@<version>` 指定已发布的版本。要卸载，运行 `dsh plugin --profile web remove dsh-approve-for-me`。

## 手动配置

DSH 0.2 及以上版本使用 `$DSH_HOME/profiles/<profile>/cordis.patch.yml`。把下面的配置合并到已有的 `approve-for-me` 条目中，保留其他条目。DSH 0.1 则把 `config` 下的字段放在 `$DSH_HOME/settings.yaml` 的 `approve-for-me:` 下。

```yaml
- id: approve-for-me
  config:
    version: 1
    mode: rules-and-llm
    rules:
      commandPrefixes:
        - tool: shell
          prefix: git status
        - tool: shell
          prefix: git diff
        - tool: pwsh
          prefix: Get-Content -LiteralPath README.md
      reviewerInstructions: >-
        Only allow read-only repository inspection.
    reviewer:
      timeoutMs: 30000
    limits:
      trustedTranscriptChars: 12000
      untrustedToolDataChars: 8000
      reviewerOutputChars: 2000
```

需要固定模型时，在上述 `config` 内同时设置 provider 和 model：

```yaml
reviewer:
  provider: your-provider-id
  model: your-model-id
  timeoutMs: 30000
```

### 字段与限制

| 字段 | 默认值 | 限制 |
| --- | --- | --- |
| `mode` | `rules-and-llm` | `rules-only` 或 `rules-and-llm` |
| `rules.commandPrefixes` | `[]` | 最多 200 条；`tool` 为 `shell` 或 `pwsh` |
| 单条 `prefix` | 无 | 一个非空字面命令分段，最多 1000 字符 |
| `rules.reviewerInstructions` | `''` | 最多 8000 字符 |
| `reviewer.provider` / `reviewer.model` | 当前会话 | 同时填写或同时省略 |
| `reviewer.timeoutMs` | `30000` | 1000 到 120000 毫秒 |
| `limits.trustedTranscriptChars` | `12000` | 256 到 100000 字符 |
| `limits.untrustedToolDataChars` | `8000` | 256 到 100000 字符 |
| `limits.reviewerOutputChars` | `2000` | 256 到 100000 字符 |

## 常见问题

| 现象 | 处理方式 |
| --- | --- |
| 找不到预设或设置页 | 确认打开的是已认证的 Web 页面，运行 `dsh --profile web --dump-config` 检查插件和预设是否已加载 |
| 规则已保存，仍需确认 | 检查当前预设、工具类型、每段命令和模型设置。规则不能绕过固定风险检查 |
| 保存时提示修订冲突 | 重新加载最新设置，再编辑并保存 |
| 安装提示版本不兼容 | 对照下方列表检查 DSH 和插件版本。旧版 npm 包不包含当前源码的全部适配 |

## 兼容版本

以下是源码支持的 DSH 版本。插件要求 Node.js `^22.19.0 || >=24.0.0`，还须满足所选 DSH 版本的要求。

- DSH 0.4: `0.4.0-rc.1`
- DSH 0.3: `0.3.0-rc.5`
- DSH 0.2: `0.2.0-rc.2`、`0.2.1-rc.1`、`0.2.1-rc.5`、`0.2.2-rc.1`、`0.2.2-rc.5`、`0.2.3-alpha.2`
- DSH 0.1: `0.1.1-rc.2`、`0.1.2-rc.1`、`0.1.5-rc.2`

## 开发与验证

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm test:coverage
npm pack --dry-run --json --ignore-scripts
```

需要针对指定 Harness 源码检出目录运行客户端测试时：

```powershell
$env:DSH_HARNESS_ROOT = 'H:\path\to\deepseek-harness'
$env:DSH_HARNESS_TSCONFIG = 'H:\path\to\deepseek-harness\tsconfig.base.json'
pnpm test
```

设置 `DSH_HARNESS_ROOT` 后，可执行 `pnpm typecheck:harness` 进行 Harness 源码类型检查。生成的临时 tsconfig 已被 Git 忽略。运行时验证应使用新的隔离 `DSH_HOME`。

## 安全与许可证

请通过 GitHub Security Advisories 私下报告漏洞。不要提交 API key、凭据、完整提示词、私有路径或未脱敏的工具参数。详见 [SECURITY.md](SECURITY.md)。

本项目使用 [MIT License](LICENSE)。
