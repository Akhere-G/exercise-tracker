# Gains roadmap features: PR guide

Five stacked PRs deliver the roadmap features. Each branch is cut from the previous one, and each PR targets the previous branch until its parent merges.

## Merge order

Merge strictly in this order. After each merge, retarget the next PR to `main` (GitHub does this automatically if you delete the merged branch) and wait for CI.

| Order | PR | Branch | Base while open | Commits | Migration |
|---|---|---|---|---|---|
| 1 | #9 Logging depth | `feat/logging-depth` | `main` | 10 | `415c63646d4b` |
| 2 | #10 Reuse, body weight, export, share | `feat/reuse-body-export` | `feat/logging-depth` | 9 | `4c672ba77dd6` |
| 3 | #11 Analytics | `feat/analytics` | `feat/reuse-body-export` | 10 | none |
| 4 | #13 Coaching and AI | `feat/coaching-ai` | `feat/analytics` | 15 | none |
| 5 | #14 Onboarding, goals, milestones, Wrapped | `feat/onboarding-wrapped` | `feat/coaching-ai` | 14 | none |

(#12 was the CI hotfix and is already merged.)

Why this order: every PR builds on the one before it. #10 uses set types from #9, #11 uses body weight from #10 and `UserProfile.sex` from #9, #13 uses effort data from #9 and the persona column from #9, and #14 uses everything (share card from #10, analytics helpers from #11, personas from #13, profile columns from #9).

Use "Rebase and merge" or "Create a merge commit" so the logical commits are kept. Do not squash: the commit history is deliberately split into reviewable steps.

After the last merge:

```bash
cd backend
alembic upgrade head          # applies 415c63646d4b and 4c672ba77dd6
python backfill_achievements.py   # awards milestones to existing users (see #14)
```

## Environment keys

Backend `.env` (none are required to boot; AI features degrade gracefully):

| Key | Needed by | Notes |
|---|---|---|
| `GEMINI_API_KEY` | #13 AI routine builder | optional. Without it the builder tries Groq. |
| `GEMINI_MODEL` | #13 | optional, default `gemini-3.5-flash` |
| `GROQ_API_KEY` | #13 | optional fallback provider |
| `GROQ_MODEL` | #13 | optional, default `openai/gpt-oss-20b` |

With neither key set, `POST /api/ai/build-routine` returns 503 and the page tells the user to try a prebuilt program. Everything else works without keys.

Frontend `.env`: no new keys. `NEXT_PUBLIC_BASE_URL` and `BASE_URL` are unchanged.

New dependencies: `google-genai` and `groq` (backend, #13) and `html-to-image` (frontend, #10). Run `pip install -r requirements.txt` and `npm install` after merging.

---

## PR #9: Logging depth

**Problem.** The logger recorded only reps and weight. There was no way to mark warm-ups, record effort, link exercises into supersets, set a rest time per exercise, see last session's numbers, or use pounds. There was also no user profile to store preferences.

**Fixes.**
- Set types (warm-up, normal, drop, failure). Warm-ups are excluded from volume, muscle breakdown, PRs, e1RM and peak load.
- RPE or RIR per set, shown according to a profile preference.
- Supersets in routines and live workouts. Rest starts after the last exercise in the round.
- Per-exercise rest time (routine item, then the user's exercise setting, then 180s).
- kg/lb toggle. Weights stay in kg in the database.
- Last-session values per set (tap to prefill).
- Hotfix carried in the stack: the workout set weight bound (`ge=-10_000, le=10_000`).

**Approach.** Add the data first (profile, set metadata), then thread it through the logger. Unit conversion lives in one place (`lib/units.ts`) and nothing else knows about pounds. Preferences are a profile, not scattered settings.

**New architecture.**
- `UserProfile` (1:1 with `User`, created lazily by `get_or_create_profile`) holds unit, effort metric and the fields later phases need (sex, goal, persona, theme, timezone, `onboarded_at`). All its columns were added now so later phases need no profile migration.
- `UserExerciseSetting` (user, exercise, `rest_secs`).
- `WorkoutSet` gains `set_type`, `rpe`, `rir`, `superset_group`. `RoutineItem` gains `superset_group` and `rest_secs`.

**Data flow.**
- Read: layout fetches the profile server-side, `ProfileProvider` exposes it (`useProfile`, `useWeightUnit`), components convert kg for display.
- Write: user edits a set in `SetList` (display unit) → `toKg` → server action → `POST /api/workouts` → stored in kg.
- Previous values: `WorkoutClientProvider` calls `GET /api/workouts/previous?exerciseIds=` once and stores the result on each exercise in the `useWorkout` store.

**File structure.** Backend: `models/profile.py`, `schemas/profile.py`, `services/profile.py`, `routers/profile.py`, one migration. Frontend: new `features/profile/`, `lib/units.ts`, a Preferences card in settings, and changes to the workout logger components.

**Assumptions.**
- Weights are always stored in kg; lb is display only.
- A superset group number is only meaningful inside one workout or routine.
- Warm-ups should never count as training volume or a record.

**Verify.**
- Run `alembic upgrade head` and then `alembic downgrade -1` on a copy of your database.
- Log a workout with a warm-up and confirm it is absent from stats and PRs.
- Switch to lb, log a weight, switch back and confirm the value round-trips.
- Link two exercises and confirm the rest timer only starts after the second.

**Tradeoffs.**
- One wide profile table instead of several small ones. Simple and migration-free later, but some columns are unused until later PRs.
- Previous values are fetched once per workout rather than per exercise, so a long workout does one request but a stale value is possible if data changes mid-session.

---

## PR #10: Reuse, body weight, export, share

**Problem.** Finished workouts could not become routines, a past workout could not be repeated, body weight could not be tracked, data could not be exported, and there was no way to share a result.

**Fixes.**
- After finishing, a dialog offers to save the workout as a routine, or to update or fork the routine it came from, with a diff preview.
- "Repeat" on the summary seeds a new workout from a past one.
- `/body` page with form, chart and list.
- CSV export of workouts and body weight.
- Share card rendered to a PNG with the Web Share API, falling back to a download.

**Approach.** Routine reuse is derived in the service from performed sets (non-warm-up count becomes target sets, median reps becomes target reps). The share card is a generic frame so other features can reuse it.

**New architecture.** `BodyWeight` model (unique per user and date, upsert by date). `services/export.py` streams CSV, with cells sanitised against spreadsheet formula injection. A Next route handler `app/api/export/[kind]/route.ts` streams the backend CSV using the auth cookie. `features/share/` holds `ShareCard` (frame), `WorkoutShareCard` and `shareElementAsImage`.

**Data flow.**
- Complete workout → confirm → `createWorkout` → `PostWorkoutReuseDialog` → `POST /routines/from-workout/{id}` or `PUT /routines/{id}/sync-from-workout/{id}` → summary page.
- Export: click button → route handler → backend `/api/export/*.csv` → browser download.
- Share: DOM node → `html-to-image` → PNG blob → `navigator.share` or download.

**File structure.** Backend: `models/body.py`, `schemas/body.py`, `services/body.py`, `services/export.py`, routers `body.py` and `export.py`, additions to `services/routine.py`. Frontend: `features/body/`, `features/share/`, the export route handler, the reuse dialog in `features/workout`.

**Assumptions.**
- A routine is considered "different" if exercises or set counts differ from what was performed.
- One body weight per day is enough.
- The Web Share API with files is only available on some browsers, so a download fallback is required.

**Verify.**
- `alembic upgrade head` then downgrade on a copy.
- Finish a workout with and without a routine and walk each branch of the dialog.
- Download both CSVs and open them in a spreadsheet; try a name that starts with `=`.
- Share on a phone and on desktop (download path).

**Tradeoffs.**
- Rendering the PNG client-side avoids a server image pipeline but depends on `html-to-image` and font loading, so the image can differ slightly between browsers.
- CSV follows a Strong-style layout, not a perfect import format for every app.

---

## PR #11: Analytics

**Problem.** The Stats page showed totals only. There was no per-muscle view, no recovery, no strength benchmark, no consistency view and no way to compare exercises or periods.

**Fixes.** Five Stats tabs: Overview (with previous-period deltas and weekly/monthly toggle), Muscles (with recovery body map), Strength levels, Consistency, Compare. Also defines the missing `--chart-1` to `--chart-5` colour tokens.

**Approach.** All calculations are server-side, in small modules, and the frontend renders them. Standards and muscle grouping are data tables in `constants/`, not code.

**New architecture.** The `services/analytics/` package: `common` (helpers), `muscles`, `strength`, `consistency`, `compare`, re-exported from `__init__`. Constants: `muscle_groups.py`, `strength_standards.py`. New `GET /api/stats/*` endpoints.

**Data flow.** Stats tab (URL search params) → server component → `features/stats/queries.ts` → `/api/stats/...` → service reads sets with their muscles → returns pre-aggregated JSON → charts and body map.

**File structure.** Backend: `services/analytics/*`, `constants/*`, tests. Frontend: `features/stats/` components per tab, tabs component, range selector.

**Assumptions.**
- Secondary muscles count half a set.
- Strength levels use the best Epley e1RM from the last 180 days against the latest body weight and the profile sex.
- Recovery uses a per-muscle-group half-life (a model, not a measurement).
- 10 to 20 hard sets per muscle per week is the target band.

**Verify.**
- Seed 10 or so workouts and open each tab.
- Check strength levels with a body weight set and with none.
- Compare two exercises over a range.

**Tradeoffs.**
- Standards tables are rough population guidelines, which is easy to change but not individualised.
- Calculations run per request without caching. Fine at current data sizes; consider caching if history grows large.
- Pull-ups have no standard because they are bodyweight reps, so no e1RM.

---

## PR #13: Coaching and AI

**Problem.** The app logged data but gave no guidance: no next-load suggestion, no deload signal, no ready-made programs, and no help building a routine.

**Fixes.**
- Progression suggestions by double progression.
- Deload detection and banner.
- Five prebuilt programs.
- AI routine builder with a reviewable preview.
- Five coach personas that voice messages.

**Approach.** Anything that can be a rule is a rule: progression, deload and persona lines are deterministic and free. Only the builder calls a model, and its output is validated before use (unknown exercise ids dropped, sets, reps and rest clamped).

**New architecture.**
- `services/ai/` (providers Gemini then Groq, `generate_text`, `extract_json`), raising `AIUnavailable`, mapped to 503.
- `constants/personas.py`, `programs.py`, `equipment.py`.
- `services/progression.py`, `deload.py`, `program.py`, `ai_builder.py`.
- Atomic `POST /api/routines/batch` so a generated plan is saved all or nothing.

**Data flow.**
- Progression: active workout → `GET /api/progression?exerciseIds=` → chip → tap fills the remaining sets.
- Builder: form → `POST /api/ai/build-routine` → candidate exercises filtered by equipment → LLM JSON → validate → preview → Save → `POST /api/routines/batch`.
- Programs: `/programs` → `POST /api/programs/{slug}/apply` → routines created.

**File structure.** Backend: `services/ai/`, new services, three routers, three schema files, constants, `exceptions.py`. Frontend: `features/progression/`, `features/programs/`, `features/ai/`, `/programs`, `/routines/build`, persona picker in settings.

**Assumptions.**
- Program exercise names resolve to ids by name at request time (tests fail loudly if a name is missing).
- A stalled lift means no e1RM gain over 4 sessions or a 5% decline; a global deload needs 40% of lifts stalled or average RPE of 9 or more over 14 days.
- Increments: 2.5 kg upper body, 5 kg lower body, 1.25 kg dumbbells and isolation.

**Verify.**
- With keys set, build a routine; with keys unset, confirm the 503 message and the link to programs.
- Hit the builder 11 times in an hour and confirm the rate limit (10 per hour).
- Apply a program and check the routines and days.
- Check the deload banner dismisses for the week.
- Known sensitivity: the deload rule can fire when only one lift is tracked (1 of 1 stalled).

**Tradeoffs.**
- Deterministic persona lines are cheap and predictable but less varied than a model.
- Two providers add a dependency but keep the builder available if one fails.
- Names rather than ids for programs keep the data readable but make renaming an exercise a breaking change.

---

## PR #14: Onboarding, goals, milestones, Wrapped

**Problem.** New users had no setup, goals were not tracked, achievements covered only PRs and streaks, and there was no end-of-period recap.

**Fixes.**
- Five-step onboarding that sets goal, experience, weekly target, units, sex, body weight and coach.
- Goals progress on the routines page and a settings form.
- 14 milestone achievements.
- Wrapped: a themed tap-through recap with a shareable PNG.

**Approach.** Reuse over new tables: the profile columns already existed, the share card and `shareElementAsImage` come from #10, muscle grouping from #11, and persona lines from #13. Wrapped is computed on request, not stored.

**New architecture.**
- `services/goals.py` (progress for weekly target, body weight and lift).
- `constants/milestones.py` plus `services/milestones.py` (a table of small predicates over a `WorkoutContext`) kept out of `achievement.py`, which is already large.
- `services/wrapped.py` plus `constants/wrapped.py`.
- Frontend: `features/onboarding/`, `features/goals/`, `features/wrapped/` (`themes.ts` copy table, `slides.ts` builder, story and share components).
- New accent tokens `--wrapped-*` in `globals.css`.

**Data flow.**
- Onboarding: dashboard layout fetches the profile; if `onboardedAt` is null (and not demo) it redirects to `/onboarding` → `completeOnboarding` action → `PUT /body/weights` (if given) and `PATCH /profile` with the browser time zone and `onboardedAt`.
- Milestones: workout saved → `check_and_award_milestones` → context built (local start time in the profile time zone, totals up to that workout, nearby days) → predicates → `UserAchievement` rows → shown on summary and the achievements list.
- Wrapped: `/wrapped` → `GET /api/wrapped` → service loads the period's workouts once and aggregates → slides built client-side from the theme copy.

**File structure.** Backend: `services/{goals,milestones,wrapped}.py`, `schemas/{goals,wrapped}.py`, `constants/{milestones,wrapped}.py`, `routers/wrapped.py`, route added to `routers/profile.py`. Frontend: `app/onboarding/page.tsx` (outside the dashboard group so it has no nav), `app/(dashboard)/wrapped/`, three feature folders, achievements UI updates.

**Assumptions.**
- Workout start = `completed_at - duration`, stored in UTC; local time uses the profile time zone, or UTC if unset.
- Milestones are awarded once and never improved; variety counts distinct exercises as of that workout.
- Existing users have `onboardedAt` null, so they are redirected once; Skip marks them done.
- The Wrapped blurb is a fixed persona line, not an LLM call.

**Verify.**
- Run the backfill so existing users get milestones: `python backfill_achievements.py`.
- Register a new user and walk onboarding; confirm the profile, a body weight, and the routines goals card.
- Log workouts at early and late hours with a non-UTC time zone and check early bird and night owl.
- Step through Wrapped in each theme and test Share on a phone.
- Existing user: confirm the one-time redirect and that Skip works.

**Tradeoffs.**
- Redirecting from the layout is simple but runs on every dashboard load (one cached profile fetch).
- Computing Wrapped on demand avoids a table and cache invalidation, but a year view reads a year of workouts each time.
- A persona template blurb is free and deterministic, but not personalised. An LLM blurb can replace `_blurb` later.
- No UI yet to set a target lift (the API and card support it).

---

## Known gaps across the stack

- Files over about 300 lines that already existed and were not split: `features/workout/utils.ts`, `services/achievement.py`, `services/demo.py`, `SetList.tsx`, `ExerciseDetails.tsx`, `ExercisePickerModal.tsx`, `services/workout.py`.
- Two pre-existing ruff findings on main: unused `Routine` import in `services/exercise.py` and the `UserAchievement` forward reference in `models/user.py`.
- The advisory dependency audit fails on all PRs (npm `follow-redirects` and `dnspython` 2.8.0). It also appears unrelated to these changes.
- There is no frontend test runner, so frontend behaviour was checked with `tsc`, `eslint`, the build and browser walkthroughs.
