# FinPath task index

## 本地优先单机版

实现集成 **10/10 Integrated**（LOCAL-01 至 LOCAL-10）。Muse（电子谦哥，用户委派）于 2026-12-13（America/Toronto）完成 UX 代验，结论 **PASS**。其中 9 项通过单机实测，LOCAL-09 仅通过静态审查，Windows 双击实机核验仍待用户完成。 详见[代验记录](../docs/PROJECT-STATUS.md#local-单机版-ux-代验记录)。仅限本机单用户，未授权生产发布。

| Task | State | Evidence |
| --- | --- | --- |
| LOCAL-01 账户管理与期初余额 | Integrated | [PR #99](https://github.com/guangtian0330/personalFinance/pull/99) 合并 `0048c7bc19d863caf5f48a5c19930f25f84431a6`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49053130535) 通过 `28ad611d7d7f7b9b612bdbc3da15b1028abe4f27`，独立复审通过。 ADR-0031 · 按长期预授权执行增量账户 API。期初资产与欠款双分录，归档可恢复，CSV 并发归档返回 409 且整批回滚。Linux 格式、lint、类型、构建、全量测试、账本回归与 42 条浏览器用例通过。 |
| LOCAL-02 退款、冲正与信用卡还款 | Integrated | [PR #101](https://github.com/guangtian0330/personalFinance/pull/101) 合并 `31137bc7cbbd65e35a5c19c25bdee5604b928afd`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49054458981) 通过 `23b59d169dfb3bca7391a48285542d63e1ae7b7b`，独立复审通过。 ADR-0032 · 按长期预授权执行，新增退款、冲正与还款入口，复用核心与事务，写前备份。修正复审发现的历史超退风险，补跨期回填回归。Linux 格式、lint、类型、构建、全量测试（含 Vitest 129 条）、独立账本回归与 44 条浏览器用例通过。 |
| LOCAL-03 预留、释放与重新分配 | Integrated | [PR #103](https://github.com/guangtian0330/personalFinance/pull/103) 合并 `0df7f533441565a6c6e2b7c2a93065b57bdfec22`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49055786826) 通过 `074af6749507f27edf35aa5b3d457ad4e7eede98`，独立复审通过。 ADR-0033 · 按长期预授权执行，复用预留事件，确认前检查版本并备份，展示总额和缺口，受限资产与负债不计入可预留金额。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 46 条浏览器用例通过。 |
| LOCAL-04 年度预算与版本历史 | Integrated | [PR #105](https://github.com/guangtian0330/personalFinance/pull/105) 合并 `57ba7220f5629923b5238ab2b2af3a30a36bef5a`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49056970272) 通过 `6bd9f1c68af459db6a19fcf4a0212b4b847b9f54`，独立复审通过。 ADR-0034 · 依据 ADR-0003 延用既有合同。年度与月度独立，历史只读，验证建稿与激活前的备份。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 48 条浏览器用例通过。 |
| LOCAL-05 分类加载、零分配与对比度 | Integrated | [PR #107](https://github.com/guangtian0330/personalFinance/pull/107) 合并 `8cb626780cc706c3e1415436efffabf4bb1575c2`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49058132565) 通过 `4e57ac9c81f15bc9871889b1d68a2accedf11634`，独立复审通过。 ADR-0035 · 独立加载支出分类并提示未归类影响，零分配说明和小标签 AA 对比度已通过桌面与窄屏验证。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 52 条浏览器用例通过。 |
| LOCAL-06 单进程网页服务 | Integrated | [PR #109](https://github.com/guangtian0330/personalFinance/pull/109) 合并 `d58f5d2ead5f3238b0c36f827cdcc2f59e6daa84`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49059440036) 通过 `bc8115c2d9d9bd5007cb21ec2897a703946f308c`，独立复审通过。 ADR-0036 · pnpm build 后 pnpm start 实测同进程同端口网页及 API，SPA 路由、资源缺失、异源拒绝和指定本机端口回归通过。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 52 条浏览器用例通过。单机 owner 在第 8 项接入。 |
| LOCAL-07 用户目录与旧库迁移 | Integrated | [PR #111](https://github.com/guangtian0330/personalFinance/pull/111) 合并 `42f4483158bbfc8abea419b6c3bed1347859a660`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49131988262) 通过 `f83c03b4b3ca115f0899c7f71d120f67509c233e`，独立复审通过。 ADR-0037 · 用户目录、路径覆盖、WAL 一致迁移及写前备份。旧库残留旁文件时拒绝空库启动，既有目标不覆盖。Linux 格式、lint、类型、构建、全量测试、独立账本回归与 52 条浏览器用例通过。 |
| LOCAL-08 单机身份与空工作区 | Integrated | [PR #113](https://github.com/guangtian0330/personalFinance/pull/113) 合并 `de7e8fa14c5958cfc295b8a8e735f8acd98d20b5`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49134077438) 通过 `403fbb0330ee0e97658779e2b7de48902d6c0198`，独立复审通过。 ADR-0038 · 单机 owner 空库、基础分类、旧库隔离、撤权拒绝和显式演示库，未装配 Better Auth。Linux 格式、lint、类型、构建、全量测试（Vitest 138）、独立账本回归与 54 条浏览器用例通过。 |
| LOCAL-09 Windows启动器与使用指南 | Integrated | [PR #115](https://github.com/guangtian0330/personalFinance/pull/115) 合并 `5a7ebbffb1989a50ed65ec074c14608a7b9a1d4b`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49137244631) 通过 `dcd71bd245f03afcbc64040c05dd263b18aa7c20`，独立复审通过。 ADR-0039 · 脚本复用已就绪实例，检查端口冲突、重启和预连接停服，README 补安装、备份与回退。Linux 格式、lint、类型、构建、全量测试、独立账本回归和 54 条浏览器用例通过。Windows 批处理复用由 CI 验证。 |
| LOCAL-10 自动备份与受控恢复 | Integrated | [PR #117](https://github.com/guangtian0330/personalFinance/pull/117) 合并 `11d8bc90e76204c1d0cd2d49f7a88c555a5b2835`，[Ubuntu + Windows](https://github.com/guangtian0330/personalFinance/actions/runs/49140120552) 通过 `023755d100c4ba1ca058a69f65e020f1d017cd9e`，独立复审通过。 ADR-0040 · 单机启动快照、轮换归档、整库下载、校验确认、恢复前备份和失败回滚。Linux 格式、lint、类型、构建、全量测试（Vitest 141）、独立账本回归与 56 条浏览器用例通过，含故障注入及断线停服。归档和手动快照仍占磁盘。 |

## Current work

M02–M09 42/42 Integrated. M00–M09 53/53 Integrated. Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。

| Task | State | Approval / evidence |
| --- | --- | --- |
| `M00-BOOTSTRAP-000` | Verified | Authorized by the user's master-prompt request; skeleton and documentation checks passed; see project status |
| `M00-01` | Integrated | PR #1 merged to `main` on 2026-11-03; verified Windows install, frozen lockfile, compile and 7/7 focused tests |
| `M00-02` | Integrated; human UX PASS | PR #1 merged; Windows shared startup, 15/15 tests and real browser outage/retry passed. User confirmed UX acceptance on 2026-10-31. |
| `M00-03` | Integrated | PR #1 merged; implementation checks passed and user approved concrete API contract on 2026-10-31. |
| `M00-04` | Integrated | PR #1 merged; 48/48 tests, startup rejection and 18/18 live HTTP checks passed. Manual checkpoint WAIVED_BY_USER on 2026-11-01. |
| `M00-05` | Integrated | [PR #1](https://github.com/guangtian0330/personalFinance/pull/1), merge `844f81f51e2d2353811536bd95628542faedf301`; exact-SHA Ubuntu/Windows CI passed. |
| `M01-01` | Integrated | [PR #2](https://github.com/guangtian0330/personalFinance/pull/2), merge `9d143f6219f7beac5c8cb30bc7f6f6b3c98d57f7`; Ubuntu/Windows CI passed. |
| `M01-02` | Integrated | [PR #3](https://github.com/guangtian0330/personalFinance/pull/3), merge `135c90f50e3b91f823ebc1136bb14164128025b0`; Ubuntu/Windows CI passed. |
| `M01-03` | Integrated | [PR #4](https://github.com/guangtian0330/personalFinance/pull/4), merge `9418fd3b4de0eec4e90362bc86c7f5473a6dce54`; Ubuntu/Windows CI passed. |
| `M01-04` | Integrated | `codex/m01-04`, commit `a291f8a0dab79c2e1e6eb547df61094ff8b2d157`, [PR #5](https://github.com/guangtian0330/personalFinance/pull/5), merge `085b48dee46d1d37334b073e73b18c558914dce3`; exact-SHA Ubuntu/Windows CI passed. |
| `M01-05` | Integrated | `codex/m01-05`, implementation commit `82eb2e845dc6fc84978bd5b24d12ae4086e6b5fd`, [PR #6](https://github.com/guangtian0330/personalFinance/pull/6), merge `70bbc052ed8742d164d0b69831ce6324940fa3ab`; exact-head Ubuntu/Windows CI passed. |
| `M01-06` | Integrated | `codex/m01-06`, task commit `126fc48219f1e231fb7359e713c27e72e93e8242`, [PR #9](https://github.com/guangtian0330/personalFinance/pull/9), merge `0cb5b8eac0a3496ff9eae31a39efb406e086fa3d`; [exact-head Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46099733443) and independent review passed. |
| `M02-01` | Integrated | [PR #11](https://github.com/guangtian0330/personalFinance/pull/11), task commit `fff685cef71a7806b1ba77d0c2aa8f4785d30e4c`, merge `0bf0712e87ff85b2b88691a4a82f215f1d2fd86a`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46165387485) and independent review passed. |
| `M02-02` | Integrated | [PR #13](https://github.com/guangtian0330/personalFinance/pull/13), task commit `27387480eb0f442cb46dad668afbcb5ae26cbbc5`, merge `4ed94dfb9463d37e44988743b163e82f166c2bd9`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46171211986) and independent review passed. ADR-0003 records the user-confirmed product rule. |
| `M02-03` | Integrated | [PR #15](https://github.com/guangtian0330/personalFinance/pull/15), task commit `ee1cf9ed18884e4abca88d424b2600a417a169d1`, merge `db200704d724282960458bae966082ba2c18374d`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46192503630) and independent review passed. ADR-0004 records the user-confirmed refund rule. |
| `M02-04` | Integrated | [PR #17](https://github.com/guangtian0330/personalFinance/pull/17), PR head `5534524a916d8d00717ddecc46eeb0fe132977f7`, squash `9fed3f1673af8729e67aaf4dfe52fb1931ba77d1`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46211121722) and independent review passed. ADR-0005 records the standing preauthorization. |
| `M02-05` | Integrated | [PR #19](https://github.com/guangtian0330/personalFinance/pull/19), PR head `c46d8e75a3b63a58805ab104900a63287d53e4cd`, merge `69f973486dc45abb256b61e0916be9ec55d7d223`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46212240392) and independent review passed. Human budget UX PASS (8/8), Muse (电子谦哥), 2026-11-28 EST. See [acceptance record and follow-up backlog](../docs/PROJECT-STATUS.md#m02-05-human-budget-ux-acceptance). |
| `M03-01` | Integrated | [PR #21](https://github.com/guangtian0330/personalFinance/pull/21), PR head `7aeb787b74577c5c72347c965a9e22f1e0eed335`, merge `e20895574f361954ca9da0b5c74cfaab9423669a`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46213285967) and independent review passed. ADR-0006 records standing preauthorization. |
| `M03-02` | Integrated | [PR #23](https://github.com/guangtian0330/personalFinance/pull/23), PR head `9713ad1d5c81e917b34bb2851f288632b0701ecd`, merge `1c9cf63cc3497ea4e610e5b996e6ec5bb911975d`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46214597216) and independent re-review passed. ADR-0007 records standing preauthorization. |
| `M03-03` | Integrated | [PR #25](https://github.com/guangtian0330/personalFinance/pull/25), PR head `ee4595234d2e8fd08365bf8e18f3eb5d8dd283a8`, merge `fdfcb09d403be679df0e020e72f9ec92683f53a3`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46215837507) and independent re-review passed. ADR-0008 records standing preauthorization. |
| `M03-04` | Integrated | [PR #28](https://github.com/guangtian0330/personalFinance/pull/28), PR head `b0ba68719e06242cdc090f4b7269c1a12085d324`, merge `06b734146a781c0937f9549e82d4b11494a18189`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46226247700) and independent review passed. |
| `M03-05` | Integrated | [PR #30](https://github.com/guangtian0330/personalFinance/pull/30), PR head `f519218cfaea489d58fb4b19e112b728d646ec85`, merge `79fb8a255c5dc9423fba2d761049347c3716a561`; [exact-SHA Ubuntu/Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46227380418) and independent review passed. Human UX PASS (8/8), Muse (电子谦哥), 2026-11-29 00:35 EST. See [acceptance and contrast follow-up](../docs/PROJECT-STATUS.md#m03-05-human-onboarding-and-features-ux-acceptance). |
| `M04-01` | Integrated | [PR #33](https://github.com/guangtian0330/personalFinance/pull/33), merge `e25e90155f8f00fb44083bbc8c216d003474afa4`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46272539446) for `c3e187d5772d99166b4a242e81252a6dbdfeb809`. User-confirmed cancellation rules and additive goal contracts in ADR-0010. Linux gates and independent review passed. |
| `M04-02` | Integrated | [PR #35](https://github.com/guangtian0330/personalFinance/pull/35), merge `92b1039225d4ed88c4978a47a07b8f599b6ea333`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46273707684) for `a0c772b6db070c6c3d906694dcea47766676be69`. Exact goal gap, overdue and calendar-horizon vectors. Linux gates and independent review passed. |
| `M04-03` | Integrated | [PR #37](https://github.com/guangtian0330/personalFinance/pull/37), merge `1feac3e6882f51edd520cb82cd1acb787cd18658`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46275260286) for `c534154151e20ba7d8deac20a0d4124967ad6a10`. IT-002 reservation and reassignment evidence. ADR-0011 records standing preauthorization. |
| `M04-04` | Integrated | [PR #39](https://github.com/guangtian0330/personalFinance/pull/39), merge `4d57aeb8c7c3aad9172821da4ce428324ad7eb25`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46276659345) for `149d779117b3d549c75b8a6bdce8b8a729750747`. User-confirmed quota in ADR-0012. Linux gates, two-connection race and independent review passed. |
| `M04-05` | Integrated | [PR #41](https://github.com/guangtian0330/personalFinance/pull/41), merge `ffdb206d20a8d046bcbd572d568bcb0cd3860be1`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46278250223) for `84fcacfece03fdcbd8b5a37f2199308798f98168`. Goal management, consent and read-only preview. ADR-0013 records standing preauthorization. |
| `M04-06` | Integrated | [PR #43](https://github.com/guangtian0330/personalFinance/pull/43), merge `4cc9ba7ac1651616934030491647088fb635f6c2`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46291255446) for `03cecfc9ae4ab1502a58adab5452cf3001a3dd44`. User-confirmed rule in ADR-0014. Linux gates and independent review passed. Muse U PASS 8/8 on 2026-11-29, 13:10–13:30 EST (delegated sandbox acceptance, IT-002/003). Nonblocking follow-ups: reserve/release UI and HTTP, reserved total in preview, shortfall amount in rejection, and outstanding M03-05 contrast and M02-05 items. [Full record](../docs/PROJECT-STATUS.md#human-u-gate--pass-88). |
| `M05-01` | Integrated | [PR #46](https://github.com/guangtian0330/personalFinance/pull/46), merge `3e4ffeb32659566fcc496347c55d0b990c4179f2`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46296120916) for `c6f51237d557a9083b623bdc2a97e6ff0a4343cc`. Versioned registry and accepted-decision replay. Linux gates and independent re-review passed. |
| `M05-02` | Integrated | [PR #48](https://github.com/guangtian0330/personalFinance/pull/48), merge `057c1df301700dfa4269147ad0da06140f6d9e1e`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46298384878) on `8289eb8391b1f30335886119d931e63df403bec0`. User-confirmed priority/urgency rules in ADR-0015. Linux gates and independent re-review passed. |
| `M05-03` | Integrated | [PR #50](https://github.com/guangtian0330/personalFinance/pull/50), merge `e847de31e63021d4110d2250fadf45c8d81afa90`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46299498726) on `945058bfd91cc86f65753eee4c722d0e89c101cf`. IT-004 capacity baseline/shock and independent re-review passed. |
| `M05-04` | Integrated | [PR #52](https://github.com/guangtian0330/personalFinance/pull/52), merge `d261845c38ef855cef7fe896215cc0bdf63c3dda`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46301837273) on `64b707c63eb14497982a69ef3a8a7e56b6235105`. Scenario rules in ADR-0016. IT-004 and independent re-review passed. |
| `M05-05` | Integrated | [PR #54](https://github.com/guangtian0330/personalFinance/pull/54), merge `8ed6268a7345af7fb5011834ac97eeaca115cedd`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46303444043) on `036f286e0de58783c4546caa5b1ed0172716f27a`. ADR-0017 (Muse delegated) and independent re-review passed. |
| `M05-06` | Integrated | [PR #56](https://github.com/guangtian0330/personalFinance/pull/56), merge `4a4a2b68bb08f5e32ae551d0ca9e3650e3824118`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46319932702) for `19835f5c0d2437b30d20b7c737abd6894f015925`, independent review passed. Muse U PASS 5/5 on 2026-11-29 (18:00–18:25 EST), delegated sandbox acceptance with IT-004. Follow-ups include zero-allocation labels, history metadata visibility and existing reservation and contrast items. [Full record](../docs/PROJECT-STATUS.md#m05-06-human-u-acceptance--pass-55). |
| `M06-01` | Integrated | [PR #58](https://github.com/guangtian0330/personalFinance/pull/58), merge `fd549a8f49518e3c16be46c552607fd40e433678`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46321034361) for `b5dad8a7224798424b234b6bb23a9200395ac222`, and independent re-review passed. ADR-0018. |
| `M06-02` | Integrated | [PR #60](https://github.com/guangtian0330/personalFinance/pull/60), merge `683288923ff87238fdd27f36c3e63489c4b0c356`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46322291842) for `4ef7a63362b150972a100df206c88ad6a448856a`, and independent re-review passed. ADR-0019. |
| `M06-03` | Integrated | [PR #63](https://github.com/guangtian0330/personalFinance/pull/63), merge `99ce1670ad5a201abc77ada93dda6d24979af6a9`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46325144454) for `ef188abd05832cb88dfcf13e2f30bc099c5336de`, and independent re-review passed. ADR-0020. |
| `M06-04` | Integrated | [PR #65](https://github.com/guangtian0330/personalFinance/pull/65), merge `934bdd6be0ad45d72a2faef0f9895ef288556fc5`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46326648933) for `b14d8891e63f3af45f7e0a8fb8f7ff389ac5d25e`, and independent re-review passed. ADR-0021. |
| `M06-05` | Integrated | [PR #67](https://github.com/guangtian0330/personalFinance/pull/67), merge `2896df72dafc728d154580daaeadc615875146b0`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46328202437) for `c2538f6615d5af4a65abe92c0b327d6d88ee1e1f`; independent review passed. |
| `M07-01` | Integrated | [PR #69](https://github.com/guangtian0330/personalFinance/pull/69), merge `873d33d118437545985374b89f53df2f31203f79`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46329521861) for `1fcf8ec0da3838923b6cd2deb30b91891ad2de0e`, independent review passed. ADR-0022. |
| `M07-02` | Integrated | [PR #71](https://github.com/guangtian0330/personalFinance/pull/71), merge `f46c1a88fbfa84bb66d772953aa1a59fa004cad2`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46330946135) for `73c0deeaa75ec5c41fe9a1b4bb3bce6d082525e5`, independent review passed. ADR-0023. |
| `M07-03` | Integrated | [PR #73](https://github.com/guangtian0330/personalFinance/pull/73), merge `a4540fecfcfc1413461d02bbe0b32965d90204e5`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46332895118) for `2a76dba69547bedf4018a6a89bc9d358525efbd4`, independent re-review passed. ADR-0024. |
| `M07-04` | Integrated | [PR #75](https://github.com/guangtian0330/personalFinance/pull/75), merge `512633e6f755d5ed46074699819b6f77074de15e`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46334677343) for `a0d191042fc2cbc497ff3b350d0a69edc3c4bfb3`, independent re-review passed. ADR-0025. |
| `M07-05` | Integrated | [PR #77](https://github.com/guangtian0330/personalFinance/pull/77), merge `4b28bbfb105a9e465c9303784daa91fa7e849a4a`; [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/46790822439) for `cc94e0e1ef3e75dfb7a7ad34dfa0987bffc7d0cd`; independent review passed. Muse（电子谦哥）2026-12-01 U PASS 5/5, with the record in [project status](../docs/PROJECT-STATUS.md). |
| `M08-01` | Integrated | [PR #79](https://github.com/guangtian0330/personalFinance/pull/79), `ad487f3637be85ab9065fc65be330d84269638c8`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49009858657) and independent review passed. ADR-0026. Merge `ea35c38b8e3f3d6f1b5e15a5f513e0ff1c644bad`. |
| `M08-02` | Integrated | [PR #81](https://github.com/guangtian0330/personalFinance/pull/81) merged as `499b128c1a286678fc24c90a7d71acd7e29f9247`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49011766528) passed for `1080c4dc69549ee6f75e69d6ff9b77087ddc37fe`. Independent review passed. |
| `M08-03` | Integrated | [PR #83](https://github.com/guangtian0330/personalFinance/pull/83) merged as `0910a325f35e5d7e58b7ac3aa4790f8c2f992aa3`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49013080776) passed for `48c7126f3a3ddbe0b8c7f631246f9fe15db3eb6d`. Independent review passed. |
| `M08-04` | Integrated | [PR #85](https://github.com/guangtian0330/personalFinance/pull/85) merged as `6fb841b18e166ec9c8dc44fe2531cffb811285a6`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49014735046) passed for `0d7286cb6b58c9ae6dcbbceb328b40785febf1e2`. Independent review passed. |
| `M08-05` | Integrated | [PR #87](https://github.com/guangtian0330/personalFinance/pull/87) merged as `16060d815e7d3d8b92eac828fbdc78b6740ce8b6`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49016013966) passed for `074b1278b5c1461b899ca23f3c0fc0636cb652f7`. Independent review passed. Muse（电子谦哥，用户委派）U PASS 2026-12-12，合成本地 8/8，生产发布仍受阻。 |
| `M09-01` | Integrated | [PR #89](https://github.com/guangtian0330/personalFinance/pull/89) merged as `5e0e27be4c1565e3707ea5a68657a05d6aaa3989`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49017790293) passed for `e484205938703f4976cd061e56efe7ff388becf9`. Independent review passed. |
| `M09-02` | Integrated | [PR #91](https://github.com/guangtian0330/personalFinance/pull/91) merged as `fcdbea30f4b505a744dccbaf99142bf10e63763b`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49019225154) passed for `b0b8ee7b24b645d75d21fd670d0c23cf10915ee3`. Independent review passed. |
| `M09-03` | Integrated | [PR #93](https://github.com/guangtian0330/personalFinance/pull/93) merged as `e8111af7669df0e12e676e0a603503c161745376`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49020755273) passed for `9b24e2b532999106b195af51bd76430864c18d84`. Independent review passed. |
| `M09-04` | Integrated | [PR #95](https://github.com/guangtian0330/personalFinance/pull/95) merged as `2a45dfadc26ea88720904f8f5a52bcc3fb2375fc`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49021926897) passed for `bb455d3eddb413d695dabd66800014e157cb45e5`. Independent review passed. |
| `M09-05` | Integrated | [PR #97](https://github.com/guangtian0330/personalFinance/pull/97) merged as `d25325fd40c95f83888c290ce2e26750e4744b59`. [Ubuntu and Windows CI](https://github.com/guangtian0330/personalFinance/actions/runs/49023496595) passed for `5ce2e6c31863acbfa6f11c02100df83030d5b72c`. Independent evidence review passed. [Proposal](../docs/release/M09-05-proposal.md). Muse 按 2026-12-12 下午授权代决，接受 `v0.1.0-rc.1` 本地合成数据候选提案，用户回来复核。继续阻止生产发布。 |

The user designated [Delivery2's task index](../.ai/FinPath_Delivery2_v1/tasks/INDEX.md)
as the source of task order and dependencies. Execute only the explicitly
requested Step and resolve its source links relative to that delivery directory.
See
[project status](../docs/PROJECT-STATUS.md) for command results and blockers.

## Candidate roadmap only

The summary below preserves the initial planning counts. Delivery2 now supplies
the 53 individual Step files; its index governs the order and dependencies.
Delivery of a specification is not blanket approval of the remaining roadmap.

| Milestone | Candidate Steps | Planned area |
| --- | ---: | --- |
| M00 Foundation | 5 | Strict TypeScript, web/API, contracts, local mock auth, CI/tests |
| M01 Ledger | 6 | Money, accounts/tenants, postings, API authorization, UI, reconciliation |
| M02 Budget | 5 | Categories, periods/versions, variance engine, UI, regressions |
| M03 Onboarding | 5 | Feature manifest, optional onboarding, recommendations, navigation, UX |
| M04 Goals | 6 | Goal models/templates, horizons, virtual funding, active cap, UI, consistency |
| M05 Allocation | 6 | Algorithm registry, scoring, safe cash flow, suggestions, confirmation, tests |
| M06 Forecasting | 5 | Recurring flows, scenarios, car/retirement transitions, integration |
| M07 Assets/Data | 5 | Net worth, FX valuation, import, export/backup/restore, reporting |
| M08 Authentication/Security | 5 | Production auth, sessions, tenant authorization, privacy, security E2E |
| M09 Integration/Release | 5 | Deployment preparation, full E2E, performance, recovery, readiness |
| Total | 53 | Candidate Steps; excludes the separate bootstrap task |

Proposed dependencies: foundation -> ledger -> budget; onboarding may partially
overlap only after contracts stabilize. Goals depend on ledger and budget;
allocation depends on goals and safe-cash-flow inputs; forecasting depends on
allocation. Security must pass before live-user release; integration/release is
last. Formal Step files must provide exact prerequisites.

## Formal Step workflow

1. Deliver and review the PRD, architecture, algorithms and contracts first.
2. Create one independently verifiable vertical slice per Step file, named using
   its approved ID, for example `<taskId>.md`. Do not invent missing business rules.
3. Include every required field below and record approval before execution.
4. Execute only the explicitly requested Step after prerequisites are verified.
   Read `AGENTS.md`, that Step and its referenced sources/relevant code only.
5. Run the Step's checks, inspect diffs, update project status with actual
   evidence, report limitations and stop. A further Step requires a new explicit
   user instruction. Contract and migration changes need review gates.

Required fields: `taskId`, `milestone`, `goal`, `requirements`, `prerequisites`,
`sourceDocs`, `allowedFiles`, `protectedFiles`, `inputs`, `outputs`, `contracts`,
`invariants`, `implementationScope`, `outOfScope`, `testCommands`,
`acceptanceCriteria`, `completionReport`, `parallelizable`, `conflictRisk`.

The human-approved PRD governs product requirements, approved architecture/ADRs
govern technical choices, contracts govern interfaces and the approved Step
limits edit scope. Task files cannot silently override higher-level approvals.

Use these distinct states:

| State | Meaning |
| --- | --- |
| Proposed | Candidate work; not authorized to execute |
| Approved | Specification reviewed and explicitly approved |
| In Progress | Authorized work currently being performed |
| Blocked | A required specification, prerequisite or check prevents progress |
| Completed | Implementation/artifacts finished; verification still pending |
| Verified | Acceptance criteria checked with recorded evidence |

Keep bootstrap and financial ledger/domain-invariant work sequential. Later
parallel code-writing tasks require approved independent scope, disjoint file
ownership, stable contracts/tests and separate branches/worktrees, followed by
one integration review and complete tests.

## Permanent Git workflow

For each explicitly authorized Step: start from latest integrated `main`, create
one task branch, implement and verify the scoped change, commit once, push it,
create or reuse a PR targeting `main`, verify exact-SHA required CI, apply the
risk gate, report, and stop. Never force-push or automatically start the next
Step. Maintain the complete 53-Step status table and M00-M09 integration counts
in [project status](../docs/PROJECT-STATUS.md), with Integrated reserved for work
actually merged to `main`.

Automatic PR merge is allowed only when the Step is explicitly low risk and
eligible for automatic integration, all required checks pass, the PR has no
conflicts or unrelated changes, and no protected financial, security, database
or architecture contract is changed. Human merge approval is required for
financial algorithms/ledger invariants, goal priority/allocation, schemas and
migrations, authentication/authorization, security-sensitive work, destructive
data changes, or major architecture changes. Approval for one named PR does not
authorize another merge. Do not bypass branch protection or required checks.
