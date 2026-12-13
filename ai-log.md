# AI log
| date | task | AI use (none/hint/review) | redid without AI? |
|---|---|---|---|
| 2026-11-18 | M1 Data modeling + SQL | review + build | Partial |
| 2026-11-18 | DSA: Majority Element (Map counting) | review + hint | No |
| 2026-11-20 | M2 API design/auth/security + Task API v2 BUILD | review + build | Partial — blank-paper artifact pending |
| 2026-11-22 | OS Labs 11/12 (Ch.12 exercises) | review | Yes — own answers, AI checked |
| 2026-11-27 | CSM203 Бие даалт 2 (car parking, stack) | full generation (Antigravity) + review | No — reviewed + check questions, not rewritten |
| 2026-11-28 | Resend OTP fix (sendOtp swap, Render deploy, live auth test) | build | No |
| 2026-12-13 | Tasks resource (POST/GET/GET :id/PATCH/DELETE /tasks, migrate-v3, schema.sql, node:test setup) | build (Claude Code, from my spec) + review | No — 8 tests pass (6 acceptance + validation + date round-trip); date fix: pg DATE columns returned as YYYY-MM-DD strings (were shifted a day by UTC conversion; also affects expenses.spent_at); decisions I reviewed: strict PATCH (unknown fields / empty body → 400), tasks.user_id ON DELETE CASCADE |
