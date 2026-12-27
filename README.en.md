# dsh-approve-for-me

[中文](README.md) | English

[![npm](https://img.shields.io/npm/v/dsh-approve-for-me)](https://www.npmjs.com/package/dsh-approve-for-me)
[![license](https://img.shields.io/badge/license-MIT-green)](LICENSE)

Conservative automatic approval for DeepSeek Harness.

Suppose you want your agent to check the repository status with fewer prompts but still ask before pushing. Add `git status` to the rules. When the command triggers a sandbox escalation, the plugin checks the request and, by default, asks the session model to review it. Approval applies to that request only. You still decide whether to allow high-risk operations such as `git push`.

## Install for Web

This source tree supports DSH `0.3.0-rc.5` and `0.4.0-rc.1`. Plugin version `0.3.3` on npm predates both updates. Both DSH releases require Node.js `^24.22.3 || >=26.13.1`. Install pnpm `11.7.0`, download or clone this repository, and run these PowerShell commands from its root. Skip the first line if you already have a compatible DSH version.

```powershell
npm install -g @deepseek-ai/dsh@0.3.0-rc.5
pnpm install --frozen-lockfile
$tgz = npm pack --silent | Select-Object -Last 1
if ($LASTEXITCODE -ne 0) { throw "npm pack failed" }
dsh plugin --profile web add (Resolve-Path $tgz).Path
dsh web --host 127.0.0.1 --port 3080
```

For the DSH 0.1 releases listed below and `0.2.0-rc.2`, `0.2.1-rc.1`, `0.2.1-rc.5`, or `0.2.2-rc.1`, run `dsh plugin --profile web add dsh-approve-for-me@0.3.3`.

## Set up your first rule

1. Open **Plugins → dsh-approve-for-me** in Web. On older versions, use **Settings → Plugins → Plugin configuration → Approve for me**.
2. Select Shell, enter `git status`, and save. For PowerShell, try `Get-Location` instead.
3. Choose **Approve for me** under **Access** for the agent or session.

**The rule list starts empty.** Automatic approval requires an active preset, a matching rule, and a sandbox escalation request from DSH. Commands that already run inside the sandbox need no review.

<img width="560" alt="Approve for me settings page" src="https://github.com/user-attachments/assets/ba3df97b-3d35-47b7-a8a4-cd7772c48eb6" />

## When will DSH still ask me?

With just one Shell rule, `git status`:

| Command | What happens |
| --- | --- |
| `git status --short` | The prefix matches. The model reviews the request if the fixed risk checks pass. |
| `git diff` | No rule matches. DSH asks you. |
| `git status && git diff` | The second segment has no match. You decide on the entire command. |
| `git push` | DSH asks you even if you add a matching rule. |

Prefixes match parsed command tokens and allow additional arguments. Configure Shell and PowerShell separately. Include subcommands and paths, such as `Get-Content -LiteralPath README.md`. Avoid broad prefixes like `git` or `npm`.

### Review modes

| `mode` | Behavior |
| --- | --- |
| `rules-and-llm` (default) | Requires an explicit model response of `allow` after passing fixed checks and command rules |
| `rules-only` | Approves the current request once after passing fixed checks and command rules, without calling a model |

The model can only narrow what the rules allow. It defaults to the session model. To choose another, set both `reviewer.provider` and `reviewer.model`. If the model is unavailable, times out, is cancelled, or returns invalid output, DSH asks you. Saving changes affects future requests only.

### Security and privacy

- The plugin only handles escalations it can associate with the current local Bash or PowerShell call. DSH asks you about requests targeting an execution host (`host`), unparseable commands, common file writes, credential access, and dynamic execution.
- Model review sends the command, justification, and part of the conversation to the selected provider. The plugin caps input length, separates tool data from conversation instructions, and masks common credential patterns. The reviewer has no tools. Choose `rules-only` to skip sending this data for review.
- This third-party plugin has not undergone an independent security audit and comes without warranty. Risk checks cannot cover every argument or environment. Add only commands you understand and keep sensitive operations subject to manual approval.

## Other profiles and upgrades

Install and configure each profile separately. For Headless, replace `--profile web` with `--profile headless` in the install command and use the YAML example below.

Stop the running Host before upgrading. For a source install, rebuild and reinstall the tarball. For a compatible npm release, use the commands below. Check the version, restart the Host, and refresh the page.

```powershell
dsh plugin --profile web add dsh-approve-for-me@latest
dsh plugin --profile web list dsh-approve-for-me --depth 0
```

If the old version persists, specify a published version with `@<version>`. To uninstall, run `dsh plugin --profile web remove dsh-approve-for-me`.

## Manual configuration

On DSH 0.2 and later, merge the following settings into the existing `approve-for-me` entry in `$DSH_HOME/profiles/<profile>/cordis.patch.yml`. Keep other entries intact. On DSH 0.1, put the fields inside `config` under `approve-for-me:` in `$DSH_HOME/settings.yaml`.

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

To pin a model, set both provider and model within the `config` above:

```yaml
reviewer:
  provider: your-provider-id
  model: your-model-id
  timeoutMs: 30000
```

### Fields and limits

| Field | Default | Constraint |
| --- | --- | --- |
| `mode` | `rules-and-llm` | `rules-only` or `rules-and-llm` |
| `rules.commandPrefixes` | `[]` | At most 200 entries; `tool` is `shell` or `pwsh` |
| One `prefix` | None | One non-empty literal command segment, up to 1,000 characters |
| `rules.reviewerInstructions` | `''` | Up to 8,000 characters |
| `reviewer.provider` / `reviewer.model` | Current session | Set both or omit both |
| `reviewer.timeoutMs` | `30000` | 1,000 to 120,000 milliseconds |
| `limits.trustedTranscriptChars` | `12000` | 256 to 100,000 characters |
| `limits.untrustedToolDataChars` | `8000` | 256 to 100,000 characters |
| `limits.reviewerOutputChars` | `2000` | 256 to 100,000 characters |

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Missing preset or settings page | Open an authenticated Web session. Run `dsh --profile web --dump-config` to check for the plugin and preset. |
| DSH still asks after saving | Check the preset, tool, each command segment, and model settings. Rules cannot override fixed risk checks. |
| Revision conflict | Reload the latest settings, edit them, and save again. |
| Incompatible version | Check the versions below. Older npm releases do not support every version in this source tree. |

## Compatible versions

The source tree supports the following DSH versions. Use Node.js `^22.19.0 || >=24.0.0` and satisfy the requirements of your DSH release.

- DSH 0.4: `0.4.0-rc.1`
- DSH 0.3: `0.3.0-rc.5`
- DSH 0.2: `0.2.0-rc.2`, `0.2.1-rc.1`, `0.2.1-rc.5`, `0.2.2-rc.1`, `0.2.2-rc.5`, `0.2.3-alpha.2`
- DSH 0.1: `0.1.1-rc.2`, `0.1.2-rc.1`, `0.1.5-rc.2`

## Development and verification

```powershell
pnpm install --frozen-lockfile
pnpm check
pnpm test:coverage
npm pack --dry-run --json --ignore-scripts
```

To run client tests against a specific Harness source checkout:

```powershell
$env:DSH_HARNESS_ROOT = 'H:\path\to\deepseek-harness'
$env:DSH_HARNESS_TSCONFIG = 'H:\path\to\deepseek-harness\tsconfig.base.json'
pnpm test
```

After setting `DSH_HARNESS_ROOT`, run `pnpm typecheck:harness` for typechecking against Harness source. The generated temporary tsconfig is ignored by Git. Use a fresh, isolated `DSH_HOME` for runtime verification.

## Security and license

Report vulnerabilities privately through GitHub Security Advisories. Do not submit API keys, credentials, complete prompts, private paths, or unredacted tool arguments. See [SECURITY.md](SECURITY.md).

Licensed under the [MIT License](LICENSE).
