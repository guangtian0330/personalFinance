# FinPath project status

Updated: 2026-12-12 (America/Toronto).

## Current stage

## 本地优先单机版

实现集成 **10/10 Integrated**（LOCAL-01 至 LOCAL-10）。各项实现 PR 与同一提交的 Ubuntu、Windows 检查见下方。Muse（电子谦哥，用户委派）的体验清单待回传，未计为人工体验通过。Windows CI 验证了批处理复用实例，桌面双击与浏览器唤起待实机核验。仅限本机单用户，未授权生产发布。

独立于原 53 Step。仅限合成数据，不装配 Better Auth，不发布。

### LOCAL-01 · 账户管理与期初余额

Integrated · [PR #99](https://github.com/guangtian0330/personalFinance/pull/99) 合并 `0048c7bc19d863caf5f48a5c19930f25f84431a6`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49053130535) 通过 `28ad611d7d7f7b9b612bdbc3da15b1028abe4f27`，独立复审通过。 `codex/local-accounts` · ADR-0031 · Muse 代决，用户授权。按长期预授权执行增量账户 API。期初资产与欠款双分录，归档可恢复，CSV 并发归档返回 409 且整批回滚。Linux 格式、lint、类型、构建、全量测试、账本回归与 42 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：创建资产和负债并核对期初，改名，非零归档拒绝，零余额归档恢复，刷新与键盘窄屏。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-02 · 退款、冲正与信用卡还款

Integrated · [PR #101](https://github.com/guangtian0330/personalFinance/pull/101) 合并 `31137bc7cbbd65e35a5c19c25bdee5604b928afd`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49054458981) 通过 `23b59d169dfb3bca7391a48285542d63e1ae7b7b`，独立复审通过。 `codex/local-corrections` · ADR-0032 · Muse 代决，用户授权。按长期预授权执行，新增退款、冲正与还款入口，复用核心与事务，写前备份。修正复审发现的历史超退风险，补跨期回填回归。Linux 格式、lint、类型、构建、全量测试（含 Vitest 129 条）、独立账本回归与 44 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：跨期退款、重复冲正、信用卡还款、窄屏和键盘操作。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-03 · 预留、释放与重新分配

Integrated · [PR #103](https://github.com/guangtian0330/personalFinance/pull/103) 合并 `0df7f533441565a6c6e2b7c2a93065b57bdfec22`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49055786826) 通过 `074af6749507f27edf35aa5b3d457ad4e7eede98`，独立复审通过。 `codex/local-reservations` · ADR-0033 · Muse 代决，用户授权。按长期预授权执行，复用预留事件，确认前检查版本并备份，展示总额和缺口，受限资产与负债不计入可预留金额。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 46 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：核对预留、释放、重新分配、受限资产与超额缺口，检查键盘与窄屏。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-04 · 年度预算与版本历史

Integrated · [PR #105](https://github.com/guangtian0330/personalFinance/pull/105) 合并 `57ba7220f5629923b5238ab2b2af3a30a36bef5a`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49056970272) 通过 `6bd9f1c68af459db6a19fcf4a0212b4b847b9f54`，独立复审通过。 `codex/local-annual-budget` · ADR-0034 · Muse 代决，用户授权。依据 ADR-0003 延用既有合同。年度与月度独立，历史只读，验证建稿与激活前的备份。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 48 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：切换年和月、查看多版历史、重载核对金额和键盘展开。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-05 · 分类加载、零分配与对比度

Integrated · [PR #107](https://github.com/guangtian0330/personalFinance/pull/107) 合并 `8cb626780cc706c3e1415436efffabf4bb1575c2`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49058132565) 通过 `4e57ac9c81f15bc9871889b1d68a2accedf11634`，独立复审通过。 `codex/local-ux` · ADR-0035 · Muse 代决，用户授权。独立加载支出分类并提示未归类影响，零分配说明和小标签 AA 对比度已通过桌面与窄屏验证。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 52 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：预算未打开时首笔支出归类、无分类提示、零分配与标签可读性。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-06 · 单进程网页服务

Integrated · [PR #109](https://github.com/guangtian0330/personalFinance/pull/109) 合并 `d58f5d2ead5f3238b0c36f827cdcc2f59e6daa84`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49059440036) 通过 `bc8115c2d9d9bd5007cb21ec2897a703946f308c`，独立复审通过。 `codex/local-server` · ADR-0036 · Muse 代决，用户授权。pnpm build 后 pnpm start 实测同进程同端口网页及 API，SPA 路由、资源缺失、异源拒绝和指定本机端口回归通过。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 52 条浏览器用例通过。单机 owner 在第 8 项接入。

Muse（电子谦哥，用户委派）待验清单：本机网页打开、深链接刷新及同源 API。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-07 · 用户目录与旧库迁移

Integrated · [PR #111](https://github.com/guangtian0330/personalFinance/pull/111) 合并 `42f4483158bbfc8abea419b6c3bed1347859a660`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49131988262) 通过 `f83c03b4b3ca115f0899c7f71d120f67509c233e`，独立复审通过。 `codex/local-data` · ADR-0037 · Muse 代决，用户授权。用户目录、路径覆盖、WAL 一致迁移及写前备份。旧库残留旁文件时拒绝空库启动，既有目标不覆盖。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 52 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：首次启动目录、旧库记录、覆盖路径和再次启动后数据一致性。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-08 · 单机身份与空工作区

Integrated · [PR #113](https://github.com/guangtian0330/personalFinance/pull/113) 合并 `de7e8fa14c5958cfc295b8a8e735f8acd98d20b5`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49134077438) 通过 `403fbb0330ee0e97658779e2b7de48902d6c0198`，独立复审通过。 `codex/local-owner` · ADR-0038 · Muse 代决，用户授权。单机 owner 空库、基础分类、旧库隔离、撤权拒绝和显式演示库，未装配 Better Auth。Linux 格式、lint、类型、构建、全量测试（Vitest 138）、独立账本回归与 54 条浏览器用例通过。

Muse（电子谦哥，用户委派）待验清单：空库创建首个账户、演示模式隔离、重启持久化、无登录请求。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-09 · Windows启动器与使用指南

Integrated · [PR #115](https://github.com/guangtian0330/personalFinance/pull/115) 合并 `5a7ebbffb1989a50ed65ec074c14608a7b9a1d4b`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49137244631) 通过 `dcd71bd245f03afcbc64040c05dd263b18aa7c20`，独立复审通过。 `codex/local-launcher` · ADR-0039 · Muse 代决，用户授权。脚本复用已就绪实例，检查端口冲突、重启和预连接停服，README 补安装、备份与回退。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 54 条浏览器用例通过。Windows 批处理复用由 CI 验证。

Muse（电子谦哥，用户委派）待验清单：Windows 双击启动、浏览器自动打开、重复启动不冲突、Ctrl+C 停止后重启。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### LOCAL-10 · 自动备份与受控恢复

Integrated · [PR #117](https://github.com/guangtian0330/personalFinance/pull/117) 合并 `11d8bc90e76204c1d0cd2d49f7a88c555a5b2835`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49140120552) 通过 `023755d100c4ba1ca058a69f65e020f1d017cd9e`，独立复审通过。 `codex/local-recovery` · ADR-0040 · Muse 代决，用户授权。单机启动快照、轮换归档、整库下载、校验确认、恢复前备份和失败回滚。Linux 格式、lint、类型、构建、全量测试（Vitest 141）、独立账本回归与 56 条浏览器用例通过，含故障注入及断线停服。归档和手动快照仍占磁盘。

Muse（电子谦哥，用户委派）待验清单：下载 SQLite、检查轮换、取消恢复、重载核账、恢复前快照撤销、损坏快照拒绝。 记录提交、日期时区、环境、步骤、结果、脱敏证据及遗留项。

### 原路线图

**M02–M09 已集成 42/42，含 M00、M01 共 53/53。**
Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。

[候选提案](release/M09-05-proposal.md) · [许可清单](release/M09-05-licenses.md) · [恢复手册](operations/M09-04-recovery.md)

### Integration history

- Earlier task: `M01-06` — Ledger reconciliation and currency regression suite.
  M00-05 and M01-01 through M01-06 are integrated.
- M01-05 state: Integrated through [PR #6](https://github.com/guangtian0330/personalFinance/pull/6),
  merge commit `70bbc052ed8742d164d0b69831ce6324940fa3ab`.
- M01 milestone: All 6 Steps are integrated.
- Prerequisite: M00-04 verified and delivered as
  `ddddf52ce623e5fa3f6dcef8bb6207037105da44` to
  `origin/codex/m00-04-auth-boundary` on 2026-11-02. Local, upstream and
  remote refs matched; exact-SHA status/check/workflow lists were empty before
  CI setup. Its manual waiver and M00-02 human UX PASS remain recorded below.
- Specification source and task order: `.ai/FinPath_Delivery2_v1/`, as designated
  by the user. Step source links are relative to that directory. This delivery
  remains a proposed baseline except for the explicitly authorized current work.
- Git delivery: M01-06 merged through [PR #9](https://github.com/guangtian0330/personalFinance/pull/9)
  as `0cb5b8eac0a3496ff9eae31a39efb406e086fa3d` after the independent review and
  exact-head Ubuntu and Windows CI passed.
- M02-01 is Integrated through [PR #11](https://github.com/guangtian0330/personalFinance/pull/11). M02-02 is Integrated through [PR #13](https://github.com/guangtian0330/personalFinance/pull/13). M02-03 is Integrated through [PR #15](https://github.com/guangtian0330/personalFinance/pull/15). M02-04 is Integrated through [PR #17](https://github.com/guangtian0330/personalFinance/pull/17). M02-05 is Integrated through [PR #19](https://github.com/guangtian0330/personalFinance/pull/19). Muse accepted the human budget UX gate on 2026-11-28 (8/8). M03-01 is Integrated through [PR #21](https://github.com/guangtian0330/personalFinance/pull/21). M03-02 is Integrated through [PR #23](https://github.com/guangtian0330/personalFinance/pull/23). M03-03 is Integrated through [PR #25](https://github.com/guangtian0330/personalFinance/pull/25). M03-04 is Integrated through [PR #28](https://github.com/guangtian0330/personalFinance/pull/28). M03-05 is Integrated through [PR #30](https://github.com/guangtian0330/personalFinance/pull/30). Muse accepted the onboarding/features UX gate on 2026-11-29 (8/8). M04-01 is Integrated through [PR #33](https://github.com/guangtian0330/personalFinance/pull/33). M04-02 is Integrated through [PR #35](https://github.com/guangtian0330/personalFinance/pull/35). M04-03 is Integrated through [PR #37](https://github.com/guangtian0330/personalFinance/pull/37). M04-04 is Integrated through [PR #39](https://github.com/guangtian0330/personalFinance/pull/39). M04-05 is Integrated through [PR #41](https://github.com/guangtian0330/personalFinance/pull/41). M04-06 is Integrated through [PR #43](https://github.com/guangtian0330/personalFinance/pull/43). Muse accepted the goals/funding U gate on 2026-11-29 (8/8). M05-01 is Integrated through [PR #46](https://github.com/guangtian0330/personalFinance/pull/46). M05-02 is Integrated through [PR #48](https://github.com/guangtian0330/personalFinance/pull/48). M05-03 is Integrated through [PR #50](https://github.com/guangtian0330/personalFinance/pull/50). M05-04 is Integrated through [PR #52](https://github.com/guangtian0330/personalFinance/pull/52). M05-05 is Integrated through [PR #54](https://github.com/guangtian0330/personalFinance/pull/54). M05-06 is Integrated through [PR #56](https://github.com/guangtian0330/personalFinance/pull/56). Muse accepted the U gate on 2026-11-29 (5/5). M06-01 is Integrated through [PR #58](https://github.com/guangtian0330/personalFinance/pull/58). M06-02 is Integrated through [PR #60](https://github.com/guangtian0330/personalFinance/pull/60). M06-03 is Integrated through [PR #63](https://github.com/guangtian0330/personalFinance/pull/63). M06-04 is Integrated through [PR #65](https://github.com/guangtian0330/personalFinance/pull/65). M06-05 is Integrated through [PR #67](https://github.com/guangtian0330/personalFinance/pull/67). M07-01 is Integrated through [PR #69](https://github.com/guangtian0330/personalFinance/pull/69). M07-02 is Integrated through [PR #71](https://github.com/guangtian0330/personalFinance/pull/71). M07-03 is Integrated through [PR #73](https://github.com/guangtian0330/personalFinance/pull/73). M07-04 is Integrated through [PR #75](https://github.com/guangtian0330/personalFinance/pull/75). M07-05 technical delivery is Integrated through [PR #77](https://github.com/guangtian0330/personalFinance/pull/77). Muse accepted M07 U (5/5). M08-01 is Integrated through PR #79. M08-02 is Integrated through PR #81. M08-03 is Integrated through PR #83. M08-04 is Integrated through PR #85. M08-05 is Integrated through PR #87. M09-01 is Integrated through PR #89. M09-02 is Integrated through PR #91. M09-03 is Integrated through PR #93. M09-04 is Integrated through PR #95. M09-05 is Integrated through PR #97 for the local proposal only.

## 待确认问题

无待确认问题。

### M09-05 已解决

Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。
按用户随后明确指令登记 Integrated。该决定仅覆盖候选提案，不代表用户本人已完成复核，也不授权创建标签、发布 Release、部署或输入凭证。

### 历史记录

已解决：M07-05 U 关由 Muse 代验通过，PASS 5/5，解除 PR #79 合并等待。

已解决：M08-05 U 由 Muse 代验通过。生产发布仍受阻。

已解决：Muse（电子谦哥）于 2026-11-29 完成 M05-06 U 关验收，PASS 5/5。

已解决：Muse（电子谦哥）于 2026-11-29 代验 M04-06，U 关 PASS 8/8。见下方验收记录。

已解决事项：M04-06 的出账与预留冲突规则已于 2026-11-29 获用户确认，见 ADR-0014。

用户于 2026-11-29 确认长期流程：每次暂停等待答复时，在提出问题的同时更新本节并推送至 GitHub。记录 Step、问题原文、建议方案和暂停时间（含时区）。收到答复后，在下一次状态更新中清空该条或标记已解决。

用户于 2026-11-29 授权 Muse 代决后续产品和 API 规则。能从现有设计、
确认规则和 ADR 唯一推导，或有明显最一致的选项时，直接采用并在 ADR、
对应 PR 和状态记录中注明「Muse 代决，用户 2026-11-29 授权」及依据。
涉及新外部服务、账号或凭证，删除或不可逆修改，或实际打 tag、发 release 时暂停。

## Permanent progress checklist and full Step status

Updated: 2026-12-12 (America/Toronto). `M00-BOOTSTRAP-000` is complete and is
outside the 53 Steps. Status meanings: Pending, In Progress, Blocked, Failed,
Verified (required local gates), Delivered (verified, committed, pushed and PR
created), Integrated (merged to main). The exact SHA, PR, push and CI evidence
for current work is recorded below and in the completion report; unknown commit
SHAs are not written into their own commit.

| Milestone | Area | Integrated |
| --- | --- | ---: |
| M00 | Foundation | 5/5 Integrated |
| M01 | Ledger | 6/6 Integrated |
| M02 | Budget | 5/5 Integrated |
| M03 | Onboarding | 5/5 Integrated |
| M04 | Goals | 6/6 Integrated |
| M05 | Allocation | 6/6 Integrated |
| M06 | Forecasting | 5/5 Integrated |
| M07 | Assets / Data | 5/5 Integrated |
| M08 | Authentication / Security | 5/5 Integrated |
| M09 | Integration / Release | 5/5 Integrated |

### All 53 planned Steps

| Task | Title | Dependencies | Status | Evidence |
| --- | --- | --- | --- | --- |
| M00-01 | Initialize pnpm workspace and strict TypeScript | M00-BOOTSTRAP-000 | Integrated | PR #1 merged to main (2026-11-03) |
| M00-02 | Scaffold Web and Hono API smoke | M00-01 | Integrated | PR #1 merged to main (2026-11-03) |
| M00-03 | Contract package + typed errors | M00-02 | Integrated | PR #1 merged to main (2026-11-03) |
| M00-04 | Auth adapter interface with dev-only mock | M00-03 | Integrated | PR #1 merged to main (2026-11-03) |
| M00-05 | CI, formatting and test harness | M00-04 | Integrated | PR #1 merged to main (2026-11-03) |
| M01-01 | Money, currencies, scales and rounding | M00-05 | Integrated | PR #2 merged to `main` (2026-11-03), merge commit `9d143f6219f7beac5c8cb30bc7f6f6b3c98d57f7`; Ubuntu + Windows CI passed |
| M01-02 | Accounts and tenant-aware base schema | M01-01 | Integrated | PR #3 merged to `main` (2026-11-04), merge commit `135c90f50e3b91f823ebc1136bb14164128025b0`; Ubuntu + Windows CI passed |
| M01-03 | Balanced journal and reversal domain | M01-02 | Integrated | PR #4 merged to `main` (2026-11-03), merge commit `9418fd3b4de0eec4e90362bc86c7f5473a6dce54`; Ubuntu + Windows CI passed |
| M01-04 | Ledger REST endpoints and idempotency | M01-03 | Integrated | [PR #5](https://github.com/guangtian0330/personalFinance/pull/5), commit `a291f8a0dab79c2e1e6eb547df61094ff8b2d157`, merge `085b48dee46d1d37334b073e73b18c558914dce3`; Ubuntu + Windows CI passed |
| M01-05 | Accounts and transactions UI | M01-04 | Integrated | [PR #6](https://github.com/guangtian0330/personalFinance/pull/6), implementation commit `82eb2e845dc6fc84978bd5b24d12ae4086e6b5fd`, status commit `1facd75342b2dd5273b330f73a0ae4597c840c83`, merge commit `70bbc052ed8742d164d0b69831ce6324940fa3ab`; exact-SHA CI run 45540761957 passed Ubuntu and Windows |
| M01-06 | Ledger reconciliation and currency regression suite | M01-05 | Integrated | [PR #9](https://github.com/guangtian0330/personalFinance/pull/9), task commit `126fc48219f1e231fb7359e713c27e72e93e8242`, merge `0cb5b8eac0a3496ff9eae31a39efb406e086fa3d`; [exact-head Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46099733443) and independent review passed |
| M02-01 | Default financial category trees | M01-06 | Integrated | [PR #11](https://github.com/guangtian0330/personalFinance/pull/11), merge `0bf0712e87ff85b2b88691a4a82f215f1d2fd86a`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M02-02 | Budget period/version domain | M02-01 | Integrated | [PR #13](https://github.com/guangtian0330/personalFinance/pull/13), merge `4ed94dfb9463d37e44988743b163e82f166c2bd9`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M02-03 | Budget actual and variance query | M02-02 | Integrated | [PR #15](https://github.com/guangtian0330/personalFinance/pull/15), merge `db200704d724282960458bae966082ba2c18374d`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M02-04 | Budget UI and monthly overview | M02-03 | Integrated | [PR #17](https://github.com/guangtian0330/personalFinance/pull/17), squash `9fed3f1673af8729e67aaf4dfe52fb1931ba77d1`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M02-05 | Budget/ledger cross-module regression | M02-04 | Integrated | [PR #19](https://github.com/guangtian0330/personalFinance/pull/19), merge `69f973486dc45abb256b61e0916be9ec55d7d223`; exact-SHA Ubuntu/Windows CI and independent review passed. Human budget UX PASS (Muse, 2026-11-28, 8/8). |
| M03-01 | Feature manifest and dependency policy | M00-05, M02-05 | Integrated | [PR #21](https://github.com/guangtian0330/personalFinance/pull/21), merge `e20895574f361954ca9da0b5c74cfaab9423669a`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M03-02 | Three-screen skippable onboarding | M03-01 | Integrated | [PR #23](https://github.com/guangtian0330/personalFinance/pull/23), merge `1c9cf63cc3497ea4e610e5b996e6ec5bb911975d`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M03-03 | Explainable module recommendations | M03-02 | Integrated | [PR #25](https://github.com/guangtian0330/personalFinance/pull/25), merge `fdfcb09d403be679df0e020e72f9ec92683f53a3`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M03-04 | Personalized dashboard/navigation | M03-03 | Integrated | [PR #28](https://github.com/guangtian0330/personalFinance/pull/28), merge `06b734146a781c0937f9549e82d4b11494a18189`; exact-SHA Ubuntu/Windows CI and independent review passed. |
| M03-05 | Onboarding E2E, privacy and a11y | M03-04 | Integrated | [PR #30](https://github.com/guangtian0330/personalFinance/pull/30), merge `79fb8a255c5dc9423fba2d761049347c3716a561`; exact-SHA Ubuntu/Windows CI and independent review passed. Human UX PASS (Muse, 2026-11-29, 8/8). |
| M04-01 | Goal aggregate and lifecycle state machine | M02-05 | Integrated | [PR #33](https://github.com/guangtian0330/personalFinance/pull/33), merge `e25e90155f8f00fb44083bbc8c216d003474afa4`; exact-SHA CI and independent review passed. User confirmed the cancellation rule on 2026-11-29. See ADR-0010 and local verification below. |
| M04-02 | Deadline horizon and monthly gap | M04-01 | Integrated | [PR #35](https://github.com/guangtian0330/personalFinance/pull/35), merge `92b1039225d4ed88c4978a47a07b8f599b6ea333`; exact-SHA CI and independent review passed. Goal planning boundary vectors and independent review passed. |
| M04-03 | Virtual goal reservation event ledger | M04-02, M01-06 | Integrated | [PR #37](https://github.com/guangtian0330/personalFinance/pull/37), merge `1feac3e6882f51edd520cb82cd1acb787cd18658`; exact-SHA CI and independent review passed. Atomic reservation and reassignment cases and independent re-review passed. |
| M04-04 | Atomic 3-active-goal limit and lifecycle APIs | M04-03 | Integrated | [PR #39](https://github.com/guangtian0330/personalFinance/pull/39), merge `4d57aeb8c7c3aad9172821da4ce428324ad7eb25`; exact-SHA CI and independent review passed. User confirmed three active top-level goals per workspace. Goal API race and independent review passed. |
| M04-05 | Goal creation and management UI | M04-04 | Integrated | [PR #41](https://github.com/guangtian0330/personalFinance/pull/41), merge `ffdb206d20a8d046bcbd572d568bcb0cd3860be1`; exact-SHA CI and independent review passed. Goal management browser flows and independent re-review passed. |
| M04-06 | Funding pools + ledger integration gate | M04-05 | Integrated | [PR #43](https://github.com/guangtian0330/personalFinance/pull/43), merge `4cc9ba7ac1651616934030491647088fb635f6c2`; exact-SHA CI and independent review passed. Muse U PASS 8/8. |
| M05-01 | Algorithm registry and decision trace schema | M04-06 | Integrated | [PR #46](https://github.com/guangtian0330/personalFinance/pull/46), merge `3e4ffeb32659566fcc496347c55d0b990c4179f2`; exact-SHA CI and independent re-review passed. |
| M05-02 | Priority score and urgency evidence | M05-01 | Integrated | [PR #48](https://github.com/guangtian0330/personalFinance/pull/48), merge `057c1df301700dfa4269147ad0da06140f6d9e1e`; exact-SHA CI and independent re-review passed. User-confirmed V1 policy in ADR-0015. |
| M05-03 | Safe allocatable monthly cash and risk labels | M05-02, M02-05 | Integrated | [PR #50](https://github.com/guangtian0330/personalFinance/pull/50), merge `e847de31e63021d4110d2250fadf45c8d81afa90`; exact-SHA CI and independent re-review passed. |
| M05-04 | Deterministic constrained goal allocation rules | M05-03, M04-06 | Integrated | [PR #52](https://github.com/guangtian0330/personalFinance/pull/52), merge `d261845c38ef855cef7fe896215cc0bdf63c3dda`; exact-SHA CI and independent re-review passed. User-confirmed scenario rules in ADR-0016. |
| M05-05 | Plan comparison, confirm and decision history UI | M05-04 | Integrated | [PR #54](https://github.com/guangtian0330/personalFinance/pull/54), merge `8ed6268a7345af7fb5011834ac97eeaca115cedd`; exact-SHA CI and independent re-review passed. ADR-0017 records the delegated decision. |
| M05-06 | Algorithm properties and end-to-end allocation gate | M05-05 | Integrated | [PR #56](https://github.com/guangtian0330/personalFinance/pull/56), merge `4a4a2b68bb08f5e32ae551d0ca9e3650e3824118`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46319932702) and independent review passed. Muse U PASS 5/5. |
| M06-01 | Recurring income, expenses and monthly cash forecast | M05-06 | Integrated | [PR #58](https://github.com/guangtian0330/personalFinance/pull/58), merge `fd549a8f49518e3c16be46c552607fd40e433678`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46321034361) and independent re-review passed. ADR-0018. |
| M06-02 | Detached scenario simulation | M06-01 | Integrated | [PR #60](https://github.com/guangtian0330/personalFinance/pull/60), merge `683288923ff87238fdd27f36c3e63489c4b0c356`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46322291842) and independent re-review passed. ADR-0019. |
| M06-03 | Car-purchase transition to recurring operating costs | M06-02 | Integrated | [PR #63](https://github.com/guangtian0330/personalFinance/pull/63), merge `99ce1670ad5a201abc77ada93dda6d24979af6a9`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46325144454), independent re-review passed. ADR-0020. |
| M06-04 | Retirement transition budget preview | M06-03 | Integrated | [PR #65](https://github.com/guangtian0330/personalFinance/pull/65), merge `934bdd6be0ad45d72a2faef0f9895ef288556fc5`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46326648933), independent re-review passed. ADR-0021. |
| M06-05 | Scenario vs official plan integration gate | M06-04 | Integrated | [PR #67](https://github.com/guangtian0330/personalFinance/pull/67), merge `2896df72dafc728d154580daaeadc615875146b0`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46328202437) for `c2538f6615d5af4a65abe92c0b327d6d88ee1e1f`; independent review passed. |
| M07-01 | Assets/liabilities/net worth historical views | M06-05 | Integrated | [PR #69](https://github.com/guangtian0330/personalFinance/pull/69), merge `873d33d118437545985374b89f53df2f31203f79`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46329521861), independent review passed. ADR-0022. |
| M07-02 | FX snapshots and performance disclosures | M07-01 | Integrated | [PR #71](https://github.com/guangtian0330/personalFinance/pull/71), merge `f46c1a88fbfa84bb66d772953aa1a59fa004cad2`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46330946135), independent review passed. ADR-0023. |
| M07-03 | CSV import dry-run and duplicate detection | M07-02 | Integrated | [PR #73](https://github.com/guangtian0330/personalFinance/pull/73), merge `a4540fecfcfc1413461d02bbe0b32965d90204e5`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46332895118), independent re-review passed. ADR-0024. |
| M07-04 | JSON/CSV export and safe restore validation | M07-03 | Integrated | [PR #75](https://github.com/guangtian0330/personalFinance/pull/75), merge `512633e6f755d5ed46074699819b6f77074de15e`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46334677343), independent re-review passed. ADR-0025. |
| M07-05 | Annual summary and import/export regression gate | M07-04 | Integrated | [PR #77](https://github.com/guangtian0330/personalFinance/pull/77), merge `4b28bbfb105a9e465c9303784daa91fa7e849a4a`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46790822439) and independent review passed. Muse U PASS 5/5. |
| M08-01 | Select and validate real authentication adapter | M07-05 | Integrated | [PR #79](https://github.com/guangtian0330/personalFinance/pull/79), `ad487f3637be85ab9065fc65be330d84269638c8`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49009858657) and independent review passed. ADR-0026. Merge `ea35c38b8e3f3d6f1b5e15a5f513e0ff1c644bad`. |
| M08-02 | Registration/login/logout/password recovery | M08-01 | Integrated | [PR #81](https://github.com/guangtian0330/personalFinance/pull/81) merged as `499b128c1a286678fc24c90a7d71acd7e29f9247`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49011766528) passed for `1080c4dc69549ee6f75e69d6ff9b77087ddc37fe`. Independent review passed. |
| M08-03 | Resource-level tenant isolation and roles | M08-02 | Integrated | [PR #83](https://github.com/guangtian0330/personalFinance/pull/83) merged as `0910a325f35e5d7e58b7ac3aa4790f8c2f992aa3`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49013080776) passed for `48c7126f3a3ddbe0b8c7f631246f9fe15db3eb6d`. Independent review passed. |
| M08-04 | Rate limits, retention/deletion and audit controls | M08-03 | Integrated | [PR #85](https://github.com/guangtian0330/personalFinance/pull/85) merged as `6fb841b18e166ec9c8dc44fe2531cffb811285a6`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49014735046) passed for `0d7286cb6b58c9ae6dcbbceb328b40785febf1e2`. Independent review passed. |
| M08-05 | Security regression and release authorization gate | M08-04 | Integrated | [PR #87](https://github.com/guangtian0330/personalFinance/pull/87) merged as `16060d815e7d3d8b92eac828fbdc78b6740ce8b6`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49016013966) passed for `074b1278b5c1461b899ca23f3c0fc0636cb652f7`. Independent review passed. Muse（电子谦哥，用户委派）U PASS 2026-12-12，合成本地 8/8，生产发布仍受阻。 |
| M09-01 | Reproducible preview deployment and migrations | M08-05 | Integrated | [PR #89](https://github.com/guangtian0330/personalFinance/pull/89) merged as `5e0e27be4c1565e3707ea5a68657a05d6aaa3989`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49017790293) passed for `e484205938703f4976cd061e56efe7ff388becf9`. Independent review passed. |
| M09-02 | Full accounting-to-goal E2E acceptance | M09-01 | Integrated | [PR #91](https://github.com/guangtian0330/personalFinance/pull/91) merged as `fcdbea30f4b505a744dccbaf99142bf10e63763b`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49019225154) passed for `b0b8ee7b24b645d75d21fd670d0c23cf10915ee3`. Independent review passed. |
| M09-03 | Cloud quota/performance and stress evaluation | M09-02 | Integrated | [PR #93](https://github.com/guangtian0330/personalFinance/pull/93) merged as `e8111af7669df0e12e676e0a603503c161745376`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49020755273) passed for `9b24e2b532999106b195af51bd76430864c18d84`. Independent review passed. |
| M09-04 | Backup/recovery and operations handbook | M09-03 | Integrated | [PR #95](https://github.com/guangtian0330/personalFinance/pull/95) merged as `2a45dfadc26ea88720904f8f5a52bcc3fb2375fc`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49021926897) passed for `bb455d3eddb413d695dabd66800014e157cb45e5`. Independent review passed. |
| M09-05 | Final release review and version tag proposal | M09-04 | Integrated | [PR #97](https://github.com/guangtian0330/personalFinance/pull/97) merged as `d25325fd40c95f83888c290ce2e26750e4744b59`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49023496595) passed for `5ce2e6c31863acbfa6f11c02100df83030d5b72c`. Independent evidence review passed. Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。 |

## M00-05 integration and M01-01 verification

M00-05 PR [#1](https://github.com/guangtian0330/personalFinance/pull/1) was
merged to `main` after the pushed branch SHA `dd90ac5637222dacb0d7c9b07897d56d36ae2b15`
passed both Ubuntu and Windows CI jobs with no conflicts. Merge commit:
`844f81f51e2d2353811536bd95628542faedf301`; local `main` fast-forwarded to the
same `origin/main` SHA. All five M00 Steps are included in that integration.

M01-01 used the approved policy: internal `bigint` minor units; exact major-unit
decimal-string input (no implicit rounding); CAD/CNY scale 2 and JPY scale 0;
JSON minor units as canonical integer strings; SQLite signed int64 bounds;
same-currency-only arithmetic; conversion rounding half away from zero. Manual
review for this concrete representation/rounding design was approved by the user.
PR #2 was merged to `main` after the user's explicit one-time integration
approval. Merge commit: `9d143f6219f7beac5c8cb30bc7f6f6b3c98d57f7`; the exact-SHA
Ubuntu and Windows CI jobs passed. No schema, migration, API contract or live
data changed in M01-01.

| Check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Result |
| --- | --- |
| `pnpm format:check` | Exit 0; 49 files formatted, no changes required. |
| `pnpm lint` | Exit 0; 50 files, no warnings. Initial run found two prohibited non-null assertions; fixed and rerun successfully. |
| `pnpm typecheck` | Exit 0; all workspace TypeScript references compile. |
| `pnpm test` | Exit 0; 48/48 regression, 8/8 Vitest (including 5 M01-01), 2/2 harness; zero failed/skipped/cancelled. Includes TypeScript and web production build. |
| `pnpm build` | Exit 0; TypeScript project build and Vite production bundle. |
| Money vectors | CAD 1.23→123, CNY 1.23→123, JPY 123→123; mixed-currency rejection; ±0.5 ties round away from zero; safe-number and both int64 boundaries checked. |
| E2E | Not run: core-only primitives have no UI/API consumer; existing E2E boundaries are unaffected. |

M01-01 local verification and delivery are complete: commit
`6b7282cec200724a89e89662a2fea14b70d72910` was pushed to `origin/codex/m01-01`
and PR [#2](https://github.com/guangtian0330/personalFinance/pull/2) targets
`main`. Exact-SHA CI passed on PR head
`e0b9c42b18feb5e9a6d514e5bbabee5a69e0cdd2`: both Ubuntu and Windows checks
completed every workflow step successfully, including E2E smoke. The PR merged
without conflicts after the user's one-time approval. The integration commit's
push-triggered Ubuntu and Windows workflows also passed.

## M01-02 local verification

Authorized by the user's approval to continue the complete M01 sequence. The
current task branch is `codex/m01-02`, based on integrated M01-01 commit
`9d143f6219f7beac5c8cb30bc7f6f6b3c98d57f7`. Pre-existing untracked Delivery2
source files and ZIP remain outside this task.

Added a pure-core `Account`/`AccountKind` contract and a Drizzle D1/SQLite schema
for users, workspaces, memberships, accounts, opening-journal transactions and
postings. Account IDs are workspace-scoped; posting foreign keys bind workspace,
transaction, account and currency together. SQL checks restrict currencies to
CAD/CNY/JPY, account kinds to the five internal posting classes, and postings to
positive integer minor units. Opening balances remain postings against equity;
no account balance cache or cloud resource was created. `listAccountsForWorkspace`
always applies the workspace filter.

| Check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Result |
| --- | --- |
| Focused `vitest run packages/persistence/tests/M01-02.schema.vitest.test.mjs` | Exit 0; 4/4 tests: fresh migration, invalid workspace/account currency and zero posting rejected, CAD 10,000-minor-unit opening debit equals equity credit, cross-workspace reference rejected without a row, and account list scoped to workspace. |
| `pnpm --filter @finpath/persistence run db:generate` | Exit 0; Drizzle reports 6 tables and no schema changes after generation. |
| `pnpm format:check` / `pnpm lint` | Exit 0; 56 formatted / 57 linted files. |
| `pnpm typecheck` | Exit 0; all workspace TypeScript references compile. Persistence skips external declaration checks for Drizzle's optional drivers. |
| `pnpm build` | Exit 0; TypeScript and web production bundle. |
| `pnpm test` | Exit 0; 48/48 Node regressions, 12/12 Vitest (including four M01-02 tests), 2/2 harness. |
| `pnpm test:e2e` | Started but produced no test output; interrupted. Not a required M01-02 gate because no UI/API flow changed. Exact-SHA CI will still run the repository E2E suite. |
| D1/live migration | Not run; this Step requires only local generated SQL and in-memory SQLite, and no cloud environment was authorized. |

The first typecheck surfaced external Drizzle declaration errors under TypeScript
6; setting `skipLibCheck` only for the persistence project resolved those
third-party declaration diagnostics while preserving checking of project source.
pnpm's initial dependency add also hit the Windows sandbox symlink boundary; the
native frozen-lockfile install succeeded after `esbuild` was explicitly allowed
in the workspace build-script policy.

M01-02 delivery: task commit `34da77c7c90da6327dc41586567c5b2e21499b9c` was
pushed to `origin/codex/m01-02` and merged by PR
[#3](https://github.com/guangtian0330/personalFinance/pull/3). PR-head CI run
`41764939970` passed Ubuntu and Windows. Merge commit
`135c90f50e3b91f823ebc1136bb14164128025b0` is on `origin/main`; push CI run
`41765542193` also passed both platforms.

## M01-03 local verification

Authorized by the user's instruction to continue the complete M01 series. Branch
`codex/m01-03` starts from integrated main commit
`135c90f50e3b91f823ebc1136bb14164128025b0`. No API, database schema or migration
changes are included.

The pure-core ledger now constructs balanced income, expense/card-purchase,
same-currency asset transfer, partial expense refund, exact reversal, loan
principal/interest payment and card-settlement journals. It validates workspace
ownership, account class/currency, positive int64 minor-unit postings and
per-currency debit/credit equality. Refunds link to their original expense and
cannot exceed its remaining amount. Reversal returns an immutable updated copy
marking the original reversed plus a new transaction that links back and swaps
every posting side; the supplied history blocks duplicate reversals and mixing a
refund with a full reversal. No caller data is mutated.

| Check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Result |
| --- | --- |
| Focused `vitest run packages/core/test/M01-03.ledger.vitest.test.mjs` | Exit 0; 9/9 tests across income/expense normal balances, transfer neutrality, partial refund, exact/duplicate reversal, loan principal and interest, card purchase/settlement, invalid and cross-currency journal rejection, int64 boundaries, tenant-scoped posting IDs and deterministic replay. |
| `pnpm format:check` / `pnpm lint` | Exit 0; 58 formatted / 59 linted files. |
| `pnpm typecheck` | Exit 0; all workspace TypeScript references compile. |
| `pnpm build` | Exit 0; TypeScript and web production bundle. |
| `pnpm test` | Exit 0; 48/48 Node regressions, 21/21 Vitest (including nine M01-03 tests), 2/2 harness. |
| E2E | Not run locally: M01-03 changes only the platform-neutral core and does not touch UI/API flows. Exact-SHA CI will run the repository E2E smoke. |

M01-03 delivery: task commit `b2a7c94b9a2b26b230b583fe4e874c5103e27218`
was pushed to `origin/codex/m01-03` and merged by PR
[#4](https://github.com/guangtian0330/personalFinance/pull/4). PR-head CI run
`41767543455` passed Ubuntu and Windows. Merge commit
`9418fd3b4de0eec4e90362bc86c7f5473a6dce54` is on `origin/main`; push CI run
`41767959508` also passed both platforms.

## M01-04 local verification

Authorized as the next Step in the user's standing instruction to execute the
complete M01 series. Branch `codex/m01-04` starts from integrated main commit
`9418fd3b4de0eec4e90362bc86c7f5473a6dce54`. The user approved the concrete
contract and migration checkpoint in this conversation before implementation:
workspace-scoped account/transaction reads, cursor paging, form-adapted
income/expense/transfer writes, trusted actor/workspace context, required
idempotency key and request fingerprint, 409 on key/body mismatch, hidden
cross-workspace accounts, and atomic journal/posting commit. No arbitrary
posting input is accepted.

Added strict Zod request/response contracts and protected `/api/v1/private`
routes. The service invokes M01-03 use cases, derives actor/workspace only from
the auth context, filters archived accounts and scopes every query by workspace.
Transaction pages use stable `(occurredAt,id)` descending cursors with bounded
page sizes. A canonical SHA-256 fingerprint plus the existing unique
`(workspace_id,idempotency_key)` index handles normalized retries and conflicts;
the storage batch writes the journal header and all postings atomically. SQLite
amounts remain signed int64 values: the Drizzle custom type binds exact decimal
strings and reads `CAST(amount_minor AS TEXT)` before converting to BigInt. A
nullable `request_hash` migration preserves existing journal rows.

`createApp` receives a `LedgerRepository` dependency. Without a configured
repository the protected ledger routes fail closed with 503; this checkout has
no local D1 runtime/database binding. Integration tests use Drizzle's D1 adapter
over a native in-memory SQLite database with atomic batch behavior. No cloud or
real financial data was used.

| Check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Result |
| --- | --- |
| Focused `vitest run packages/persistence/tests/M01-04.ledger.vitest.test.mjs packages/persistence/tests/M01-02.schema.vitest.test.mjs` | Exit 0; 15/15 tests for backward-compatible migration, scoped active accounts, historical opening-journal reads, missing-repository fail-closed response, balanced income/expense/card/transfer writes, normalized retry, mismatched-key conflict, simultaneous retries, malformed/foreign/cross-currency rejection, stable cursor pagination, int64 max and rollback after posting failure. |
| `pnpm format:check` / `pnpm lint` | Exit 0 after fixing one unused import and annotating the journal type; 62 formatted / 63 linted files. |
| `pnpm typecheck` | Exit 0; all workspace TypeScript references compile. |
| `pnpm build` | Exit 0; TypeScript and web production bundle. |
| `pnpm test` | Exit 0; 48/48 Node regressions, 32/32 Vitest, 2/2 harness. |
| `pnpm test:e2e` | Exit 0 after allowing loopback test access; 6/6 existing M00-05 smoke cases passed at desktop and narrow viewports. The default sandbox denied the runner's own `127.0.0.1` health check with `EACCES`; the permitted local retry passed. No test listeners remain on ports 4173, 5173 or 8787. E2E does not exercise the new ledger routes. |
| Migration generation | Exit 0; Drizzle generated one additive `request_hash` column migration. Fresh and existing-row upgrade cases pass in SQLite. |

M01-04 was locally `Verified` before delivery; its task commit was pushed and
the exact-SHA PR CI passed, so PR #5 is integrated. Production D1 provisioning
remains outside M01-05; its explicitly authorized local SQLite API runtime is
implemented and verified below.

## M01-06 ledger reconciliation evidence

- Branch `codex/m01-06` starts at `1e97e3bebc9772500f6cb9640a604703e87db9d9`
  (PR #7 merge). IT-001 is partial and covers the ledger slice.
- The synthetic opening journal balances CAD 10,000 checking, CAD 1,000
  loan liability and JPY 100 cash against equity. The card and other accounts
  open at zero. The test replays SQLite-backed postings returned by the HTTP
  transaction list, checks every journal by currency, and reopens the database.
- The fixture verifies that the CAD 2,000 transfer and CAD 100 card settlement
  preserve net worth, that the CAD 300 purchase less CAD 30 refund yields CAD 270
  grocery expense, and that CAD 450 loan principal reduces debt while CAD 50
  interest reduces net worth. The linked reversal restores pre-payment balances.
  Concurrent and reopened retries preserve the original journal, and a changed
  amount with the same key is rejected.
- Native net worth reconciles to CAD 8,730 and JPY 100 separately. Cross-currency
  transfer execution is deferred to P1. The suite checks that the transfer is
  rejected without a journal and only exercises the existing conversion primitive
  with a synthetic ratio. It also checks transport and replay of SQLite's maximum
  signed integer and rejects invalid precision and overflow.
- Cloud Linux x86-64, Node 24.22.3, pnpm 11.25.0. From the repository root,
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck` and `pnpm test` passed
  (48 regression, 38 Vitest including four M01-06 cases, and 2 harness tests).
  The six retained M01-05 ledger client/view Node tests also passed.
- Playwright's Chromium download returned HTTP 403 in cloud Linux. The full live
  desktop and narrow E2E suite passed 12/12 with system Chromium 156 via
  `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`.
  Windows verification is tracked through GitHub Actions.
- Independent M01-06 code review passed on 2026-11-27 after the opening fixture
  gained full account assertions and a missing-loan-credit rejection case. The
  reviewer approved the synthetic fixture and reported no remaining findings.
  Under the user's rule, the passed subtask satisfies the manual review gate.
- [PR #9](https://github.com/guangtian0330/personalFinance/pull/9) merged to
  `main` on 2026-11-27. Both `verify (ubuntu-latest)` and
  `verify (windows-latest)` passed in [CI run 46099733443](https://github.com/guangtian0330/personalFinance/actions/runs/46099733443)
  for PR head `126fc48219f1e231fb7359e713c27e72e93e8242`. The merge commit is
  `0cb5b8eac0a3496ff9eae31a39efb406e086fa3d`.

## M01-04 delivery and M01-05 implementation status

M01-04 task commit `a291f8a0dab79c2e1e6eb547df61094ff8b2d157` was pushed on
`codex/m01-04` and integrated by [PR #5](https://github.com/guangtian0330/personalFinance/pull/5).
Exact-SHA CI run `41771445504` passed both Ubuntu and Windows jobs. GitHub
created merge commit `085b48dee46d1d37334b073e73b18c558914dce3`; local `main`
was fast-forwarded to it before creating `codex/m01-05`.

M01-05's authorized UI slice is implemented locally: typed account, paged
transaction and create clients; exact minor-unit parsing/formatting for CAD,
CNY and JPY; balances derived from complete paged posting history; beginner
forms for income, expense/card purchase and same-currency transfer; friendly
stable API errors; disabled in-flight submission and retry-stable idempotency
keys; keyboard and narrow-screen behavior. Posting internals are not presented
as a journal editor.

The user explicitly expanded M01-05 to include a local persistent SQLite
runtime and API repository injection. `packages/persistence/src/local-sqlite.ts`
uses the existing M01-02 and M01-04 migrations, SQLite WAL/FULL durability and
synthetic CAD demo accounts only when local mock auth is enabled. The default
database is `.local-data/finpath.sqlite3` (ignored); tests and Playwright use
isolated temporary database files. The API validates mock-auth settings before
opening/seeding storage and closes the database on shutdown. This is local-only;
no cloud database, new migration, production auth behavior or real financial
data was added. The UI now reaches the real local API for account/history reads,
income/expense/transfer entry and refreshed balances.

M01-05's user-facing UX acceptance was explicitly approved by the user. The
complete API→UI, persistence/reopen and desktop/narrow browser gates passed.
Implementation commit `82eb2e845dc6fc84978bd5b24d12ae4086e6b5fd` and status
commit `1facd75342b2dd5273b330f73a0ae4597c840c83` were delivered on
`codex/m01-05`. PR #6 merged conflict-free as
`70bbc052ed8742d164d0b69831ce6324940fa3ab`; exact-head CI run 45540761957 passed
on Ubuntu and Windows.

| Check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Result |
| --- | --- |
| `pnpm install --frozen-lockfile --reporter=append-only` | Passed; lockfile up to date and supply-chain policy passed for 177 entries. |
| `pnpm format:check` | Passed; 68 files checked. |
| `pnpm lint` | Passed; 69 files, no warnings. |
| `pnpm typecheck` | Passed. |
| `pnpm test` | Passed: 48/48 Node regressions, 34/34 Vitest, 2/2 harness; build passed. |
| Focused M01-05 client/view Node tests | Passed: 6/6. |
| Focused local SQLite runtime/API Vitest | Passed: 2/2, including default path, synthetic seed, API write/read and close/reopen persistence. |
| `pnpm test:e2e` | Passed: 12/12 desktop/narrow cases (6 existing M00-05 + 6 M01-05) against the real SQLite API. Required loopback permission and explicit existing Playwright cache path. |
| `git diff --check` | Passed. |

Pre-existing untracked Delivery2 documents and ZIP remain excluded from this
Step. No listener remains on the test ports. The local SQLite database directory
is ignored and test databases are temporary synthetic fixtures.

## M00-05 local verification and CI gate

Authorized by "继续执行下一个task" on 2026-11-02. Branch
`codex/m00-05-test-harness`, based on the delivered M00-04 SHA above. The tracked
tree was clean; pre-existing untracked Delivery2 sources and ZIP remain excluded.
One implementation writer and a read-only reviewer were used.

Added root Biome/Vitest/Playwright configs, pinned dev dependencies/lockfile,
test scripts, API/browser smoke, isolated failure probes and the CI workflow.
Formatting establishes a baseline for existing code/tests without changing
contracts or financial behavior. The only explanatory source comment preserves
the deliberate `attempt` dependency that triggers the existing retry effect.
Necessary support paths include root configs, tests, ignore rules and docs.

Local checks ran from `D:\myWORK\project\finpath` in Windows PowerShell with
Node 24.22.1, pnpm 11.25.0, TypeScript 6.0.3, Biome 2.6.4, Vitest 5.0.0,
Playwright 1.64.1 and its Chromium 156.0.8078.4 (build 1248).

| Command / assigned B, L0–L3 check | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --reporter=append-only` | Exit 0; post-install lock SHA-256 remains `D74C1B596E7B92A3CDFAB15D47D13FF377E7377B5BCBB96A06FF7EE6BEBC65F1`. |
| `pnpm format:check` / `pnpm lint` | Exit 0; 47 formatted / 48 linted files. Recommended lint rules enabled; warnings fail. |
| `pnpm typecheck` | Exit 0; all six package references, including core platform isolation. |
| `pnpm test` (build plus all three suites) | Exit 0: 48/48 prior Node regressions, 3/3 Vitest API smoke, 2/2 harness tests; zero failed/skipped/cancelled. |
| Existing M00-04 source/compiled startup regression | All 12 unsafe configurations still exit before listening, including production/preview/staging mock requests. |
| Isolated harness fixtures | Actual Vitest assertion failure and focused-only test return 1; actual lint debugger and malformed-format fixtures return 1; corrected lint/format fixtures return 0. Temporary files removed in `finally`. |
| `pnpm exec playwright install chromium` | Exit 0; pinned browser downloaded from Playwright's official CDN to its standard user cache. |
| `pnpm test:e2e` (build plus Chromium) | Exit 0, 6/6 at desktop and 390×844: real connection/keyboard retry, intercepted outage then real recovery, direct/proxied 200/400/401. Zero retries/skips. |
| Loopback listener inspection after E2E | No listeners remain on 4173, 5173 or 8787. Test process env fixes development mode and MOCK_AUTH=false; no persistent settings changed. |
| Read-only implementation/workflow review | No blocker; 16 formatted pre-existing TS/JS/TSX files have equivalent transpiled runtime ASTs. |
| Staged delivery audit | 34 explicit task files; 83 tracked local links and 12 anchors resolve; index matches working files, whitespace/diff and credential-pattern checks pass. Unrelated untracked material excluded. |

The first pnpm command inside the sandbox hit its external-store symlink
restriction; the approved native retry succeeded. The initially queried Vitest
5.1.0 had just been released and pnpm added release-age exceptions. It was
replaced with 5.0.0 and all added exceptions removed; existing workspace policy
is unchanged. The first negative harness run caught Biome's migration selecting
`preset: none`; it is now explicitly `recommended`. The probe now uses isolated
files for rule-specific diagnostics and verifies a passing replacement too.
The retry-effect lint finding was resolved with a narrow rationale, not by
removing retry behavior or disabling the rule globally. Final full checks pass.
Inherited NO_COLOR/FORCE_COLOR produced harmless browser-run display warnings.

CI configuration: push/pull_request on Ubuntu and Windows; official Actions
pinned to independently checked commit SHAs (pnpm's annotated tag resolved to
its commit); Node/pnpm read from repository pins; frozen install, same local
quality/test commands, 20-minute limit and contents-read-only token. No secrets,
deployment, artifact publication, cloud provisioning or branch protection change.
Workflow review precedes this commit; actual remote execution follows push.
M00 remains pending remote CI until both exact-SHA jobs pass. External webhook
settings are not visible from the local repository; no local deployment hook exists.

See [README](../README.md#test-harness-and-ci-m00-05), the
[test strategy](../.ai/FinPath_Delivery2_v1/docs/testing/TEST-STRATEGY.md#m00-05-implemented-harness-2026-11-02)
and [workflow](../.github/workflows/ci.yml) for reproducible commands/configuration.
Browser reports/traces stay in ignored local output. This gate covers only
synthetic local auth boundaries; real provider/resource authorization, financial
algorithms and deployment remain future work. M01-01 was not executed.

### M00-05 first CI run and checkout correction

The task commit `cd1b02b1720bc3cd0d7e425e6d7f9b1d6c96cb36` was pushed to
`origin/codex/m00-05-test-harness`; local/upstream/remote SHAs matched. Its
[first CI run](https://github.com/guangtian0330/personalFinance/actions/runs/41561878016)
failed Windows Format: the fresh checkout converted all 47 checked files to
CRLF, conflicting with the existing LF formatter rule. This required failure
blocks M00 closure; no downstream skipped check is treated as passed.
Ubuntu completed every check successfully in that first run.

A narrow follow-up adds root `.gitattributes` with `text=auto eol=lf`, aligning
Git checkout with EditorConfig/Biome on both platforms. Binary files retain
automatic binary detection; no global Git setting or source behavior changes.
The already-pushed task commit is preserved; the fix uses an ordinary follow-up
commit/push, with no rewrite or force push. Recheck the corrected SHA's two CI
jobs before closure. Local `git -c core.autocrlf=true cat-file --filters` checks
all 48 tracked engineering source/config files: every checkout now uses LF and
matches the already verified working copy byte for byte. The same probe before
the fix reproduced CRLF in `apps/api/package.json`. `pnpm format:check`,
`pnpm lint` and `git diff --check` pass. No application tests need local rerun
for this attributes/docs-only correction; the corrected SHA runs both full CI jobs.

## M00-04 verification and review waiver

Authorization: after M00-04 was named as next, the user instructed
"继续执行。并且跳过人工审核的部分。" on 2026-11-01. This authorizes the current
Step and overrides its manual R checkpoint: **WAIVED_BY_USER**. No reviewer or
human approval result is fabricated. Automated safety checks, scope restrictions
and production/release gates remain. No global QA policy was weakened.

Branch: `codex/m00-04-auth-boundary`, created from `71c84d8`. The tracked tree
was clean; existing untracked source material and ZIP remain excluded. Changes
are the core auth interfaces, API configuration/provider/middleware and private
health probe, additive shared 401 error code, test command/fixtures and directly
related contract/security/startup/status docs. No dependency or lockfile changed.

The [auth contract](../.ai/FinPath_Delivery2_v1/docs/architecture/API.md#m00-04-local-authentication-boundary)
and [security boundary](../.ai/FinPath_Delivery2_v1/docs/architecture/SECURITY.md#m00-04-local-mock-boundary)
define the exact implementation. Default/disabled providers accept no credentials.
Only the trusted Node local entrypoint with APP_ENV=development, MOCK_AUTH=true,
and compatible NODE_ENV returns the fixed synthetic actor/workspace. Other
requested mock configurations fail before listening. The portable handler rejects
runtime mock bindings; a local mock instance rejects deployment auth bindings.
Origin/host/forwarding checks add protection without granting identity from headers.
The private namespace authenticates before validation and uses request-local,
immutable trusted scope. This is only partial IT-005, not real-resource isolation.

| B0 / L0-L2 verification (Windows PowerShell, Node 24.22.1, pnpm 11.25.0, TypeScript 6.0.3) | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --reporter=append-only` | Exit 0; lock SHA-256 unchanged: `303B48EABDB1EF7BC555E538BE6116EDD5DCA3D45C60E9570CF4FD7FFFC7075A`. |
| `pnpm typecheck` | Exit 0; six packages compile, core retains no framework/HTTP/Node/browser dependencies. |
| `pnpm test` (includes build) | Exit 0; 48/48 tests passed, zero failed/skipped/cancelled: all 33 previous regressions plus 15 M00-04 tests. Vite bundle built. |
| Source `src/dev.ts` and compiled `dist/dev.js` startup subprocesses | 12 cases passed: production, preview, staging, missing APP_ENV, conflicting NODE_ENV and malformed flag each exit 1 before listener-ready output. |
| Auth/schema/Web boundary | Verified default denial, fixed immutable synthetic actor, forged header/cookie/body/query rejection, missing middleware/context, concurrent actor/workspace isolation, provider-error sanitization, 401 decoding and status/code mismatch rejection. |
| Runtime boundary negatives | External/null origin, public/suffix-spoofed host, forwarding metadata, portable mock bindings, local/deployment binding mixture and caller config mutation all fail closed. |
| Process-scoped `APP_ENV=development`, `NODE_ENV=development`, `MOCK_AUTH=false`; `pnpm dev`; Node `fetch` assertions | 6/6 direct 8787 / proxied 5173 cases passed: public health 200, protected GET/POST with forged identity and query 401. |
| Same local launch with `MOCK_AUTH=true`; Node `fetch` assertions | 12/12 direct/proxied cases passed: legacy/versioned/private health 200, external Origin/forwarded Host 401, authenticated unknown query 400. |
| Ctrl+C for each owned launcher, then listener check | Ports 5173 and 8787 have no listeners. Test environment flags were process-scoped; no persistent Windows setting changed. |
| Documentation / diff audit | All 18 task-owned files, 82 local links and 12 anchors checked; no credential-pattern findings, trailing whitespace or missing links. Read-only code/security and documentation review found no remaining blocker. |

A read-only security review found no remaining implementation blocker. No test
failure was waived. Browser UI was not changed; public health, Web adapter and
actual Vite HTTP proxy regressions passed. Lint/formatter, Vitest/Playwright
harness and remote CI are NOT_APPLICABLE_YET until M00-05. The existing Node
tests and real HTTP assertions provide B0 evidence. No cloud service was used.

Git delivery target: one task commit on `origin/codex/m00-04-auth-boundary` under
standing authorization after diff/link/secret review. Its own unknown SHA is
not embedded here; report the actual push and exact-SHA CI result afterwards.
Remaining scope: real auth/session verification and resource-level authorization
belong to later approved Steps. M00-05 was not executed; no merge or deployment.

## M00-03 verification and approved contract

Authorization: the user's explicit next-task instruction on 2026-10-31 selects
M00-03 from Delivery2. Branch: `codex/m00-03-contracts`, based on the M00-02 SHA
above. There were no tracked edits on entry; unrelated untracked Delivery2
sources and the ZIP are preserved. Verification applies to the task implementation
diff against that base; the approval follow-up changes documentation only.

The approved scope is the
[M00-03 foundation contract](../.ai/FinPath_Delivery2_v1/docs/architecture/API.md#m00-03-foundation-contract):
GET `/api/v1/health`, stateless POST `/api/v1/health/check` with exactly
`{"check":"health"}`, existing GET `/health` compatibility, strict versioned
query/body validation and stable 400/404/500 errors. All success bodies remain
`{"status":"ok","service":"finpath-api"}`. Error details are empty; request
IDs are server-generated UUIDs, and no input/exception/stack is returned.

Changed surfaces: contracts schemas/types, exact Zod dependency/lock, package
type declarations, Hono error/validation boundary, Web typed adapter, Vite proxy,
root dev/test scripts, focused synthetic fixtures/tests, API documentation and
task/status/navigation records. Existing web timeout/retry UI and legacy health
behavior remain. No domain/authentication/storage/DB migration is introduced.

| B0 / L0-L2 check (Windows PowerShell; Node 24.22.1, pnpm 11.25.0, TypeScript 6.0.3) | Observed result |
| --- | --- |
| `pnpm install --reporter=append-only` | Exit 0; added only pinned Zod 4.6.7 from the npm registry. |
| `pnpm install --frozen-lockfile --offline --reporter=append-only` | Exit 0; lock SHA-256 unchanged: `303B48EABDB1EF7BC555E538BE6116EDD5DCA3D45C60E9570CF4FD7FFFC7075A`. |
| `pnpm typecheck` | Exit 0; all six composite packages compile. |
| `pnpm test` (includes `pnpm run build`) | Exit 0; 33/33 Node tests passed, zero failed/skipped/cancelled. Includes the prior 15 tests and 18 M00-03 tests. Vite production bundle built. |
| In-memory compiler probes under API and Web settings | Valid Zod-inferred request/response/error types compile; three wrong literal assignments per consumer are rejected. Core platform-isolation regressions still pass. |
| Hono/client integration and schema fixtures | Valid GET/POST, malformed/empty/wrong/unknown body input, media type, repeated/empty query names, typed 404/500, fresh request IDs, sanitized errors and cancellation during body reading passed. |
| `pnpm exec tsc --build --clean` followed by `pnpm dev` | Exit 0 for clean; root dev preflight regenerated contracts, then both loopback listeners started without other compiled packages. |
| PowerShell here-string piped to `node --input-type=module`, using real `fetch` | 14/14 assertions passed across 8787 (direct) and 5173 (Vite proxy): legacy/versioned GET, valid/invalid POST, malformed JSON, empty query name and typed 404. |
| Chrome at `http://127.0.0.1:5173/` | Displayed **服务已连接** using the new client/proxy. Local screenshot: ignored `test-results/M00-03/connected.jpg`. This automated check is not human UX signoff. |
| Ctrl+C for the owned shared launcher; `pnpm build` after the clean-output check | No listeners remain on 5173/8787; build exit 0 restored all compiler output and produced the web bundle. |
| Task diff / documentation audit | `git diff --check` passed. A PowerShell/Node audit checked all 21 task-owned files, 74 local Markdown links and five anchors, final newlines, trailing whitespace and credential patterns; no findings. New file contents and the dependency lock change were also reviewed. |

The first typecheck failed because Zod's declarations reference the standard
`URL` type. Contracts now enables DOM declarations locally; root/core ambient
types remain unchanged. Two read-only review findings were fixed before the
passing tests: router helpers dropped empty query names, and JSON decoding hid
body-read cancellation. Explicit negative tests now cover both. No failure was
waived. Lint/format, Vitest, Playwright harness and remote CI are
`NOT_APPLICABLE_YET` before their M00-05 setup; real Node/HTTP/browser checks
provide the required B0 evidence. No production or cloud environment was used.
Final documentation review clarified that version-prefix query validation runs
before route resolution. The focused API suite was rerun after adding that
boundary assertion; all seven tests passed.

Manual gate: [matrix M00-03](testing/TASK-TEST-MATRIX.md) requires **R: contract
checkpoint**, and [QA rules](testing/QA-EXECUTION-RULES.md#evidence-and-human-review)
require concrete review before Verified/delivery. Reviewer: repository user.
Date: 2026-10-31 (America/Toronto). Result: **APPROVED**. Evidence: the user replied
"评审通过 批准" after the concrete contract and verification report. This approval
covers the M00-03 routes, strict request/response validation, typed errors, empty
details, request IDs and compatibility behavior documented above. It does not
approve future business contracts or satisfy the separate M00-02 UX checklist.

Git delivery: all required local/review gates passed. The delivery target is
`origin/codex/m00-03-contracts`, one logical Step commit under standing
authorization. The API source was already present
but untracked; only this required, reviewed source is added to task ownership.
Other untracked source documents and the ZIP remain excluded. Delivery completed
as `04113e98f9b7b7ce2c573feb879f0db1372db1fe`; exact-SHA CI was not configured,
with matching local/remote branch SHA. M00-04 was not run in that Step.

## M00-02 verification and delivery evidence

The user explicitly requested the next task in the Delivery2 index, then asked
to resume it after interruption. On `codex/m00-02-web-api`, the Web and API
packages now start together with `pnpm dev` or separately for failure testing.
The API is a portable Hono Fetch handler with a loopback-only Node development
adapter. Its local liveness response is documented in the README. The page
checks the response body, bounds the request time and supports retry. This Step
introduces no domain API, authentication, migration or storage changes.

| B0 check (Windows PowerShell, Node 24.22.1, pnpm 11.25.0) | Observed result |
| --- | --- |
| `pnpm install --frozen-lockfile --offline --reporter=append-only` | Exit 0. All seven workspace projects resolved. Lockfile SHA-256 stayed `26A5108503F6AFCA190343F821E14222D9AD53008AF0B67F2CA3AA147432A7B6`. |
| `pnpm typecheck` and `pnpm test` (includes `pnpm run build`) | Passed. Six composite packages typechecked and Vite produced a web bundle. All 15 Node tests passed (7 workspace, 3 API, 5 web). Zero skipped. |
| `pnpm dev` and PowerShell `Invoke-WebRequest` to `/health` on ports 8787 and 5173 | Direct and proxied requests each returned HTTP 200 with `{"status":"ok","service":"finpath-api"}`. Both listeners used 127.0.0.1. |
| Chrome desktop and 390×844 browser viewport | The page displayed **服务已连接** at both sizes. The narrow layout fit the viewport with the retry button visible. |
| `pnpm dev:web` with API stopped, then `pnpm dev:api` and **重新检查** on the same page | Observed **暂时无法连接**, followed by **服务已连接** after retry. Automated browser evidence is reproducible with the [README smoke instructions](../README.md#run-the-local-web-app-and-api-m00-02). Local screenshots are in ignored `test-results/M00-02/`. |
| Duplicate `pnpm dev` with API port already occupied | Expected exit 1. Original API still returned the health payload and the failed launch released port 5173. Final shared start and Ctrl+C cleanup verified both ports refused connections. |

The first typecheck exposed missing Fetch declarations and a server-union type
mismatch. The first suite run then exposed a workspace compiler probe resolving
ambient types from the repo root. Fixes scoped the API types and corrected the
test harness to use its package config path. Its internal dependency checks
still require `workspace:*` and matching project references. The initial sandbox
browser request hit a socket restriction. The successful browser trace used
ordinary Windows loopback processes. There is no project lint/format command or
CI workflow at this B0 gate. No active repository delivery hook was found.

### M00-02 human UX acceptance

- Gate: `U@M00-02` — **PASS**. Reviewer: repository user. Confirmation received
  on 2026-10-31 (America/Toronto), in this conversation.
- Evidence: the user's explicit statement, "M00-02 人工 UX 验收通过".
- Accepted scope: the delivered M00-02 local dev-smoke UX described by the
  [human checklist](testing/TEST-MILESTONES.md#humanmanual-acceptance-checklists):
  launch, connection feedback, understandable outage feedback and recovery.
- Artifact reference: M00-02 implementation
  `e474cd6cb04d1e3a52ca8243b089649171512a1c`, delivered on
  `origin/codex/m00-02-web-api`. The current branch at confirmation is
  `codex/m00-03-contracts`, HEAD `04113e98f9b7b7ce2c573feb879f0db1372db1fe`,
  retaining that UX with the approved M00-03 API adapter.
- The user did not separately supply the browser, viewport, test-session revision
  or per-action trace. This is the user's acceptance of the delivered flow;
  those execution details are not inferred from the earlier automated checks.
- The pending M00-02 UX gate is cleared. Later Steps still require their own
  authorization, prerequisites and checks; production/release gates remain.
- This follow-up changes acceptance/status documentation only. Documentation
  links, state consistency and staged diffs are checked; application tests are
  not rerun because application code, contracts and dependencies are unchanged.
  Pre-existing untracked Delivery2 material remains excluded.

## QA milestone / Git policy authoring (documentation only)

- Authorization: user invoked `.ai/FinPath_QA_Milestones_Codex_Prompt.md` after
  separately delivering M00-01. This is not an M00–M09 implementation Step.
- Precondition confirmed at task start: local HEAD and `origin/codex/m00-01-workspace` both
  resolve to M00-01 commit `ea5c7c9dd0ad0a4018c1d3c6323790d383f20468`;
  no tracked/staged implementation changes remained. Existing unrelated
  untracked Delivery2 material and ZIP are preserved/accounted for.
- State: Verified locally on 2026-10-31; documentation checks and policy review
  passed. Git delivery and remote CI are reported separately after this commit.
- Outputs: root `docs/testing/TEST-MILESTONES.md`, `TASK-TEST-MATRIX.md`,
  `QA-EXECUTION-RULES.md`; minimal navigation/Git-policy reconciliation in root
  AGENTS and the existing Delivery2 addendum, strategy, roadmap and task index.
- Source review: 27 tasks M00–M04 and 26 tasks M05–M09, restricted to dependencies,
  permissible surfaces, acceptance and testing sections. Two read-only reviewers
  assisted; one integrator writes files. No application code/PRD bulk loading.
- Coverage verified: 53/53 distinct actual IDs; all 56 internal dependency edges
  match the index, manifest and Step sections and are acyclic. Bootstrap remains
  M00-01's external prerequisite despite manifest `[]`. All 111 source-document
  references exist locally. Fourteen milestone gates, eight human checklists and
  IT-001 through IT-008 are mapped without marking future work complete.
- Documentation audit: a PowerShell here-string piped to
  `node --input-type=module` checked IDs/order/columns, prerequisites, gates,
  source existence, 146 local Markdown links and two anchors, final newlines,
  trailing whitespace and sensitive-content patterns; exit 0. The only initial
  email-pattern hit was the existing GitHub SSH remote, reviewed and excluded.
- `git diff --check` passed. Read-only comparison against the supplied ZIP found
  all 52 newly versioned Step sources unchanged; M00-01 is unchanged from HEAD.
  No application code, dependency/lockfile, schema, API or financial behavior
  changed. The staged audit covers 69 documentation paths and their versioned
  link targets. Its first cached-diff check found an extra blank line at the
  matrix EOF; that formatting issue was removed before the required rerun.
- Final policy review resolved the M00-05 ordering: local checks and workflow
  review precede commit/push; exact-SHA remote CI follows push and blocks
  milestone closure / dependent Steps until successful. AGENTS/addendum, matrix,
  strategy and roadmap use this same distinction. Late-task review also made
  weight-sum, zero-versus-unknown income and staging mock rejection explicit.
- The commit includes only the nine authored policy/status documents and their
  previously untracked direct source/link targets (52 unchanged Step files,
  manifest, QA request and six architecture/algorithm/test/decision sources).
  This preserves versioned Markdown navigation without importing the whole ZIP.
  Nine indirect Step source documents remain present locally but untracked;
  they require deliberate delivery before a clean clone can execute those Steps.
  Other pre-existing untracked package material is preserved and excluded.
- No repository workflow or active Git hook is configured at this baseline;
  no known automatic deployment trigger was found. External integration/webhook
  settings are not visible in this local inspection. No human product acceptance
  is claimed by this documentation verification.
- Local tests and Git delivery are separate from human/remote-CI approval.
  Future successfully verified Steps now have standing ordinary commit/push
  authorization. No automatic next Step, force-push, merge, PR, tag, release,
  deployment or cloud resources. Scope/release/security gates remain unchanged.
- Source limitations are recorded centrally: phased IT-001, incomplete opening
  fixture/withdrawal policy, proposed product coefficients/cap/risk thresholds,
  M07 import/export timing, M08 staging availability and M09 performance limits.
  Future owners resolve them before dependent implementation; no invented values.
- No implementation Step was rerun, completed or newly marked Verified. M00-01
  remains the last verified implementation; M00-02 onward remain unexecuted.
- No application test/build/lint command is required or run for this docs-only
  assignment. Validation is document links/anchors, 53-ID coverage/dependencies,
  status/policy consistency, source preservation, diff and staged-secret review.
- Delivery target: one separate documentation commit on
  `codex/m00-01-workspace`, then ordinary push to its authorized origin branch.
  Record actual commit SHA, push and remote CI results in the post-commit report.

## M00-01 delivery and evidence

- Branch: `codex/m00-01-workspace`, created from `022cae4`. The original
  implementation verification made no commit, push, deployment or cloud-resource
  change. The separately requested Git delivery is recorded below.
- Added root package/workspace manifests, `.node-version`, `tsconfig.base.json`,
  solution references, and six private ESM package skeletons under `apps/` and
  `packages/`. Source entries export no business behavior.
- Pinned Node 24.22.1, pnpm 11.25.0 and TypeScript 6.0.3. Supported Node engine:
  `>=24.22.1 <25`; exact Node pin is in `.node-version`. TypeScript is the only
  external project dependency. Internal dependencies use `workspace:*`.
- Core has no dependencies or ambient browser/Node globals. Only web/UI configs
  enable DOM libraries. API runtime types, React, Hono, Zod, Drizzle and app
  behavior remain for their later tasks. No contracts, schema or algorithms changed.
- Added `tests/M00-01.workspace.test.mjs` using Node's built-in test runner.
  TypeScript probes compile in memory; they do not modify production files.
- Updated README setup instructions, AGENTS navigation, root task navigation and
  Delivery2's M00-01 completion markers. No bulk document import or ZIP edits.
- Necessary support surfaces beyond the Step's indicative file list:
  `.node-version` for its required Node pin, `pnpm-lock.yaml` for its explicit
  lockfile criterion, `tests/` for its required focused/negative checks, and
  navigation/status files for the user's Delivery2 routing and completion record.
- At original implementation verification, only `pnpm-lock.yaml` was staged for
  tracking. The user-provided Delivery2 directory and ZIP were already untracked
  on entry and were not bulk-staged.

Validation ran in Windows native PowerShell, with the already-installed Node
24.22.1 runtime prepended to PATH for each command. pnpm 11.25.0 was already
available. The user's default Node 20.15.0/fnm configuration was not changed;
their own terminal must select the pinned version as described in README.

| Command / check | Result |
| --- | --- |
| `pnpm install --reporter=append-only` | Passed on Windows; installed TypeScript and linked all 7 projects including root |
| `pnpm install --frozen-lockfile --offline --reporter=append-only` | Passed; SHA-256 of lockfile unchanged |
| `pnpm typecheck` | Passed; composite compiler checks all six referenced packages |
| `pnpm build` | Passed; JS, declarations and build metadata emitted only under ignored package `dist/` folders |
| `pnpm exec tsc --build --clean` then `pnpm test` | Passed from cleared compiler output; test command builds its prerequisites; 7/7 tests passed, none skipped |
| `pnpm list -r --depth 0` | Passed; 7 projects and expected local workspace links |
| `git diff --check` | Passed for tracked edits; existing system LF/CRLF advisory persists |
| `git rev-parse HEAD` / `git remote -v` | Original commit and SSH origin preserved |

Tests cover workspace dependency resolution with matching project references,
valid platform-neutral code, strict null/implicit-any/unchecked-index rejection,
exact optional property rejection, core browser/Node global rejection, web DOM
availability, and an unresolved package import. `typecheck` and `build` both use
`tsc --build` and intentionally emit ignored artifacts needed by project references.

Initial registry access failed inside the sandbox with a DNS error; approved
network access succeeded. `pnpm list` initially could not open pnpm's external
store index under the sandbox; the approved retry passed. The first install
reported an obsolete `packageManagerStrictVersion` option; it was removed and
the frozen install completed without that warning. No failed checks were hidden.

Lint/format tooling, Vitest, integration/E2E and CI were NOT RUN because they are
not configured until M00-05 (and no application flow exists in this Step).
There are no remaining M00-01 blockers. M00-02 and QA-policy authoring are not
part of the separately requested Git delivery.

## M00-01 Git delivery verification (2026-10-30)

- User explicitly requested Git delivery only: verify existing M00-01 work,
  commit its related files and push the current branch. No implementation redo,
  M00-02 work or QA-policy authoring was performed.
- Local state: Verified. Branch and authorized push target:
  `codex/m00-01-workspace` -> `origin/codex/m00-01-workspace`.
- Current Windows environment: Node 24.22.1, npm 11.19.1, pnpm 11.25.0. These
  versions now resolve without per-command PATH changes after the separate
  environment task. Corrected README's fnm shell argument to `power-shell`.
- Re-ran `pnpm install --frozen-lockfile --offline --reporter=append-only`,
  `pnpm typecheck`, `pnpm build` and `pnpm test`: all passed; 7/7 tests passed,
  none skipped; lockfile SHA-256 unchanged.
- Commit scope: M00-01 configuration, six package skeletons, focused tests,
  associated navigation/status updates, its delivery task/index, addendum,
  START-HERE and the two referenced architecture documents. Remaining Delivery2
  specifications, the original ZIP and the QA prompt are separate local material
  and are not included in this task commit.
- Lint and integration/E2E checks remain unavailable until later tasks; no
  `.github/workflows` or other tracked auto-deployment pipeline was found.
  Local verification does not assert remote CI success or human UX acceptance.
- The same task commit carries this evidence. Its resulting SHA and actual push
  result are reported after committing; no self-referential commit SHA or
  unverified push success is recorded here. No merge, PR, tag or deployment.

## Repository baseline at bootstrap completion

- Actual path: `D:\myWORK\project\finpath` (Windows-backed; not relocated).
- Reused the existing repository; no clone or Git initialization was performed.
- Branch: `main`; upstream: `origin/main`.
- Origin fetch/push: `git@github.com:guangtian0330/personalFinance.git`.
- Existing HEAD: `4c385ace4677c320d0705e67603e61c5bf6df197` (`Initial commit`).
- Local `origin/HEAD` points to `origin/main`. This is the existing local remote
  reference, not a fresh network verification of GitHub's default branch.
- Before bootstrap: tracked `README.md` contained `# personalFinance`; the
  untracked `.ai/` directory held the master prompt and planning-review draft.
- Existing README heading preserved; `.ai/` files were outside bootstrap edits
  and were not staged during bootstrap.
- No new commit: the repository already has history, so the new-repository
  initial-commit condition does not apply. Further commits require authorization.
- Push: NO. No PR, deployment or remote mutation.

Subsequent user authorization: stage and commit all repository changes,
including the two `.ai/` planning documents, and push `main` to `origin`.
The baseline and verification results in this document describe the completed
bootstrap before that Git operation. Git history and remote refs record the
resulting commit and synchronization state.

## Bootstrap environment inspected (2026-10-27)

| Check | Observed result |
| --- | --- |
| Shell / path | PowerShell, `D:\myWORK\project\finpath` |
| `git --version` | `2.47.1.windows.2` |
| `node --version` | `v20.15.0` |
| `npm --version` | `10.7.0` |
| `codex --version` | `codex-cli 0.164.0-alpha.11.1` |
| Git identity | `user.name` and `user.email` are configured; no changes made |

Codex CLI returned its version but warned that stale temporary directories could
not be cleaned and PATH aliases could not be created because access was denied
under its user-profile temporary directory. This did not prevent document work.
No tools, packages, databases or global utilities were installed. The shell is
PowerShell rather than WSL; future dependency compatibility has not been tested.

System Git has `core.autocrlf=true`. Git emitted a warning that LF in README may
be replaced with CRLF on a future checkout. Current bootstrap text files were
verified to use UTF-8/LF and `.editorconfig` requests LF; no Git configuration was
changed. The warning did not cause `git diff --check` to fail.

## Bootstrap artifacts

- Extended `README.md`; added `AGENTS.md`, `.gitignore`, `.editorconfig`, this
  status file and `tasks/README.md`.
- Added empty `apps/web/`, `apps/api/`, `packages/core/`, `packages/contracts/`,
  `packages/persistence/`, `packages/ui/`, `docs/requirements/`,
  `docs/architecture/`, `docs/algorithms/`, `docs/decisions/` and `tests/`, each
  retained with `.gitkeep`.
- `tasks/` holds its index; `docs/` holds this status file. No approved product,
  architecture, algorithm or executable Step specification was created.

## Bootstrap verification (2026-10-27)

| Command / check | Verified result |
| --- | --- |
| `git rev-parse --show-toplevel` | Expected Windows-backed project root |
| `git remote -v` | Expected SSH origin for fetch and push |
| `git status --short --branch --untracked-files=all` | On `main`; README modified; only bootstrap additions and the two pre-existing `.ai/` files untracked |
| `git branch -avv` and `git symbolic-ref --short refs/remotes/origin/HEAD` | `main` tracks `origin/main`; cached remote HEAD is `origin/main` |
| `git log -5 --format=oneline` | Existing initial commit only |
| `git diff --check` | Passed, exit 0; LF/CRLF advisory described above |
| `git diff -- README.md` and new-file content inspection | Original heading retained; documentation/configuration only; no real financial data or credentials in bootstrap changes |
| `git diff --cached --name-only` | Empty; nothing staged |
| `Get-ChildItem -Path apps,packages,docs,tasks,tests -File -Recurse -Force` | Expected skeleton: 11 `.gitkeep` files plus project status and task index |
| PowerShell strict UTF-8/whitespace checks | All 6 document/config files use UTF-8, LF, final newline and no trailing whitespace |
| PowerShell placeholder/link/count checks | All 11 placeholders empty; local Markdown links resolve; candidate Step counts total 53 |
| `git check-ignore --quiet --no-index -- <path>` with individual path arguments | 18 sensitive/generated path cases ignored; 7 example/source/lock/prompt cases remain visible |

Ignore checks included nested environment files and the exact `.env.example`
exception, local D1/SQLite data, user imports/exports/backups, credentials, keys,
dependency/test output, SQL migration source, synthetic CSV fixtures and package
manifests/locks. No probe files were written. File names and contents were
reviewed; the pre-existing `.ai/` documents were neither edited nor staged.

No application tests, lint, type checks or builds were run: bootstrap
intentionally creates no package manifest, source code or CI files. No runtime
behavior, API contracts, database migrations or financial algorithms changed.

## Bootstrap follow-up (historical)

Bootstrap originally stopped pending formal documents and M00-01 authorization.
The user supplied Delivery2 and explicitly requested M00-01 on 2026-10-30; its
outcome and the next authorization gate are recorded at the top of this file.

## M02-01 category trees and historical reference evidence

- The user approved the optional posting classification and additive migration
  on 2026-11-28. See [ADR-0002](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0002-category-references.md).
- Synthetic SQLite and API cases cover defaults, three-level hierarchy,
  wrong-flow and cross-workspace parents, cycles, archival, archived writes,
  idempotent replay, and upgrading and reopening a database with posted history.
  The M01-06 reconciliation suite ran unchanged.
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156. From the
  repository root, `pnpm format:check`, `pnpm lint`, `pnpm typecheck`,
  `pnpm test` (48 regression, 41 Vitest, 2 harness), and
  `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (12 desktop and narrow cases) passed.
- Independent code review passed after the upgrade fixture was added. The
  reviewer verified that both earlier migrations and the M01-06 regression
  file are unchanged. The user-designated manual review gate is satisfied.
- [PR #11](https://github.com/guangtian0330/personalFinance/pull/11) merged into
  `main` as `0bf0712e87ff85b2b88691a4a82f215f1d2fd86a`.
  Both Ubuntu and Windows passed [GitHub Actions run 46165387485](https://github.com/guangtian0330/personalFinance/actions/runs/46165387485)
  for exact PR head `fff685cef71a7806b1ba77d0c2aa8f4785d30e4c`.

## M02-02 budget periods and version evidence

- The original Step left period overlap open. The user confirmed on 2026-11-28
  that annual and monthly budgets may be active together and that only one
  version may be active for each workspace, currency, period type and period.
  Activation retains the prior version and lines as a snapshot. See
  [ADR-0003](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0003-budget-period-versions.md).
- The additive schema and budget contract alignment were executed under the
  user's standing preauthorization clauses 1–6 (按长期预授权执行).
  Existing endpoints, migrations and regression suites were preserved.
- Synthetic SQLite tests cover annual and monthly coexistence, currency and
  workspace isolation, draft revisions, amount precision, rejected writes and
  rollback, supersession, direct snapshot replacement rejection, and reopen.
- Cloud Linux with Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 46 Vitest and 2 harness), and
  `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (12 cases).
- Independent review passed after fixes for SQLite replacement protection and
  D1 bind limits. The user-designated manual review gate is satisfied.
- [PR #13](https://github.com/guangtian0330/personalFinance/pull/13) merged into
  `main` as `4ed94dfb9463d37e44988743b163e82f166c2bd9`.
  Both Ubuntu and Windows passed [GitHub Actions run 46171211986](https://github.com/guangtian0330/personalFinance/actions/runs/46171211986)
  for exact PR head `27387480eb0f442cb46dad668afbcb5ae26cbbc5`.

## M02-03 budget variance and refund evidence

- On 2026-11-28 the user confirmed the cross-period rule left open by the
  original Step and same-period example. The refund reduces actual in its own
  occurrence period in the workspace timezone. The original period keeps the
  expense. See [ADR-0004](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0004-refund-reporting-period.md).
- The variance endpoint and contract align with the existing API design under
  the user's standing preauthorization clauses 1–6 (按长期预授权执行).
  Existing endpoints, migrations and regression suites were preserved.
- Synthetic SQLite/API cases cover 700 planned, 720 actual and +20 variance,
  transfers and card settlement, Toronto month boundaries, a later refund
  and its reversal, parent/child attribution once, and workspace/currency scope.
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 50 Vitest, 2 harness), and
  `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (12 cases).
- Independent review passed after linked refund and reversal category resolution
  was extended and regression tested. The user-designated manual gate is satisfied.
- [PR #15](https://github.com/guangtian0330/personalFinance/pull/15) merged into
  `main` as `db200704d724282960458bae966082ba2c18374d`.
  Both Ubuntu and Windows passed [GitHub Actions run 46192503630](https://github.com/guangtian0330/personalFinance/actions/runs/46192503630)
  for exact PR head `ee1cf9ed18884e4abca88d424b2600a417a169d1`.

## M02-04 monthly budget UI evidence

- The Step listed Web/UI files and required persisted budget creation and
  transaction traceability. The user approved the documented budget endpoints
  and explicit opt-in transaction IDs under standing preauthorization
  clauses 1–6 (按长期预授权执行). See
  [ADR-0005](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0005-budget-ui-api-alignment.md).
- The synthetic browser flow uses the real SQLite API and verifies month
  selection, keyboard and narrow viewport operation, CAD 700 planned versus
  CAD 720 actual, transaction traceability, legacy response shape, retention
  of another client's category edit, stale activation rejection, previous
  version retention, and a refund-only February at the Toronto month boundary.
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 50 Vitest and 2 harness), six retained M01-05 Web Node tests,
  and `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (14 cases). Existing M01/M02 tests ran unchanged.
- Independent review passed after the latest active version was reconciled at
  save time and an atomic activation precondition was added. The user-designated
  manual code review gate is satisfied.
- The first Windows run exposed a browser teardown reset on eager category
  loading and a subsequent fixture readiness timeout. The follow-up restored
  the original ledger startup requests and revised the new fixture readiness
  check. Full Linux checks and independent re-review passed again.
- [PR #17](https://github.com/guangtian0330/personalFinance/pull/17) was squash-merged into
  `main` as `9fed3f1673af8729e67aaf4dfe52fb1931ba77d1` after both Ubuntu and Windows passed
  [GitHub Actions run 46211121722](https://github.com/guangtian0330/personalFinance/actions/runs/46211121722) for exact PR head `5534524a916d8d00717ddecc46eeb0fe132977f7`.

## M02-05 budget and ledger reconciliation evidence

- The IT-001 synthetic fixture opens with CAD 10,000 in checking, CAD 100
  in card debt and CAD 9,900 in opening equity. Savings and the expense account
  open at zero. A purchase of CAD 300 and a late-January refund of CAD 30
  yield CAD 270 actual. The CAD 2,000 transfer and CAD 100 settlement add
  no expense. Checking CAD 7,630, savings CAD 2,000 and zero card debt
  reconcile to CAD 9,630 net worth at that point.
- A refund at midnight Toronto time reduces February actual by CAD 20 and
  leaves January alone. A backdated entry and its linked reversal reconcile
  within January. A replacement monthly budget retains the prior version,
  counts the child category once, and leaves the annual version active.
  The prior snapshot and journals survive reopen. Final annual actual is
  CAD 250 and net worth CAD 9,650.
- The browser checks that January, February and an empty March show their own
  monthly values while the annual plan is active. The prior desktop and narrow
  milestone cases continue to verify the actual, category and transaction UI.
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 51 Vitest and 2 harness), six retained M01-05 Web Node tests,
  and `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (16 cases). Independent code review passed.
- [PR #19](https://github.com/guangtian0330/personalFinance/pull/19) merged into `main` as `69f973486dc45abb256b61e0916be9ec55d7d223`.
  Both Ubuntu and Windows passed [GitHub Actions run 46212240392](https://github.com/guangtian0330/personalFinance/actions/runs/46212240392)
  for exact PR head `c46d8e75a3b63a58805ab104900a63287d53e4cd`.

## M03-01 feature manifest and visibility evidence

- The pure workspace policy validates manifest dependencies, derives available,
  enabled and coming-soon states, and preserves preferences and data when a
  feature is hidden. A synthetic SQLite/API fixture verifies the persisted
  budget remains readable to its authenticated owner and denied to an
  anonymous request even when Budget is hidden.
- The additive feature-state schema aligns with the PRD under standing
  preauthorization clauses 1–6 (按长期预授权执行). See
  [ADR-0006](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0006-feature-visibility-policy.md).
- On cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 54 Vitest and 2 harness), six retained M01-05 Web Node
  tests, and `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (16 cases). Independent code review passed.
- [PR #21](https://github.com/guangtian0330/personalFinance/pull/21) merged into `main` as `e20895574f361954ca9da0b5c74cfaab9423669a`.
  Both Ubuntu and Windows passed [GitHub Actions run 46213285967](https://github.com/guangtian0330/personalFinance/actions/runs/46213285967)
  for exact PR head `7aeb787b74577c5c72347c965a9e22f1e0eed335`.

## M03-02 optional onboarding profile evidence

- The three skippable questions persist enumerated answers and next-step
  progress per authenticated workspace member. A fresh or unfinished
  profile displays the relevant question on Home. A completed profile can
  be revisited and edited. Membership checks and revision guards preserve
  actor isolation and newer writes.
- The additive API and migration align with UF-01 under the user's standing
  preauthorization clauses 1–6 (按长期预授权执行). See
  [ADR-0007](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0007-onboarding-profile.md).
- Synthetic API and browser tests verify skip all, optional answers, retry,
  refresh and reopen, editing, concurrent stale requests, anonymous denial,
  second-actor isolation and inactive-member denial.
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 55 Vitest and 2 harness), six retained M01-05 Web Node
  tests and `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (18 cases). Independent re-review passed. Human onboarding UX belongs to M03-05.
- [PR #23](https://github.com/guangtian0330/personalFinance/pull/23) merged into `main` as `1c9cf63cc3497ea4e610e5b996e6ec5bb911975d`.
  Both Ubuntu and Windows passed [GitHub Actions run 46214597216](https://github.com/guangtian0330/personalFinance/actions/runs/46214597216)
  for exact PR head `9713ad1d5c81e917b34bb2851f288632b0701ecd`.

## M03-03 explainable recommendation evidence

- Rules map only explicit needs to modules and human-readable reasons.
  Rule IDs are opt-in. Declines are retained in the member profile and
  survive subsequent legacy requests and reopen. Preferences and
  authorization are independent of recommendations.
- Additive contract alignment follows the standing preauthorization
  clauses 1–6 (按长期预授权执行). Default response key sets remain the same.
  See [ADR-0008](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0008-explicit-need-recommendations.md).
- Cloud Linux, Node 24.22.1, pnpm 11.25.0 and system Chromium 156 passed
  `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`
  (48 regression, 57 Vitest and 2 harness), six retained M01-05 Web Node
  tests and `pnpm test:e2e --config /workspace/.finpath-toolchain/playwright.system.config.mjs`
  (18 cases). Independent re-review passed after legacy projection tests.
- [PR #25](https://github.com/guangtian0330/personalFinance/pull/25) merged into `main` as `fdfcb09d403be679df0e020e72f9ec92683f53a3`.
  Both Ubuntu and Windows passed [GitHub Actions run 46215837507](https://github.com/guangtian0330/personalFinance/actions/runs/46215837507)
  for exact PR head `ee4595234d2e8fd08365bf8e18f3eb5d8dd283a8`.

## M02-05 human budget UX acceptance

Muse (电子谦哥), delegated by the user on 2026-11-28 for all U gates,
reported PASS (8/8) on 2026-11-28 EST for
[PR #19 merge `69f97348`](https://github.com/guangtian0330/personalFinance/commit/69f973486dc45abb256b61e0916be9ec55d7d223).
Muse ran the commit in a sandbox with synthetic IT-001 data, checked the
M02-04/M02-05 matrix and retained screenshots.

1. Created the Groceries monthly budget in the UI and verified persistence after reload.
2. Verified CAD 270 actual from CAD 300 expenses less CAD 30 refund. CAD 2,000
   transfer and CAD 100 card settlement contributed nothing to budget lines.
3. Verified traceability to the exact two contributing transactions. The reviewer
   reported a CAD −200 display for a CAD 500 plan and CAD +70 for a CAD 200 plan.
   The CAD −200 observation and CAD 270 actual do not reconcile if measured at
   the same point. The submitted record does not specify the timing.
4. Verified the red, bold overspend label and plus sign.
5. Verified v2 activation and the unchanged superseded v1 via API.
6. Verified the empty month and the refund-only month with CAD −5 actual and CAD −105 variance.
7. Verified 390×844 layout without horizontal scrolling or clipping.
8. Verified Tab reachability and visible focus.

Follow-up backlog recorded by Muse (nonblocking for this gate)

- Expense classification only appears after the budget panel opens. An earlier
  unclassified expense can be omitted from budget actual without a notice.
- Refund and card settlement were recorded through persistence for this review.
  Their creation UI and HTTP routes are pending.
- Budget version history is available via API. A history view is pending.
- The under-plan label repeats the negative sign, and the folded page-bottom
  budget entry was difficult to discover.

## M03-04 dashboard and navigation evidence

- Muse's recorded M02-05 UX PASS satisfied the entry condition. The dashboard
  shows a per-currency account summary, a visible budget shortcut and a goal
  preview for a goal-focused profile. More explains disabled dependencies and
  upcoming modules. The budget shortcut addresses the discovery follow-up.
- The additive profile preference contract follows standing preauthorization
  clauses 1–6 (按长期预授权执行). The default GET projection is compatible.
  See [ADR-0009](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0009-dashboard-feature-preferences.md).
- Browser fixtures cover a transient preference request failure and recovery,
  keyboard navigation, no-goals and goal-focused profiles, disabled module
  state across reload, preserved budget data, and the narrow viewport.
- Cloud Linux passed `pnpm format:check`, `pnpm lint`, `pnpm typecheck`,
  `pnpm test` (48 regression, 57 Vitest and 2 harness), six retained ledger
  Node cases, and 20 E2E cases with system Chromium 156. Independent re-review passed.
- [PR #28](https://github.com/guangtian0330/personalFinance/pull/28) merged into main as 06b734146a781c0937f9549e82d4b11494a18189. [Exact-SHA CI](https://github.com/guangtian0330/personalFinance/actions/runs/46226247700) passed on Ubuntu and Windows for b0ba68719e06242cdc090f4b7269c1a12085d324.

## M03-05 onboarding, privacy and accessibility evidence

- The browser fixture covers skip all, persisted resume and edit, durable
  decline, keyboard and narrow viewport, and budget data surviving off/on.
- Unsupported deep links explain the fallback and focus Home. Budget
  visibility does not alter authentication or access to stored budgets.
  The privacy case checks console, browser storage, fixture output, URLs
  and other request bodies for survey fields and synthetic answers.
- Cloud Linux format, lint, typecheck, full test (48 regression, 57 Vitest,
  2 harness), six retained ledger Node cases and 22 E2E cases passed.
  Independent code re-review passed.
- [PR #30](https://github.com/guangtian0330/personalFinance/pull/30) merged into main as 79fb8a255c5dc9423fba2d761049347c3716a561. [Exact-SHA CI](https://github.com/guangtian0330/personalFinance/actions/runs/46227380418) passed on Ubuntu and Windows for f519218cfaea489d58fb4b19e112b728d646ec85.

## M03-05 human onboarding and features UX acceptance

Muse (电子谦哥), acting under the user's standing delegation, reported
PASS (8/8) at 00:35 EST on 2026-11-29 after running
[PR #30 merge `79fb8a2`](https://github.com/guangtian0330/personalFinance/commit/79fb8a255c5dc9423fba2d761049347c3716a561)
in a sandbox. The reviewer reported these results:

1. Completed the three-screen onboarding flow.
2. Skipped onboarding, resumed it from settings and verified saved answers.
3. Observed no real financial data or personal information in onboarding or the UI.
4. Disabled and reenabled a module and verified its data remained available.
5. Verified that the route guard blocked or redirected the restricted page
   in the incomplete-onboarding scenario.
6. Verified keyboard reachability and visible focus.
7. Verified the 390 px layout without overflow or obstruction.
8. Passed both cases in the repository's M03-05 E2E spec.

Nonblocking follow-up: Muse measured `.eyebrow` text at 4.44:1 against the
4.5:1 target. Track the contrast improvement in a later UI Step.

## M04-01 goal aggregate and lifecycle evidence

- The user confirmed on 2026-11-29 that Draft, Queued, Active and Paused
  can be cancelled. Funded, Executing and Completed reject cancellation.
  See [ADR-0010](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0010-goal-cancellation-and-lifecycle.md).
- Additive schema and contracts follow standing preauthorization clauses 1–6
  (按长期预授权执行). Components inherit the aggregate lifecycle and currency
  and contribute to its target without occupying a separate active slot.
  SQLite tests verify single-winner transitions, snapshot reopen, and
  append-only history. Existing regression suites ran unchanged.
- Cloud Linux format, lint, typecheck, full test (48 regression, 59 Vitest
  and 2 harness), six retained ledger Node cases and 22 E2E cases passed.
  Independent code review passed.
- [PR #33](https://github.com/guangtian0330/personalFinance/pull/33) merged into main as `e25e90155f8f00fb44083bbc8c216d003474afa4`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46272539446) and independent review passed for `c3e187d5772d99166b4a242e81252a6dbdfeb809`.

## M04-02 goal horizon and funding gap evidence

- GOAL_HORIZON v1 compares date-only values against inclusive three- and
  five-calendar-year anniversaries. A leap-day anniversary uses the last day
  of February when its target year is not a leap year.
- GOAL_MONTHLY_NEED v1 takes the specified remaining whole months as input,
  calculates gap and rounded-up monthly need in exact native minor units,
  and distinguishes funded, overdue, missing and scheduled inputs.
- Synthetic vectors cover CAD 12,000 over 12 months, one minor unit over
  three months, a capped final-month remainder, zero/negative months,
  currency mismatch, maximum signed-64-bit input and leap-day boundaries.
- Cloud Linux format, lint, typecheck, full test (48 regression, 62 Vitest
  and 2 harness), six retained ledger Node cases and 22 E2E cases passed.
  Independent code review passed.
- [PR #35](https://github.com/guangtian0330/personalFinance/pull/35) merged into main as `92b1039225d4ed88c4978a47a07b8f599b6ea333`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46273707684) and independent review passed for `a0c772b6db070c6c3d906694dcea47766676be69`.

## M04-03 virtual reservation evidence

- The IT-002 fixture reserves CAD 3,000 and CAD 2,000 against CAD 5,000 of
  eligible cash and rejects another CAD 1. Release and reassignment leave
  journal entries, account balances and net worth intact.
- Linked reassignment entries commit atomically. Tests cover rollback when
  the destination is invalid, concurrent allocation, idempotent replay,
  membership downgrade, append-only storage and exact high-value arithmetic.
- Migration 0006 follows standing preauthorization clauses 1–6
  (按长期预授权执行). See [ADR-0011](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0011-virtual-reservation-events.md).
- Cloud Linux format, lint, typecheck, full test (48 regression, 63 Vitest
  and 2 harness), six retained ledger Node cases and 22 E2E cases passed.
  Independent re-review passed.
- [PR #37](https://github.com/guangtian0330/personalFinance/pull/37) merged into main as `1feac3e6882f51edd520cb82cd1acb787cd18658`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46275260286) and independent review passed for `c534154151e20ba7d8deac20a0d4124967ad6a10`.

## M04-04 active goal limit evidence

- The user confirmed on 2026-11-29 that a workspace can have three active
  top-level goals. Components and other lifecycle states have no slot.
- Migration 0007 and the documented goal API follow standing authorization
  clauses 1–6 (按长期预授权执行). See
  [ADR-0012](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0012-active-goal-limit.md).
- The synthetic IT-003 scenario races two SQLite connections for the third
  slot. One wins. The loser receives GOAL_ACTIVE_LIMIT without changing its
  state, version or event history. Pausing frees a slot. Stale versions are
  rejected. A composite does not occupy extra slots.
- Cloud Linux format, lint, typecheck, full test (48 regression, 64 Vitest
  and 2 harness), six retained ledger Node cases and 22 E2E cases passed.
  Independent review passed.
- [PR #39](https://github.com/guangtian0330/personalFinance/pull/39) merged into main as `4d57aeb8c7c3aad9172821da4ce428324ad7eb25`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46276659345) and independent review passed for `149d779117b3d549c75b8a6bdce8b8a729750747`.

## M04-05 goal management and funding preview evidence

- Desktop and narrow browser fixtures verify a car goal, a wedding goal
  with components, deadlines, queue and activation consent, keyboard
  focus, and persistence after reload. The More entry opens the preview.
- The documented read-only funding preview returns eligibility, currency,
  state or available-funds reasons. Additive alignment follows standing
  preauthorization clauses 1–6 (按长期预授权执行). See
  [ADR-0013](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0013-goal-management-preview.md).
- Cloud Linux format, lint, typecheck, full test (48 regression, 64 Vitest
  and 2 harness), six retained ledger Node cases and 24 E2E cases passed.
  Independent re-review passed after discovery and confirmation focus fixes.
- [PR #41](https://github.com/guangtian0330/personalFinance/pull/41) merged into main as `ffdb206d20a8d046bcbd572d568bcb0cd3860be1`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46278250223) and independent review passed for `84fcacfece03fdcbd8b5a37f2199308798f98168`.

## M04-06 funding pools and ledger evidence

- The user confirmed on 2026-11-29 that a withdrawal or reversal that
  would leave less cash than outstanding reservations must be rejected
  atomically. Explicit release enables retry. See
  [ADR-0014](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0014-reservation-shortfall.md).
- The additive guard and typed conflict follow standing preauthorization
  clauses 1–6 (按长期预授权执行). The two-connection fixture covers the
  withdrawal/reservation race, exact balances, unchanged rejected history,
  same-key retry and the active goal quota.
- Cloud Linux format, lint, typecheck, full test (48 regression, 65 Vitest and
  2 harness), six retained ledger Node cases and 24 E2E cases passed.
- Independent review passed. The concurrency test verifies local SQLite behavior.
- [PR #43](https://github.com/guangtian0330/personalFinance/pull/43) merged as `4cc9ba7ac1651616934030491647088fb635f6c2`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46291255446) passed for `03cecfc9ae4ab1502a58adab5452cf3001a3dd44`. Cloud Linux build passed.
### Human U gate — PASS 8/8

Muse (电子谦哥), delegated by the user, ran merge commit
`4cc9ba7ac1651616934030491647088fb635f6c2` in the sandbox with synthetic
IT-002/003 fixtures on 2026-11-29, approximately 13:10–13:30 EST.

1. Reserving CAD 3,000 for the car and CAD 2,000 for travel reduced available cash to zero. Releasing CAD 500 restored availability to 50,000 cents.
2. Car, travel and wedding filled all three active slots. The fourth activation was refused with a prompt to pause a goal first.
3. The wedding had two components and used one active slot.
4. The withdrawal/reversal gate passed. With CAD 5,000 reserved, a CAD 500 transfer returned HTTP 409 `RESERVATION_SHORTFALL`. The ledger and idempotency key stayed unchanged. After releasing CAD 500, the same transfer succeeded and balances reconciled.
5. Goal creation, activation confirmation and cancellation, funding preview and reload persistence worked. Rejection kept the entered amount and showed a clear message. No page errors were observed.
6. Replaying the same key returned a consistent result. The M04-06 test and both M04-05 E2E tests passed.
7. Keyboard navigation and visible focus passed.
8. The 390 px viewport had zero horizontal overflow.

Nonblocking follow-ups: reserve/release currently use the persistence layer.
Track UI and HTTP entry points for M05 allocation, the reserved total in the
preview, and the shortfall amount in the rejection message. The M03-05
`.eyebrow` contrast follow-up (4.44:1) and existing M02-05 follow-ups remain open.

## M05-01 algorithm registry and decision evidence

- Registry uses semantic versions and separates reference methods from product
  policy. Accepted decisions capture workspace/actor, input snapshot and SHA-256,
  weight policy and provenance. Migration 0009 adds decision storage and guards
  against unauthorized acceptance and changes to accepted rows.
- Three focused tests exercise replay with a synthetic upgrade, unknown versions,
  corrupt hashes, tenant scope, actor permissions and immutable history.
  Independent re-review passed after adding the atomic membership guard.
- Cloud Linux format, lint, typecheck, build and full test passed (48 regression,
  68 Vitest, 2 harness). Six retained ledger Node cases passed. All 24 browser
  cases passed with the workspace system Chromium configuration after the default
  Playwright cache proved to lack its browser binary.
- [PR #46](https://github.com/guangtian0330/personalFinance/pull/46) merged as `3e4ffeb32659566fcc496347c55d0b990c4179f2`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46296120916) passed for exact head `c6f51237d557a9083b623bdc2a97e6ff0a4343cc`.

## M05-02 priority and funding-pressure evidence

- The user confirmed V1 weights, urgency boundaries and non-scoring statuses
  on 2026-11-29. [ADR-0015](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0015-priority-urgency-policy.md)
  records the product rule and exact arithmetic. This resolves the question
  recorded in PR #47.
- Twelve focused cases cover exact scores, threshold boundaries, overdue and
  uncertain states, fully funded exclusion, stable ties, monotonicity and a
  one-percentage-point sensitivity example. Independent re-review passed.
- Cloud Linux format, lint, typecheck, build and full tests passed (48 Node
  regression, 80 Vitest, two harness), plus six retained ledger cases and
  all 24 Playwright cases with the workspace system Chromium configuration.
- [PR #48](https://github.com/guangtian0330/personalFinance/pull/48) merged as `057c1df301700dfa4269147ad0da06140f6d9e1e`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46298384878) passed for `8289eb8391b1f30335886119d931e63df403bec0`.

## M05-03 safe cash and risk evidence

- CAD 2,000 baseline and CAD 1,000 shock capacity support IT-004. Projected
  liquidity counts annual commitments in their scheduled month and consumes
  net payroll once. The horizon trough limits proposed earmarks without
  changing baseline cash. Reserve months, warning buffer and critical-floor
  policy are explicit inputs.
- Five focused cases cover calendar boundaries, the horizon trough, reserve
  replenishment, zero versus unknown income, unavailable FX and invalid input.
  Independent re-review passed after distinguishing monthly and horizon risk.
- Cloud Linux format, lint, typecheck, build and full tests passed (48 Node
  regression, 85 Vitest and two harness), plus six retained ledger cases and
  all 24 Playwright cases with the workspace system Chromium configuration.
- [PR #50](https://github.com/guangtian0330/personalFinance/pull/50) merged as `e847de31e63021d4110d2250fadf45c8d81afa90`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46299498726) passed for `945058bfd91cc86f65753eee4c722d0e89c101cf`.

## M05-04 funding plan preview evidence

- The user confirmed the one-preview overrides and data-insufficient behavior
  on 2026-11-29. [ADR-0016](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0016-funding-preview-scenario-inputs.md)
  records that decision and resolves the question from PR #51. The preview
  endpoint follows the existing API design. Its single-statement workspace
  snapshot binds goal, liquidity and reservation facts to the input hash.
- Three focused cases cover IT-004 proposal amounts (CAD 1,000/200/800 at
  capacity CAD 2,000 and 1,000/0/0 under shock), invalid and missing input,
  protected constraints, goal limit, deadline shortfall and zero mutation.
  Independent re-review passed after the consistent-snapshot fix.
- Cloud Linux format, lint, typecheck, build and full tests passed (48 Node
  regression, 88 Vitest and two harness), plus six retained ledger Node cases
  and the 24 Playwright cases using workspace system Chromium. The first browser
  run timed out on one existing dashboard case. The full rerun passed.
- [PR #52](https://github.com/guangtian0330/personalFinance/pull/52) merged as `d261845c38ef855cef7fe896215cc0bdf63c3dda`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46301837273) passed for `64b707c63eb14497982a69ef3a8a7e56b6235105`.

## M05-05 funding comparison and confirmation evidence

- 「Muse 代决，用户 2026-11-29 授权」.
  [ADR-0017](../.ai/FinPath_Delivery2_v1/docs/decisions/ADR-0017-funding-plan-confirmation.md)
  follows the designed confirmation endpoint and ADR-0016's read-only preview
  boundary. An opt-in preview returns an expected revision and plan ID.
  Confirmation recomputes the inputs hash and atomically checks the workspace
  snapshot and revision before accepting. Committed plans and their decision
  traces are immutable. Migration 0010 adds the linked acceptance snapshot.
- Integration verifies stale and overlapping confirmations, consistent replay,
  current actor authorization, compatible historical decoding and unchanged
  journal/reservations. Browser cases compare alternatives, cancel, confirm,
  preserve new history when an older read arrives, and reload the saved plan.
  Independent final re-review passed.
- Cloud Linux format, lint, typecheck, build and full tests passed (48 Node
  regression, 89 Vitest and two harness), plus six retained ledger cases and
  26 Playwright cases using workspace system Chromium.
- [PR #54](https://github.com/guangtian0330/personalFinance/pull/54) merged as `8ed6268a7345af7fb5011834ac97eeaca115cedd`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46303444043) passed for `036f286e0de58783c4546caa5b1ed0172716f27a`.

## M05-06 allocation integration evidence

- IT-004 verifies the CAD 2,000 and CAD 1,000 scenarios, unchanged ledger,
  reservations and lifecycle, and exact accepted-history replay after reopening.
- The fixed-seed 120-scenario test covers active counts zero through three,
  monthly limits, protected contributions and nonnegative amounts. The
  one-minor-unit rounding vector preserves integers above JavaScript's safe
  number range. The sensitivity example reverses a 3.30 tie after shifting
  one percentage point from urgency to importance.
- Cloud Linux format, lint, typecheck, build and full tests passed (48 Node
  regression, 93 Vitest and two harness), plus six retained ledger cases
  and 26 browser cases using the workspace system Chromium. Independent
  code review passed. Muse accepted the human U gate (PASS 5/5).

- [PR #56](https://github.com/guangtian0330/personalFinance/pull/56) merged as `4a4a2b68bb08f5e32ae551d0ca9e3650e3824118`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46319932702) passed for exact head `19835f5c0d2437b30d20b7c737abd6894f015925`.

### M05-06 Muse U 验收清单

验收版本为 `4a4a2b68bb08f5e32ae551d0ca9e3650e3824118`。

1. 在沙箱使用 IT-004 合成数据运行 M05-06 合并版本。安全额度为
   CAD 2,000 时，核对购车 1,000、旅行 200、退休 800。
2. 将安全额度降到 CAD 1,000，沿用购车优先假设。核对 1,000／0／0，
   并检查缺口、预计筹资时间与可考虑暂停的说明。
3. 取消确认，核对已接受计划、目标状态、预留和账本保持不变。
4. 明确确认经审阅的版本，核对算法、版本、确认人和历史记录。
   重启后核对历史可回读，期间没有实际转账。
5. 记录验收人、日期和时区、合并 SHA、沙箱与合成数据、逐项结果、
   总体 PASS/FAIL、截图或复现证据，以及非阻塞问题。M06-03/M06-04
   的生活事件确认界面以该 U 关通过为前置。

## M06-01 recurrence and forecast evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0018 records workspace-local
  month boundaries, anchored date clamping, inclusive stops, explicit
  posted/projection provenance and uncertain inputs. Net payroll is counted once.
- The read-only server forecast combines these flows with M05-03 and returns
  versioned SHA-256 input evidence. The SQLite integration checks that replay
  is deterministic and the posted journal is preserved.
- Linux format, lint, typecheck, build, 48 Node regression, 97 Vitest, two
  harness and six retained ledger cases passed. All 26 browser cases passed
  using workspace system Chromium. Independent re-review passed.
- [PR #58](https://github.com/guangtian0330/personalFinance/pull/58) merged as `fd549a8f49518e3c16be46c552607fd40e433678`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46321034361) passed for `b5dad8a7224798424b234b6bb23a9200395ac222`.

## M06-02 detached scenario evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0019 records the designed
  scenario routes, explicit hypothetical overlays, dated liquidity inputs,
  and additive scenario storage. The server derives workspace currency,
  time zone, opening availability and goal deadline.
- The SQLite API integration verifies CAD 2,000 to CAD 1,000, an isolated
  deadline delay, stable replay with reordered rules, date cutoff and
  same-day duplicate prevention, restart persistence, tenant isolation and
  unchanged ledger, budget, goal and accepted plan tables.
- Linux format, lint, typecheck, build, 48 Node regression, 98 Vitest,
  two harness, six retained ledger and 26 browser cases passed using
  workspace system Chromium. Independent re-review passed.
- [PR #60](https://github.com/guangtian0330/personalFinance/pull/60) merged as `683288923ff87238fdd27f36c3e63489c4b0c356`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46322291842) passed for `4ef7a63362b150972a100df206c88ad6a448856a`.


### M05-06 human U acceptance — PASS 5/5

Muse (电子谦哥), delegated by the user, ran merge
`4a4a2b68bb08f5e32ae551d0ca9e3650e3824118` with synthetic IT-004 data in
the sandbox on 2026-11-29, 18:00–18:25 EST.

1. CAD 2,000 baseline allocated 1,000 to car, 200 to travel and 800 to
   retirement. ETAs were 12, 18 and 63 months. API amounts were
   100000, 20000 and 80000 minor units.
2. CAD 1,000 shock allocated 1,000/0/0 in the same order. Travel showed a
   CAD 200 gap with FUNDING_SHORTFALL and PAUSE_CANDIDATE. No amount was negative.
3. Cancel left history empty and all seven ledger tables byte-for-byte
   unchanged. The opening transaction remained, allocation events stayed at
   zero, and goals remained active.
4. Confirmation saved version 1 (GOAL_ALLOC_RULES 1.0.0, actor
   synthetic-local-developer). History survived API restart. Proposal replay
   was byte-identical, including inputsHash regardless of goal order.
   Repeated confirmation of the same planId was idempotent. The confirmed
   shock became version 2. No real transfer occurred.
5. Five M05-04/05/06 repository tests and both M05-05 browser cases passed.
   Keyboard focus remained visible and 390 px horizontal overflow was zero.

Nonblocking follow-ups: zero allocation lines lack both ETA and an explicit
“not allocated this period” label. Algorithm, version and actor require opening
the history disclosure. Reserve/release UI and HTTP entry points, displaying
total reservations in preview, and the 4.44:1 eyebrow contrast remain tracked.

## M06-03 car purchase and operating-cost evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0020 records the
  separation of purchase lifecycle confirmation and optional budget consent.
  The lifecycle batch rechecks coverage for active and paused goals. Costs
  become a future budget draft with an explicit month and categories.
- SQLite integration verifies underfunded denial, lifecycle history, preview
  and cancel isolation, idempotent acceptance, stale categories and unchanged
  reservations, journal and active budget. Desktop and narrow browser cases
  exercise both confirmations, cancellation, accessible focus and draft creation.
- Linux format, lint, typecheck, build, 48 Node regression, 99 Vitest, two
  harness, six retained ledger and 28 browser cases passed using workspace
  system Chromium. Independent re-review passed.
- [PR #63](https://github.com/guangtian0330/personalFinance/pull/63) merged as `99ce1670ad5a201abc77ada93dda6d24979af6a9`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46325144454) passed for `ef188abd05832cb88dfcf13e2f30bc099c5336de`.

## M06-04 retirement transition evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0021 records workspace
  effective dates, selectable expenses and projected income, plus the
  accumulation, transition and drawdown boundaries.
- Consent atomically creates the future-period budget version and immutable
  transition snapshot. The normal budget view retains the prior effective
  version until the boundary. Tests cover the day before and exact effective
  instant, duplicate confirmation, snapshot replacement denial, older budgets,
  other goals, posted income and no ledger side effects.
- Linux format, lint, typecheck, build, 48 Node regression, 102 Vitest, two
  harness, six retained ledger and 30 browser cases passed using workspace
  system Chromium. Independent re-review passed.
- [PR #65](https://github.com/guangtian0330/personalFinance/pull/65) merged as `934bdd6be0ad45d72a2faef0f9895ef288556fc5`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46326648933) passed for `b14d8891e63f3af45f7e0a8fb8f7ff389ac5d25e`.

## M06-05 scenario and life-event evidence

- IT-004/007 exercises detached shock replay, car cost draft and competing
  retirement confirmations. One confirmation creates version 3 and one
  conflicts. Replaying accepted IDs leaves versions unchanged.
- Historical variance, accepted allocation plan, goals and journal evidence
  remain unchanged. Existing browser cases cover cancellation and the budget
  effective boundary.
- Linux format, lint, typecheck, build, full test, six retained ledger cases
  and 30 browser cases passed. Independent review passed.

## M07-01 native net-worth evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0022 specifies workspace-local
  day boundaries and historical recomputation in native currencies.
- SQLite reconciliation covers exact timestamps, archived account balances,
  signed amounts, and loan principal versus interest. The browser cases
  verify distinct CAD and JPY amounts and the workspace as-of label.
- Linux format, lint, typecheck, build, 48 Node regression, 105 Vitest,
  two harness, six retained ledger and 32 browser cases passed. Independent
  final review passed.
- [PR #69](https://github.com/guangtian0330/personalFinance/pull/69) merged as `873d33d118437545985374b89f53df2f31203f79`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46329521861) passed for `1fcf8ec0da3838923b6cd2deb30b91891ad2de0e`.

## M07-02 dated FX evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0023 records
  same-day manual FX provenance, the existing half-away rounding policy,
  and opt-in conversion without changing native report responses.
- IT-008 verifies distinct CAD and JPY balances, exact minor-unit rounding,
  missing and zero rates, dated provenance, isolated FX movement and
  unknown investment basis. The storage gate denies viewer replays.
- Linux format, lint, typecheck, build, 48 Node regression, 107 Vitest,
  two harness, six retained ledger and 34 browser cases passed. Independent
  final re-review passed.
- [PR #71](https://github.com/guangtian0330/personalFinance/pull/71) merged as `f46c1a88fbfa84bb66d772953aa1a59fa004cad2`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46330946135) passed for `73c0deeaa75ec5c41fe9a1b4bb3bce6d082525e5`.


## M07-03 bounded CSV import evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0024 records explicit column
  mapping, workspace-local dates, sign conventions, the transaction cap,
  and redacted duplicate evidence.
- IT-006 partial verifies no writes during preview, no partial commit for
  invalid or foreign rows, concurrent reimport deduplication, viewer denial,
  rollback on reserve shortfall, and literal spreadsheet-sensitive text.
  M07-04 carries the safe CSV export requirement.
- Linux format, lint, typecheck, build, 48 Node regression, 109 Vitest,
  two harness, six retained ledger and 36 browser cases passed. Independent
  final re-review passed.
- [PR #73](https://github.com/guangtian0330/personalFinance/pull/73) merged as `a4540fecfcfc1413461d02bbe0b32965d90204e5`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46332895118) passed for `2a76dba69547bedf4018a6a89bc9d358525efbd4`.


## M07-04 backup and restore preflight evidence

- 「Muse 代决，用户 2026-11-29 授权」. ADR-0025 records the bounded
  V1 financial backup, owner-only export and preflight, and CSV text protection.
- IT-006 partial verifies allowlisted data, exact minor-unit totals, a clean
  isolated target, no writes, stable digest, and rejection of foreign,
  corrupt or duplicate archives. The first review identified five missing
  relational checks, now covered by regression cases.
- Linux format, lint, typecheck, build, 48 Node regression, 111 Vitest,
  two harness, six retained ledger and 38 browser cases passed. Independent
  final re-review passed.
- [PR #75](https://github.com/guangtian0330/personalFinance/pull/75) merged as `512633e6f755d5ed46074699819b6f77074de15e`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46334677343) passed for `a0d191042fc2cbc497ff3b350d0a69edc3c4bfb3`.

## M07-05 annual reports and data portability evidence

- IT-001 reconciles annual grocery actuals of CAD 270 and net worth of
  CAD 9,630. The transfer and card settlement do not add consumption.
- IT-008 separates CAD and JPY, exposes missing dated FX and provenance,
  and reconciles CAD −270 of operating savings separately from CAD 0.10
  of exchange-rate movement.
- IT-006 validates an isolated empty SQLite target, replays a synthetic
  export with database constraints enabled, and compares the re-export,
  digest, annual report, native balances and reservation events. Duplicate
  restore is rejected. The failure paths redact the input and write no logs.
- Linux format, lint, typecheck, build, 48 Node regression, 112 Vitest, two
  harness, six retained ledger and 38 browser cases passed. Independent
  code review passed.

- [PR #77](https://github.com/guangtian0330/personalFinance/pull/77) merged as `4b28bbfb105a9e465c9303784daa91fa7e849a4a`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46790822439) passed for `cc94e0e1ef3e75dfb7a7ad34dfa0987bffc7d0cd`.

### M07-05 U acceptance — PASS 5/5

用户于 2026-11-28 长期委派 Muse（电子谦哥）代验。Muse 于 2026-12-01
21:08–21:20 America/Toronto 在沙箱实测 PR #77 合并提交
`4b28bbfb105a9e465c9303784daa91fa7e849a4a`，使用 IT-001/006/008 合成数据。

1. 年度原币分列 CAD 9,630.00 和 JPY 100。食品实际 27,000 分，含退款，排除转账与结算。
2. 逐条列明汇率日期及来源，缺汇率时显示「数据不足」。汇兑影响 +CAD 0.10，储蓄 −CAD 270.00。
3. 畸形 CSV 提示「存在无效行，本批无法导入」，账本摘要不变。重复提交返回 `{committed: 0, duplicates: 1}`。
4. JSON 下载与 API 导出逐字节一致，CSV 保护文本为 `"'@synthetic purchase"`。
   空库恢复得到 8 账户、5 交易、13 分录、1 预算、1 目标、1 预留事件。摘要一致，foreign_key_check 为空。
5. status/alert 可读，键盘焦点有 3px 轮廓，390px 下三个面板均无横向溢出。

非阻塞观察：candidateId 纳入 reference，变更列映射可能将同一行识别为不同记录，符合 ADR-0024。

### M08-01 preliminary analysis

- Better Auth 1.7.29 and its Drizzle adapter are MIT according to the npm
  registry. The framework documents native Cloudflare D1, and its
  email/password flow includes recovery. Auth.js 0.41.3 is ISC, and its
  Credentials provider requires the application to implement password
  persistence, rate limiting and recovery. [Better Auth installation](https://better-auth.com/docs/installation) · [Auth.js Credentials](https://authjs.dev/getting-started/authentication/credentials)
- The technically preferred candidate is the self-hosted Better Auth
  library behind the existing API adapter boundary. Implementation should
  derive the current workspace from verified server-side membership and
  fail closed for absent configuration and all deployed mock modes.
- Provider documentation notes that D1 does not support the transaction
  mode used to make password reset and session revocation atomic. M08-02
  should verify the reset and old-session outcomes before enabling access.
  Real deployment requires a signing secret and recovery-mail delivery.
  The adapter design and synthetic tests can be prepared without provisioning
  either. [Better Auth password and recovery](https://better-auth.com/docs/authentication/email-password)
- Muse closed the M07 U gate on 2026-12-01.

## M08-01 session adapter evidence

- Muse 代决，用户 2026-11-29 授权. ADR-0026 selects self-hosted Better Auth
  for the server-side session boundary. Synthetic dependency injection tests
  cover cookie-only reads, fresh membership, expiry, deployed mock denial
  and absent configuration. Live sessions and credentials remain unconfigured.
- Independent security and design review passed. Linux format, lint, typecheck,
  build, 48 Node regression, 116 Vitest, two harness, six ledger and 38
  system Chromium cases passed. M07 U PASS 5/5.

## M08-02 self-hosted authentication evidence

Muse 代决，用户 2026-11-29 授权。ADR-0027 follows the 2026-12-12 local
validation authorization. Better Auth registration, cookie login, logout,
single-use recovery, expiry and revocation passed in an isolated memory
database. Browser recovery feedback used simulated responses. Hosted D1
and external mail delivery remain unverified. Linux format, lint, typecheck,
build, 48 Node regression, 117 Vitest, two harness, six ledger and 40 browser
cases passed. Independent re-review passed after strict request validation.

## M08-03 verification

Muse 代决，用户 2026-11-29 授权。ADR-0028 defines personal workspace roles. Two-workspace tests cover accounts, pagination, goals, exports, nested import and journal rejection, origin checks and role revocation. Linux format, lint, typecheck, build, 48 Node regression, 118 Vitest, two harness and six ledger cases passed. Two overlapping browser runs interfered with the shared port and trace directory. A standalone system Chromium rerun passed all 40 cases. Independent re-review passed.

## M08-04 verification

按长期预授权执行，依据 M08-04、SECURITY §6–9、PRD identity 与 API 429 约定。Muse 代决，用户 2026-11-29 授权。ADR-0029 keeps exports and existing data intact. Migration 0015 records owner-scoped requests and cancellation only. Independent re-review passed after completing migration metadata and excluding invalid origins, operations and media types from quota. Drizzle regeneration found no changes. Linux format, lint, typecheck, build, full tests (119 Vitest), ledger regression and 40 Chromium cases passed. Synthetic window tests verified 20 auth and 60 bulk requests before 429, recovery at 60 seconds, redacted audit and unchanged backup. Limits and audit are instance-local. Production retention remains unapproved.

## M08-05 verification

Independent review passed. Linux format, lint, typecheck, build, 48 regressions, 120 Vitest, two harness, six ledger and 40 browser cases passed. See SECURITY.md for local Better Auth and two-workspace evidence and production gaps. No external environment or credentials.

### M08-05 U — PASS，生产发布仍受阻

Muse（电子谦哥，用户委派）于 2026-12-12 14:31–14:35 America/Toronto
在沙箱合成本地等价环境实测 PR #87 合并提交
`16060d815e7d3d8b92eac828fbdc78b6740ce8b6`。据代验记录，全新克隆、
`pnpm install --frozen-lockfile` 和 build 通过，M08-01 至 M08-05 五个测试文件 8/8 通过。

- 注册、登录、恢复、会话过期和登出通过。A/B 工作区列表独立。
- 跨区转账、修改目标、校验备份和导入均被拒绝。viewer 无法导出或申请删除。
- 通用错误无细节泄漏，securityAudit 与 console 均无密码、cookie、邮箱、资产 ID 或会话令牌。
- 异源请求返回 401，限流返回 429 并按期恢复，生产配置拒绝 mock auth。

本关未授权生产发布。继续本地 M09 验证。

## M09-01 verification

User-authorized 2026-12-12 local equivalent only. Two staging asset manifests matched. SQLite-compatible staging copies upgraded from 0013 through 0015 twice on open, forced conflict rolled back 0014 and the prior copy remained byte-identical. Anonymous denial and mock rejection passed. Independent review, Linux format, lint, typecheck, build, full tests (122 Vitest), ledger and 40 browser cases passed. No external account, credentials, D1 binding or deployment. Hosted evidence remains a launch gap.

## M09-02 verification

Linux format, lint, typecheck, build, full tests, ledger and 40 Chromium cases passed. Independent re-review passed after using authenticated HTTP for goal creation, activation, stale retries and lists. Synthetic account provisioning, reversal and reservation use internal adapters where no create API exists. CAD 5300 income less 300 expense and a reversed correction leaves 5000, fully reserved with one race winner. Four balanced journals, one budget after activation retry, one accepted plan after confirmation replay. IT-001–005 including quota races, capacity shock and tenant denial reran alongside IT-006–008. Prior UX acceptances recorded through M08-05. Local evidence only.

## M09-03 verification

Muse 代决，用户 2026-11-29 授权。Independent workload review before measurement and final recomputation passed. Linux format, lint, typecheck, build, full tests, ledger and 40 Chromium cases passed. See DEPLOYMENT.md and tests/performance/M09-03.linux.csv for synthetic measurements and dated primary limits. 25-item page used 51 prepares. Single-page CPU p95 19.171 ms and 12-month preview p95 12.530 ms require hosted verification. No hosted or paid execution.

## M09-04 verification

Independent review subtask witnessed a separate M09-04 and M07-04 rerun at 2026-12-12 20:19 UTC on Linux Node 24.22.3 against e8111af plus drill SHA-256 c8884bba3b897f43d0d3c21ce4ab9bca055864148c67fd2021b55de5f2db5984. Three tests passed. 278528 bytes restored and verified in 3.97 ms, matching all 21 table digests and counts, CAD debit and credit 12000 minor each, reserved 5000 and available 7000. Failure cases did not overwrite prior data. Linux format, lint, typecheck, build, full tests, ledger and 40 Chromium cases passed. See docs/operations/M09-04-recovery.md for scope and incident procedure. Hosted D1, encrypted recovery and production continuity remain unverified.

## M09-05 review evidence — local proposal accepted by delegation

Candidate `2a45dfadc26ea88720904f8f5a52bcc3fb2375fc` is the merge of PR #95.
PR #96 merged as `09cb83573f1dc24c4ff33d1b9118a66e68cda218` after
[Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49022606620)
passed on `986af792035fe394f79d663104b1254dc0f46b38`. It changes trackers only.
The Linux candidate rerun passed format, lint, typecheck, build, 48 regressions,
126 Vitest, two harness, six ledger and 40 Chromium cases. The independent reviewer
validated proposal evidence and reproduced all 92 package/version/license entries.
See [review](release/M09-05-proposal.md) and [inventory](release/M09-05-licenses.md).
Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。
No tag, release, deployment or credential entry. User follow-up review remains separate.
