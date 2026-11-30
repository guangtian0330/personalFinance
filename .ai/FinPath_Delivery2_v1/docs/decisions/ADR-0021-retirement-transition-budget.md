# ADR-0021 — Retirement stage and future-effective budget

「Muse 代决，用户 2026-11-29 授权」.

The [PRD](../requirements/PRD.md) describes accumulation, transition and
drawdown, selectable expenses and income, and a new effective budget template
after consent. [FORECAST](../algorithms/FORECAST.md) treats income assumptions
and withdrawal plans as projections. ADR-0018 establishes workspace calendar
dates, and ADR-0020 separates preview from budget consent.

The user selects a future monthly budget start and later drawdown date.
Accumulation runs before the transition day, transition from that day through
the day before drawdown, and drawdown starts on its selected day. The effective
timestamp is the first instant of the transition date in the workspace timezone.
The confirmed version applies to that future monthly period. It is not used
as the current period's budget. Browsing the future month before that instant
shows a scheduled notice and, where one exists, its prior effective version.
The monthly editor is read-only for that month while a version is scheduled.
Normal budget resolution switches at its effective timestamp.

Selected expense amounts replace their mapped category totals in the template.
Items mapped to the same category are summed and all unselected lines are
retained. Pension, continued work and other income remain explicit projections.
Confirmation creates one budget version and a linked immutable snapshot in one
batch, with a precondition on the reviewed budget basis. Repeating a confirmation
returns the saved ID. Historic budgets, posted income, other goals and standing
funding plans are preserved. No drawdown or transfer is executed.
