# personalFinance

## 本地单机版使用指南

这是在本机浏览器使用的单用户程序。服务只监听 IPv4 回环地址，同一台电脑上的其他进程也可能访问它。请使用受信任的个人电脑和受保护的系统账户，勿做端口转发或公开部署。无需注册、登录或配置密钥。

### 首次安装

安装 Node.js 24.22.1 或更新的 24.x。解压源码后在仓库根目录打开 PowerShell 或终端。若尚未安装指定版本的 pnpm，先运行 `npm install --global pnpm@11.25.0`。安装依赖时需要联网。

```sh
pnpm install --frozen-lockfile
pnpm build
```

### 日常启动与停止

- Windows 双击 [scripts/FinPath.bat](scripts/FinPath.bat)。等浏览器打开后保留第一个窗口。重复双击会检查同端口的单机实例并再次打开页面，不启动第二个服务。浏览器未自动打开时访问 <http://127.0.0.1:8787/>。
- 所有平台均可在仓库根目录运行 `pnpm start`，再访问上述地址。无需启动 Vite。首次使用在「管理账户与期初余额」创建资产或负债账户，再按需创建同币种的收入和支出账户。
- 在服务窗口按 Ctrl+C 停止。关闭网页不会停止服务。若端口被其他程序占用，启动器不会打开该程序。可在 PowerShell 设置 `$env:PORT='8877'` 后运行 `.\scripts\FinPath.bat`，按窗口中的地址访问。
- 更换文件或模式前先停止原实例。PowerShell 设置 `$env:FINPATH_DEMO='true'` 再运行 `pnpm start` 可体验演示模式，独立文件在数据库路径末尾追加 `.demo.sqlite3`。关闭该终端后用新终端正常启动即可回到日常库。

### 备份与更新

数据路径和旧版迁移详见下方「单机数据库位置与旧库迁移」。已有库启动前的快照存放在数据库同目录的 `backups/` 下。请将备份另存到受保护的位置，避免同步到公开目录。网页「数据导出与备份」中的 JSON 和 CSV 用于财务数据交换，完整回退请用 SQLite 快照。

更新前先停止服务，用 SQLite 工具的 `.backup` 命令将当前库备份到一个新的文件名，并保留旧版源码。更新源码后重新执行安装和构建命令，启动并核对账户与余额。回退时停止服务，使用旧版源码和备份副本，在 PowerShell 指定 `$env:FINPATH_SQLITE_PATH='D:\FinPath\rollback.sqlite3'` 再启动。不要覆盖现用文件。

## FinPath

FinPath is the working name of a goal-driven personal and household finance
application. The GitHub repository remains `personalFinance`; trademark
availability for the working name has not been verified.

The intended scope combines financial records (accounts, transactions, budgets,
assets and liabilities), goal planning, explainable funding recommendations,
forecasting and scenario comparisons. The initial target is a responsive web
application with a simple default experience and optional features. Windows
desktop and WeChat mini program support are possible later targets.

## Current stage

`M00-BOOTSTRAP-000` established the repository structure and working protocol.
`M00-01` adds a pnpm workspace and strict TypeScript compilation for six packages.
`M00-02` adds a local React/Vite page that checks the Hono API and lets the
developer retry when the service is unavailable. See [project status](docs/PROJECT-STATUS.md).
`M00-03` adds shared Zod contracts, versioned health requests and typed errors;
implementation checks and the human contract review passed on 2026-10-31.
`M00-04` adds a default-deny auth boundary and an explicit local-only synthetic
identity. Its automatic checks passed; the user waived its manual checkpoint.
`M00-05` establishes Biome formatting/lint, Vitest API smoke, Playwright browser
smoke and a Windows/Linux CI workflow. Local verification and remote CI are
recorded separately in project status and the exact commit's Actions run.

The user designated [.ai/FinPath_Delivery2_v1](.ai/FinPath_Delivery2_v1/START-HERE.md)
as the source for the delivered PRD, architecture, algorithms and 53-Step task
order. Each implementation Step requires its own authorization.

## Tentative technology direction

The preferred stack is TypeScript in strict mode, React + Vite, Hono, Drizzle,
SQLite-compatible Cloudflare D1, Zod, Vitest and Playwright. The intended
architecture is a modular monolith with explicit contracts and a testable,
platform-neutral domain core. The local Hono app exposes a Fetch handler. A
separate Node adapter starts the development listener on Windows.
Tauri and Taro may be evaluated for later platforms.

## Repository structure

```text
apps/web/               React/Vite web app and connectivity checks
apps/api/               Hono health route, local listener and route tests
packages/core/         Platform-neutral auth ports; future domain logic
packages/contracts/    Shared Zod health/error contracts and validation
packages/persistence/  Future persistence adapters
packages/ui/           Future shared UI components
.ai/FinPath_Delivery2_v1/docs/   Delivered specifications and proposed decisions
.ai/FinPath_Delivery2_v1/tasks/  Authoritative Step order and specifications
docs/PROJECT-STATUS.md Current state, blockers and verification evidence
tasks/                 Navigation to the delivery task index
tests/                 Workspace/compiler checks, harness probes and browser smoke
AGENTS.md              Repository-wide agent protocol
```

The root specification directories retain their bootstrap placeholders; the
delivered documents remain in `.ai/FinPath_Delivery2_v1/` rather than being copied.

## Windows development setup

Pinned tooling: Node **24.22.1** (`.node-version`), pnpm **11.25.0**
(`packageManager`), TypeScript **6.0.3** (exact dependency and lockfile).
The supported Node engine is `>=24.22.1 <25`; use the pin for reproducible work.
Node 20 is not supported. Node 24 is an LTS release line; see the
[Node release table](https://nodejs.org/en/about/previous-releases).

If you use fnm, select the pinned Node version in PowerShell:

```powershell
fnm env --shell power-shell | Out-String | Invoke-Expression
fnm install 24.22.1
fnm use 24.22.1
```

Use pnpm 11.25.0. If it is not installed, `npm install --global pnpm@11.25.0`
installs that exact version; this global install was not performed by M00-01.
Then, from the repository root:

```powershell
node --version
pnpm --version
pnpm install --frozen-lockfile
pnpm format:check
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm exec playwright install chromium
pnpm test:e2e
```

`typecheck` compiles the six TypeScript projects into their ignored `dist/`
directories. `build` also writes the web bundle to `apps/web/build/`. `test`
builds first, then runs the retained 48 Node regressions, Vitest API smoke and
isolated harness failure probes. The full command set is described below.

Workspace dependencies use `workspace:*` and matching TypeScript references.
The core package has no dependencies, browser globals or Node ambient types.
Web/UI use DOM types for rendering. The API enables Fetch/Web API declarations
needed by Hono and Node types for its local listener. See
[pnpm workspaces](https://pnpm.io/workspaces) and
[TypeScript project references](https://www.typescriptlang.org/docs/handbook/project-references.html).
The contracts package enables DOM declarations for the standard `URL` type used
in Zod's declarations; it uses no browser-only runtime APIs. Core stays isolated.

## Run the local web app and API (M00-02)

From the repository root in PowerShell, run `pnpm dev` to start both services.
The root dev commands build shared contracts before starting either service.
Open [FinPath in the browser](http://127.0.0.1:5173/). The connection card
should show **服务已连接**. Vite forwards the browser's same-origin `/api/v1/health`
request to the API on loopback port 8787. To check both paths in another shell:

```powershell
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8787/api/v1/health).Content
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5173/api/v1/health).Content
```

Both return HTTP 200 and `{"status":"ok","service":"finpath-api"}`. Press
`Ctrl+C` in the launching shell to stop the pair. If either port is occupied,
check which service owns it before starting FinPath.
The original `/health` path remains available. The stateless
`POST /api/v1/health/check` example accepts JSON `{"check":"health"}`;
invalid bodies or unknown query fields return typed 400 errors. See the
[approved M00-03 contract](.ai/FinPath_Delivery2_v1/docs/architecture/API.md#m00-03-foundation-contract)
for exact shapes, error codes and compatibility rules.

To check failure and recovery, start `pnpm dev:web` and `pnpm dev:api` in two
separate PowerShell terminals instead of using the shared launcher. With the
page open, press `Ctrl+C` in the API terminal, then choose **重新检查**. Expect
**暂时无法连接**. Run `pnpm dev:api` again and choose **重新检查** on the same
page. Expect **服务已连接**. Stop both commands with `Ctrl+C`. Human reviewers
record the revision, date, browser and outcome in the M00-02 UX checklist.

## Local authentication smoke (M00-04)

Normal startup keeps mock auth off. Public health still returns 200;
`GET /api/v1/private/health` returns the typed 401 `UNAUTHENTICATED` response.
To exercise the synthetic local identity, open a fresh PowerShell at the repo
root and explicitly opt in for that shell only:

```powershell
$env:APP_ENV = 'development'
$env:NODE_ENV = 'development'
$env:MOCK_AUTH = 'true'
pnpm dev
```

In another shell, check the direct and proxied protected routes:

```powershell
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8787/api/v1/private/health).Content
(Invoke-WebRequest -UseBasicParsing http://127.0.0.1:5173/api/v1/private/health).Content
```

Both return `{"status":"ok","service":"finpath-api"}`. The provider supplies
only the fixed synthetic actor/workspace; request fields cannot select another
identity. Use the documented `127.0.0.1` origins. Stop with Ctrl+C and close the
test shell to discard its flags. No persistent environment setting is changed.

Production/preview/staging or conflicting flags refuse to start mock mode.
The portable handler stays anonymous and rejects deployment bindings that try
to activate it. Do not expose local mock through public hosting or a tunnel.
See the exact [auth contract](.ai/FinPath_Delivery2_v1/docs/architecture/API.md#m00-04-local-authentication-boundary)
and [security boundary](.ai/FinPath_Delivery2_v1/docs/architecture/SECURITY.md#m00-04-local-mock-boundary).

## Test harness and CI (M00-05)

Run these commands from the repository root in PowerShell. All checks are
non-interactive and return nonzero on failure; no retry may hide a flaky check.
Repository `.gitattributes` keeps text checkouts as LF on Windows and Linux,
matching EditorConfig/Biome without changing the user's global Git settings.

| Command | Scope |
| --- | --- |
| `pnpm format:check` / `pnpm format` | Check / apply Biome formatting to application/package code, tests and root JS/JSON config. Generated files and Delivery2 materials are excluded. |
| `pnpm lint` | Biome recommended rules, with warnings treated as errors. |
| `pnpm typecheck` / `pnpm build` | Strict six-package TypeScript compilation / compilation plus Vite web bundle. |
| `pnpm test` | Build, 48 retained Node regressions, three Vitest API checks, two harness checks. Includes production/preview/staging mock startup rejection. |
| `pnpm test:unit` | Vitest `*.vitest.test.ts` / `*.vitest.test.mjs` under apps, packages or tests; run build first for compiled workspace imports. |
| `pnpm test:regression` / `pnpm test:harness` | Existing Node suites / real runner, lint and formatter rejection probes; normally invoked by `pnpm test`. |
| `pnpm test:e2e` | Build and six Playwright Chromium cases across desktop and 390×844: connection, keyboard retry, outage/recovery and live direct/proxy API checks. |

Install the pinned browser once with `pnpm exec playwright install chromium`.
Linux CI uses `pnpm exec playwright install --with-deps chromium`. Playwright
starts the compiled API on `127.0.0.1:8787` and built web preview on
`127.0.0.1:4173`, using explicit development flags with MOCK_AUTH=false. It never
reuses an existing server and cleans up its own processes. Stop your dev server
before running E2E; an occupied port is an error, not permission to kill its owner.
The outage case aborts only that browser's request, then recovers through the
real proxy/API. It does not change the machine's network configuration.

HTML reports are local under ignored `playwright-report/`; failure traces and
screenshots go under ignored `test-results/`. View locally with
`pnpm exec playwright show-report`. Fixtures are synthetic. Temporary negative
probes are cleaned in `finally` and ignored if interrupted; they must never be
committed. Focused-only Vitest/Playwright tests and empty Vitest suites fail.

The [CI workflow](.github/workflows/ci.yml) runs the same gates on Ubuntu and
Windows for pushes and pull requests. It pins official Actions by commit,
reads Node/pnpm versions from the repository, uses a frozen install and only
`contents: read`. It has no deployment step, secrets or published test artifacts.
Both `verify (ubuntu-latest)` and `verify (windows-latest)` must succeed for the
exact delivered SHA. Adding this workflow does not configure remote branch
protection, imply a green run, or grant release approval.

Tool references: [Biome configuration](https://biomejs.dev/reference/configuration/),
[Vitest](https://vitest.dev/guide/) and
[Playwright web servers](https://playwright.dev/docs/test-webserver).

## Resuming work

Read [AGENTS.md](AGENTS.md), [project status](docs/PROJECT-STATUS.md) and the
[delivery task index](.ai/FinPath_Delivery2_v1/tasks/INDEX.md). M00-05 is locally
Verified; both exact-SHA CI matrix jobs must pass after push before closing M00.
The next suggested task is `M01-01`, requiring a new instruction. Read only the
current task's required sources and code. A delivered file is not permission to execute it.

The local project remains at `D:\myWORK\project\finpath`. A separate Windows
environment task configured fnm's persistent default as Node 24.22.1 and pnpm
11.25.0 while preserving Node 20. M00-01 delivery checks pass in the normal
PowerShell environment. Other checkouts should select the pinned versions above.

Use synthetic financial fixtures only. Keep credentials, real financial data,
imports, exports, databases and backups out of Git. Production release requires
authentication, tenant authorization, privacy and backup/restore verification.

### 单机数据库位置与旧库迁移

先停止旧版 FinPath，再从仓库根目录执行 `pnpm build` 和 `pnpm start`。默认数据库如下。

- Windows · `%APPDATA%\FinPath\finpath.sqlite3`
- macOS · `~/Library/Application Support/FinPath/finpath.sqlite3`
- Linux · `$XDG_DATA_HOME/FinPath/finpath.sqlite3`，未配置时用 `~/.local/share/FinPath/finpath.sqlite3`

首次启动会建目录并迁移。若仓库的 `.local-data/finpath.sqlite3` 存在而新位置尚无库，单机入口用 SQLite 复制已提交数据，含 WAL，检查完整性和外键后再启用副本。原库保留。两处都有库时只打开新位置，不合并。开发命令的默认库另存为 `.local-data/development.sqlite3`。

用 `FINPATH_SQLITE_PATH` 指定其他文件会跳过自动导入。回退前停服，妥善保存当前库和备份，再将该变量指向旧库的独立副本。使用 SQLite 备份工具制作副本，勿在运行中只复制主文件。旧版不会自动获得迁移后的新增记录。若目标文件系统不支持硬链接，可用 SQLite 的 `.backup` 命令复制到不存在的新文件，再指定该文件。请勿把数据库或备份提交到仓库。

### 完整备份与受控恢复

在单机网页展开「数据导出与备份」，点击「下载完整 SQLite 备份」。程序在备份目录保留一份，并向浏览器提供相同文件。文件未加密，含全部本机财务数据。请保留原文件名，将副本保存在受保护的其他介质。

- 已有库每次启动迁移前自动备份，默认目录为数据库旁的 `backups/`。可在启动前设置 `FINPATH_BACKUP_DIR` 指向专用目录。`FINPATH_BACKUP_KEEP` 可设为 1 到 365，默认启动和写前快照各保留最近 7 份。更早的移到 `archive/`，手动导出和恢复前快照不轮换。归档仍占用磁盘，请定期检查空间。
- 停止其他写入、关闭其他标签页。点击「查看可恢复备份」，按时间与类型选择快照，再点击「校验所选快照」。核对账户、交易、目标和预算版本数。取消不会改库。确认后当前状态会先另存，再切换并刷新。若期间有改动或超过五分钟，需重新校验。
- 撤销恢复时，选择上一次操作生成的「恢复前」快照，按同样步骤恢复。若校验或写入失败，请先核对当前数据。若服务拒绝访问，停服并保留所有文件，用恢复前快照的独立副本按上方回退步骤启动。
- 网页只接受同路径标识、同结构和本工作区的托管快照。可将自己导出的原名文件或归档副本放回原备份目录，勿覆盖同名文件。迁往新机器或不同数据库路径时，停服后将可信备份复制为一个新的数据库文件，用 `FINPATH_SQLITE_PATH` 指向该副本。不要打开来历不明的数据库。
