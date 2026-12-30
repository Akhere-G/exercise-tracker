# Training plans: grouping routines under a dated, goal-driven plan

Status: proposal · 2026-12-24

## 1. What we're building

A **plan** is a dated block of training with a goal: for example "Strength block: 8 weeks, squat 140 kg". It groups the user's routines. While the plan runs, the app checks in at a set frequency. When the plan ends it:

1. works out from the data whether the goal was met, and shows the numbers;
2. if the goal wasn't fully met, asks what went wrong with a short form of option buttons;
3. sends the results and answers to the existing AI builder, which proposes the next plan for the user to preview, edit and accept.

The migration puts every user's existing routines into one "current plan", so nobody loses anything and the routines page keeps working the same on day one.

## 2. How things work today (relevant code)

| Area | Where | Notes |
|---|---|---|
| Routine | `backend/app/models/routine.py` | `user_id`, `name`, `day` (0–6), `start_time`, `last_reminded_at`, items. No grouping. |
| Workout | `backend/app/models/workout.py` | `routine_id` (SET NULL), `completed_at`. |
| Goals | `UserProfile.goal` (strength/hypertrophy/fat_loss/general/endurance), `workouts_per_week_target`, `target_body_weight_kg`, `target_lift_exercise_id` + `target_lift_kg`; read by `services/goals.py` → `GoalsCard` | One global set of goals with no dates and no baseline, so "did I meet it?" can't be answered. |
| Templates | `constants/programs.py` + `services/program.py::apply_program` | Turns a program into N routines named `"{program}: {day}"`. No length in weeks and no goal. |
| AI builder | `services/ai_builder.py`, `POST /ai/build-routine` → `RoutinePreview` → client saves through `POST /routines/bulk` | Already takes goal, equipment, minutes and days per week, and returns a rationale. |
| Recommendations | `services/deload.py` | The house pattern: named constants, a not-enough-data result, a cooldown (`last_deload_recommended_at`) and the reasons behind it. Plan check-ins should copy it. |
| Reminders | `workers/scheduler.py::find_routines_to_remind` | Must stop reminding for routines in finished plans. |
| UI | `app/(dashboard)/routines/page.tsx` | Header, deload banner, GoalsCard, routine grid, and links to "Build with AI" and "Browse programs". |

## 3. How other apps do it

| App | Unit | Length | Goal | Check-ins | End of block |
|---|---|---|---|---|---|
| **RP Hypertrophy** | Mesocycle | Fixed weeks (4–8, last week a deload) | Hypertrophy only | After each session: soreness, pump and workload, all as **option buttons** | Prompts you to start a new meso from this one, with the volume adjusted from your feedback |
| **Juggernaut AI** | Training block | Fixed weeks | Strength, tied to specific lifts | Session RPE; readiness questions | End-of-block review and test week, then the next block is generated |
| **MacroFactor** | Program, plus a nutrition goal | Open, or a goal date | Weight target with a rate | **Weekly check-in on a set day** that explains the adjustment with numbers | Re-plan when the goal is reached |
| **Hevy / Strong** | Folder of routines ("program") | None | None | None | None. Routines can live outside folders. |
| **Boostcamp** | Program with weeks | Fixed | Implied by the program | None | "Program complete"; pick another |
| **Fitbod** | No block | n/a | Goal on the profile | Adapts every session | n/a |

What we take from them:
- **Routines outside a plan are normal** (Hevy, Strong). Not allowing them would get in the way of people who just log.
- **Fixed length with an end date** (RP, Juggernaut, Boostcamp) is what makes an end-of-block review possible.
- **Option buttons, not free text**, for feedback (RP). It's fast and it gives the AI structured input.
- **The check-in explains itself with numbers** (MacroFactor), as our CLAUDE.md rules already require.
- **The next block is generated from the last one** (RP, Juggernaut), not from nothing.

## 4. Product decisions

**Q: Can users make a routine that isn't part of a plan?**
Yes. `routine.plan_id` is nullable. The routines page shows the active plan's routines first, then an **"Other routines"** section for loose ones. A new routine defaults to the active plan, and the form has a "No plan" option. Loose routines count toward nothing: they're never evaluated and never trigger check-ins.

**Q: How many plans at once?**
One **active** plan per user, enforced in the service and by a partial unique index where the database supports it. Several overlapping plans would make "did this plan work?" impossible to attribute, and none of the apps above allow it. Users can also have **upcoming** (not started) and **finished** plans. "Active" below means active, paused or review_due.

**Q: What does a plan store?**

| Field | Required | Why |
|---|---|---|
| `name` | yes | "Strength block", "Summer cut" |
| `focus` | yes | Reuses the `Goal` literal (strength / hypertrophy / fat_loss / general / endurance). Drives AI prompts and which goal types are suggested. |
| `start_date` | yes | Evaluation window |
| `end_date` | yes for new plans; null only for the migrated plan | The UI offers 4 / 6 / 8 / 12 weeks or a custom date (default 8 weeks). Without an end date there's no review. |
| `checkin_frequency` | yes, default `weekly` | `weekly` / `fortnightly` / `end_only` |
| `checkin_weekday` | default: the start date's weekday | Same day each week, as in MacroFactor |
| `status` | | `upcoming` / `active` / `paused` / `review_due` / `finished` (see §14.1) |
| `ended_early` | | Set to true when the user ends the plan before its end date |
| `paused_at`, `paused_days` | | Pausing pushes the end date back (§14.4) |
| `source` | | `manual` / `program` / `ai` / `migrated`, plus `program_slug` |
| `previous_plan_id` | | The plan this one followed, for the chain of plans and to give the AI context |
| `rationale` | | The AI's explanation, shown on the plan page |
| `notes` | | Free text from the user |
| `outcome` | set at the end | `met` / `partly_met` / `not_met` / `not_enough_data` |

**Goals** go in their own table, so a plan can have one to three of them, each with a **baseline captured when the plan starts**:

| `kind` | Target fields | Baseline / current from |
|---|---|---|
| `lift` | `exercise_id`, `target_value` (kg, estimated 1RM or top set) | Best estimated 1RM before the start date (`estimate_one_rep_max`) / best during the plan |
| `body_weight` | `target_value` (kg), direction from the sign | Latest body weight before the start / latest during the plan |
| `frequency` | `target_value` (sessions per week) | Average sessions per week during the plan (adherence) |

Volume and endurance goals can come later. The three above are the targets the profile already supports.

**Q: What happens to the profile goal fields?**
The migration copies them into the migrated plan's goals. Then `services/goals.py` reads the **active plan's goals** and falls back to the profile while no plan exists. Once nothing reads the profile fields any more, they're dropped in a follow-up migration. Keep `profile.goal` as the default focus for new plans.

## 5. Data model

```text
plans
  id PK, user_id FK users CASCADE (index),
  name, focus, status (index with user_id), source, program_slug NULL,
  start_date DATE, end_date DATE NULL,
  checkin_frequency, checkin_weekday,
  last_checkin_prompted_at NULL,       -- cooldown, like last_deload_recommended_at
  previous_plan_id FK plans SET NULL, rationale TEXT NULL, notes TEXT NULL,
  outcome NULL, completed_at NULL, AuditMixin

plan_goals
  id PK, plan_id FK plans CASCADE (index),
  kind, exercise_id FK exercises SET NULL NULL,
  target_value FLOAT, baseline_value FLOAT NULL, final_value FLOAT NULL,
  met BOOL NULL, AuditMixin

plan_checkins
  id PK, plan_id FK plans CASCADE (index),
  kind ('periodic' | 'final'), due_on DATE,
  completed_at NULL, dismissed_at NULL,
  feeling NULL ('on_track' | 'struggling' | 'too_easy'),
  reasons JSON (list of reason codes), comment TEXT NULL,
  snapshot JSON  -- the numbers shown to the user at the time, so history doesn't change
  AuditMixin

plan_goals (added)  original_target FLOAT NULL, target_changed_at NULL   -- the review says if the target moved

plan_proposals      -- every AI change waits here until the user approves it (§14.5)
  id PK, plan_id FK plans CASCADE NULL (NULL = proposal for a new plan),
  user_id FK users CASCADE, kind, status ('pending'|'accepted'|'rejected'|'expired'|'undone'),
  payload JSON (the changes, with each value before and after), rationale TEXT,
  based_on_updated_at  -- what the plan's routines looked like when it was proposed, to catch stale proposals
  expires_at, accepted_at NULL, AuditMixin

user_profiles (added)  plan_prompt_dismissed_at NULL, plan_prompts_enabled BOOL default true

routines.plan_id  FK plans SET NULL, NULL, index
workouts.plan_id  FK plans SET NULL, NULL, index   -- set when the workout is saved, from routine.plan
```

Why put `plan_id` on workouts as well as routines: a routine can move between plans, and workouts started empty have no routine. Stamping the workout when it's saved keeps a plan's history fixed. Empty workouts during an active plan are stamped with the active plan, so they count toward adherence.

## 6. Migration (one Alembic revision, reviewed by hand)

1. Create `plans`, `plan_goals` and `plan_checkins`, and add `routines.plan_id` and `workouts.plan_id`, using batch mode for SQLite.
2. Data step in portable SQL (it must run on SQLite in development and PostgreSQL in production), **for every user who has at least one routine**:
   - insert a plan with `name = 'My plan'`, `focus = COALESCE(profile.goal, 'general')`, `status = 'active'`, `source = 'migrated'`, `start_date = MIN(routine.created_at)`, `end_date = NULL`, `checkin_frequency = 'weekly'`;
   - `UPDATE routines SET plan_id = (that user's plan)`;
   - `UPDATE workouts SET plan_id = …` for workouts with `completed_at >= start_date`;
   - insert `plan_goals` from the profile targets that exist, with the baseline taken as the value at `start_date`, or NULL when there's none (the evaluator treats NULL as not enough data).
3. Users with no routines get no plan.
4. `downgrade()` drops the columns and tables. Profile data is never modified, so nothing is lost.
5. Test with the existing migration and fixture setup on SQLite, then run it against a copy of production data before release.

In the UI the migrated plan shows a one-off **"Finish setting up your plan"** card: set an end date, confirm the goals and rename it. Until then it gets weekly check-ins but no final review.

## 7. Backend

New feature files, following the conventions:

- `models/plan.py` (Plan, PlanGoal, PlanCheckin), registered in `models/__init__.py`
- `schemas/plan.py`: `PlanCreate` / `PlanUpdate` / `PlanOut`, `PlanGoalIn` / `PlanGoalOut`, `CheckinAnswer`, `PlanReview`. Validators: `end_date > start_date`, length between 2 and 26 weeks, at most 3 goals, `lift` requires `exercise_id`.
- `services/plan.py`: CRUD, `get_active_plan`, `start_plan` (captures baselines and ends any active plan), `end_plan(keep_routines_loose)`, `pause_plan`, `resume_plan`, `undo_end`, `run_again`, and moving or copying routines.
- `services/plan_review.py`: **one function and one dataclass per signal**, as in `deload.py`:
  - `assess_lift_goal` → `LiftGoalResult(baseline, final, target, progress_percent, met)`
  - `assess_body_weight_goal` → `BodyWeightGoalResult(...)`
  - `assess_adherence` → `AdherenceResult(planned_sessions, completed_sessions, percent)`, where planned = routines in the plan × weeks elapsed
  - `assess_checkin_due` → `CheckinDue | None` (respects frequency, `last_checkin_prompted_at` and the cooldown)
  - `summarise_plan` → overall `outcome`
  - Named constants: `MIN_SESSIONS_TO_JUDGE`, `MIN_WEEKS_TO_JUDGE`, `GOAL_MET_RATIO = 1.0`, `PARTLY_MET_RATIO`, `CHECKIN_COOLDOWN_DAYS`, `REVIEW_GRACE_DAYS`. Each signal returns "not enough data" rather than guessing.
- `services/ai_builder.py`: add `build_next_plan(db, user_id, plan_id, answers)`. It reuses `find_candidates`, `_to_preview` and the provider. A new `build_followup_prompt` adds the previous routines, the goal results with their numbers, adherence, and the reason codes translated into plain sentences (for example `too_hard` → "User reported the sessions were too hard to recover from"). It returns the existing `RoutinePreview` plus a suggested `PlanCreate` (name, weeks, goals). The existing `build_routine` endpoint gains optional `weeks` and goal fields, so "Build with AI" creates a plan too.
- `services/program.py::apply_program`: create a plan (`source='program'`, with weeks and focus from new `Program.weeks` and `Program.focus` fields), with a `mode` of `new_plan` (the default) or `add_to_active`.
- `services/workout.py`: stamp `plan_id` when a workout is saved.
- `workers/scheduler.py`:
  - reminders: only for routines with `plan_id IS NULL` or in an `active` plan;
  - a new daily job: active plans past `end_date` → `review_due`, plus one push notification ("Your Strength block ended. See how you did"), rate-limited through `last_checkin_prompted_at`;
  - periodic check-ins don't send a push in v1; they show as a banner when the app is opened, to avoid nagging.
- `routers/plans.py`: kept thin.

```text
GET    /plans                       list (filter by status)
POST   /plans                       create (upcoming or start now)
GET    /plans/active                active plan + goal progress + due check-in
GET    /plans/{id}                  detail
PATCH  /plans/{id}                  edit name / dates / goals / frequency
POST   /plans/{id}/start | /end | /pause | /resume | /undo-end | /run-again
GET    /plans/{id}/review           PlanReview (numbers + outcome)
POST   /plans/{id}/checkins         answer a periodic or final check-in
POST   /plans/{id}/checkins/{cid}/dismiss
POST   /ai/next-plan                {planId, answers} → preview + suggested plan
```

Routine create and update gain an optional `plan_id`, and `GET /routines` gains `?plan=active|none|{id}`.

## 8. The review and check-in forms

**Periodic check-in** (a banner on the routines page, styled like `DeloadBanner`):
> Week 3 of 8 · 7 of 9 sessions done · Squat e1RM 127.5 → 131 kg (target 140)
> How's it going? **[On track] [Struggling] [Too easy]**

"Struggling" or "Too easy" opens the reason chips below. Dismissing it starts the cooldown.

**Final review** (`/plans/[id]/review`):
1. The result for each goal: baseline → final → target, a progress bar, and Met / Partly met / Not met. Adherence %.
2. If the goal was met: a celebration (reuses the achievements styling) and **"Plan my next block"**.
3. If it wasn't: "What got in the way?", a multi-select of option buttons:
   - Missed sessions / life got busy
   - Sessions were too hard to recover from
   - Too easy, didn't feel challenged
   - Pain or injury
   - Sleep, stress or nutrition
   - Exercises didn't suit me or my equipment
   - Sessions took too long
   - The goal was too ambitious

   Plus an optional comment (500 characters max). Pre-select "Missed sessions" when adherence is under the threshold, and say why: "You did 11 of 24 planned sessions."
4. **"Propose a new plan"** → the AI preview (the existing builder UI, now showing plan name, length and goals) → **Accept** (creates and starts the new plan; the old one becomes `finished` and its routines stay with it) / **Edit** / **Start from a template instead**.

## 9. UI

Follow the existing patterns (PageHeader, cards, EmptyState, shadcn, design tokens). Run `ui-consistency:finding-patterns` before building.

- **Routines page** (`/routines`). The navigation stays the same; plans live under the Routines tab (add `/plans` to the tab's `also` prefixes).
  - **Active plan card** replaces GoalsCard at the top: name, "Week 3 of 8", a date-range progress bar, each goal's progress, the next check-in date, and a "View plan" link.
  - The due check-in banner and the "Finish setting up your plan" card go here.
  - The active plan's routines grid, then **Other routines** (loose ones).
  - Footer links: "New plan", "Past plans", "Build with AI", "Browse programs".
  - No active plan: EmptyState saying "Start a plan to track progress toward a goal", with the routines still listed below.
- **`/plans`**: active plan, upcoming plans, and past plans with outcome badges (shows the chain of plans).
- **`/plans/new`**: a short wizard:
  1. **Start from**: Template (program), AI, Copy current plan, or Blank.
  2. **Goal**: focus chips and up to 3 targets (exercise picker for a lift goal).
  3. **Schedule**: length chips (4/6/8/12 weeks or custom), start date, check-in frequency.
  4. **Routines**: generated or picked, previewed, then saved.

  The AI and template paths skip step 4 because they generate the routines.
- **`/plans/[id]`**: overview, goals with numbers, adherence by week, check-in history, routines, edit and end buttons.
- **`/plans/[id]/review`**: see §8.
- **RoutineForm**: a "Plan" select (defaults to the active plan, includes "No plan").
- **Programs page**: ApplyProgramDialog gets "Start as a new plan (8 weeks)" or "Add to current plan".
- **Mobile**: chips wrap, the wizard is one column, and the review page stacks goal cards.

Frontend structure: `src/features/plans/{actions.ts, schema.ts (Yup), types.ts, queries.ts, utils.ts}`, with components under `features/plans/components`. Mutations go through server actions with `handleApiError`.

## 10. How it fits the existing systems

| Existing | After |
|---|---|
| **Program templates** | Applying one creates a plan (with the program's weeks and focus) or adds routines to the active plan. Templates stay as constants. |
| **AI "Build with AI"** | The same builder, but saving creates a plan; its rationale is stored on the plan. |
| **AI next plan** | New: the same builder plus the previous plan, its results and the user's answers. Its output goes through the same preview and save flow. |
| **Goals card / profile goals** | Moves to plan goals; the profile keeps the default focus. |
| **Deload** | Unchanged, but it can mention the plan ("Week 6 of 8. Consider a deload week"). |
| **Routine reminders** | Skip routines in plans that aren't active. |
| **Export** | Add the plan name column to the workout export. |
| **Demo mode** | The fixture gets one active plan and one completed plan with a review, so the feature shows in the demo. |
| **Achievements** | Later: "First plan completed" and "Goal met". |

## 11. Phases

1. **Foundation.** Models, the migration, the plans service and router, `plan_id` on routines and workouts, reminder filtering, the routines page split (active plan / other routines), the plan picker on RoutineForm.
2. **Goals and review.** `plan_goals` with baselines, `plan_review.py`, the review page, the scheduler job for `review_due` with its push notification, and GoalsCard reading plan goals.
3. **Creation paths.** `/plans/new` wizard, programs creating plans, Build with AI creating plans.
4. **Check-ins and the AI next plan.** Periodic check-in banner, the reasons form, `/ai/next-plan`, accept flow.
5. **Cleanup.** Drop the profile goal fields, update the demo fixture, export, achievements.

Each phase ships on its own. Phase 1 alone already gives users the grouping.

## 12. Tests (required by CLAUDE.md)

- Migration: users with and without routines; profile goals copied; workouts after the start stamped; downgrade.
- One active plan rule; starting a new plan completes the old one.
- Each review signal: met, partly met, not met, **not enough data** (too few sessions, no baseline, no body weights).
- Check-in due: weekly, fortnightly and end-only; **cooldown** after a dismiss; never before the start date.
- Scheduler: plan past its end → `review_due` once, one push; reminders skip routines in finished plans.
- AI follow-up prompt includes the numbers and the reasons; malformed AI output falls back as `build_routine` does.
- Frontend: Yup schemas (date order, goal limits), plan utils (week X of Y), actions.

## 13. Open questions

1. Should a **deload week** be built into plans (RP-style last week) or stay a separate recommendation? Suggested: separate in v1.
2. Should a lift goal use **estimated 1RM** or the **heaviest top set**? Suggested: e1RM, since it's already computed and it's fairer across rep ranges.
3. When a plan ends with no review done, should it be auto-completed after `REVIEW_GRACE_DAYS` (suggested 14) so the routines page doesn't stay stuck?
4. ~~Should past plans' routines be startable?~~ Answered in §14.6: read-only, copy them out to use them.
5. Should the Programs page be renamed "Plan templates" so the app uses one word? Suggested: yes, once phase 3 lands.

## 14. Edge cases, lifecycle and keeping it simple

### 14.1 Lifecycle

```text
            start date reached / "Start now"
 upcoming ───────────────────────────────▶ active ◀──── resume ───┐
    │                                       │  │                  │
    │ delete                         pause  │  │ end date passed  │
    ▼                                       ▼  │ or "End plan"    │
  (gone)                                 paused ┘                 │
                                            │                     │
                                            └─────────────────────┘
 active ──▶ review_due ──▶ (review done, or 14 days pass) ──▶ finished
                                    "Undo end" for 7 days ◀── finished
 finished ──▶ "Run again" = a NEW upcoming plan (copy), never the same row
```

Each status has one label in the UI: **Upcoming · Active · Paused · Review ready · Finished**. One plan at most can be `active`, `paused` or `review_due`; any number can be `upcoming` or `finished`.

### 14.2 First launch: onboarding

Onboarding already asks for the goal, experience, days per week, body weight and coach (`features/onboarding`). That is almost everything a plan needs, so:

- **Add one last step, "Your first plan"**, using the same `ChoiceGrid`:
  1. **Recommended program.** We pick the program that matches goal + experience + days per week, show its name, and the user taps it. This is the default and needs no AI.
  2. **Build it with AI.** Asks two more things on the same screen (equipment and session length), then shows the existing preview to accept. This is hidden when AI isn't configured.
  3. **I'll just log workouts.** No plan; the user lands on Routines with the normal empty state.
- The plan gets sensible defaults: 8 weeks, starting today, weekly check-ins on today's weekday, and a sessions-per-week goal equal to the days the user chose. **Lift and body-weight targets are optional** and offered on the plan page afterwards ("Add a target"), so onboarding doesn't get longer. The body weight the user entered becomes that goal's starting value.
- If the user taps "Skip" on onboarding, no plan is created and nothing changes.
- If plan creation fails (for example a program exercise is missing from the catalogue), onboarding still finishes. The user lands on Routines with a toast saying "Couldn't create your plan, try again from here", using the existing `handleApiError` and toast pattern.

### 14.3 Users without a plan: when to suggest one

**Not on every app open.** Logging without a plan is a supported way to use the app, and a prompt on every open is exactly the nagging CLAUDE.md forbids. Instead:

| Moment | What shows | Limit |
|---|---|---|
| Routines page with no plan | A quiet "Start a plan" card (not a modal) under the header, with "Not now" | After "Not now", hidden for **30 days** (`plan_prompt_dismissed_at`, stored on the server so it holds across devices) |
| After 6 planless workouts in 3 weeks | A one-off card: "You've trained 2× a week for 3 weeks. Turn your routines into an 8-week plan?" One tap wraps the existing routines into a plan. | Once per cooldown, and only if there's enough data |
| Right after a plan's review | "Plan my next block" is the main button of the review itself | Part of the review, not a prompt |
| Settings | "Plan suggestions" toggle (`plan_prompts_enabled`) | Off = never suggest |

There is never a push notification for not having a plan. This follows the house rules: no suggestion without enough data, a cooldown on every suggestion, and the reason given with numbers.

### 14.4 Reminding users of their goals

Ordered from always visible to occasional:

1. **Active plan card** at the top of Routines: "Week 3 of 8", goal progress bars and the next check-in. It's always there and never a popup.
2. **Workout summary** (`workouts/summary/[workoutId]`), the moment the user cares most: one "Plan progress" line, for example "Squat e1RM 131 kg, 9 kg to go" or "2 of 3 sessions this week". This is the highest-value reminder for the least clutter.
3. **During a workout**: a small "Goal 140 kg" chip on the goal exercise's card. Phase 4, optional.
4. **Weekly check-in** on the check-in day: an in-app banner (§8). An **opt-in** weekly push summary on the same day, using the existing push code and limited to one a week.
5. **Milestones**, through `services/milestones.py` and achievements: halfway, one week left, and **goal reached early**. Reaching a goal early offers "Raise the target", "Keep going" or "End and review now".
6. **Gone quiet**: no workout for 7 days during an active plan gives one gentle banner, "Busy week? Pause your plan so it doesn't count against you", with **Pause** and **Dismiss**. It has a 7-day cooldown and never sends a push.

**Banner budget**: at most **one plan banner at a time**, in this order of priority: review ready > check-in due > goal reached early > gone quiet > finish setting up > start a plan. The deload banner stays separate, so there are never more than two banners.

### 14.5 Changing a plan mid-way

**Simple actions** (direct, no AI, each a server action with a toast):

| Action | Rules |
|---|---|
| Rename, edit notes | Any time |
| Change end date (extend or shorten) | New end must be after today and the total length must stay within 2–26 weeks. The review uses the new date. |
| Change check-in frequency or day | Applies from the next check-in |
| Add, edit or remove a goal | Editing a target keeps the starting value and records `original_target` and `target_changed_at`; the review then says "target changed in week 4 from 140 to 135 kg". Changing the goal's exercise or kind means a new goal with its starting value taken today. At most 3 goals. |
| Add, edit, delete routines | The existing routine actions; the plan picker is in RoutineForm |
| Move or copy a routine | §14.6 |
| **Pause / Resume** | For injury, illness or holiday. While paused there are no check-ins, no reminders and no "gone quiet" banner. Resuming pushes the end date back by the paused days. Workouts logged while paused still count toward lift goals but not toward adherence. Auto-resume after 28 days, with a banner. |
| **End plan** | See §14.6, deactivating |
| **Delete plan** | An upcoming plan is deleted outright. A plan that has workouts asks for confirmation: "Workouts stay in your history; routines become loose routines". Workouts keep their data and their `plan_id` becomes NULL. |

**AI actions.** Each one writes a `plan_proposals` row and shows it in the **same preview component**. Nothing changes until **Accept**:

| AI action | Where it's offered | What it proposes |
|---|---|---|
| **Adjust difficulty** | A check-in answered "Struggling" or "Too easy", and the plan menu | Changes to sets, reps and rest in the existing routines, shown as old → new per exercise |
| **Fit a new schedule** | The plan menu ("I can now train 3 days instead of 4") | Merges or splits routines to fit the new number of days, and updates the sessions-per-week goal |
| **Work around pain or equipment** | A check-in reason, or an exercise's menu | Replacement exercises that work the same muscles. A **non-AI** shortlist from muscle overlap comes first; AI is the fallback when that shortlist is poor. |
| **Rethink the goal** | Review, or check-in when progress is behind | Uses the **trend line we compute ourselves** ("at this rate you'd reach 133 kg by the end"), with the AI only wording a suggested new target. The numbers never come from the AI. |
| **Replace the plan** | The plan menu | Ends the current plan early and runs the next-plan flow |

How approval works:

- A proposal shows a rationale, every change with its before and after value, and **Accept / Edit first / Discard**. "Edit first" opens the changes in the normal routine editor before saving.
- **Accept** applies everything in one transaction, then shows a toast with **Undo**. Undo uses the before values stored in the proposal and is available for 24 hours.
- **Stale proposals**: if the routines changed after the proposal was made (the check against `based_on_updated_at` fails), Accept is refused with "This plan changed since the suggestion. Make a new one?"
- Proposals expire after 24 hours, and there is one pending proposal per plan; a new one replaces the old.
- Accepting twice (two tabs) is safe because of the status check.
- Rate limits: the existing `@limiter.limit("10/hour")` on AI routes. With no AI configured, the AI buttons are hidden and the simple actions still work.

### 14.6 Ending, reactivating, moving and copying

- **Deactivate and go planless ("End plan").** The user picks "End plan" and sees an optional one-tap reason (the same chips as the review), then a choice of what happens to its routines:
  - **Keep them as loose routines** (the default, and it changes nothing about how the user trains), or
  - **Keep them with the plan** (they leave the routines list and stay readable under the finished plan).

  The plan becomes `review_due`, with "Ended early" marked. If fewer than `MIN_WEEKS_TO_JUDGE` weeks ran, the review says "not enough data" and skips the verdict but still offers the reasons and the next plan. After that the user is planless, which is fully supported.
- **Reactivate an old plan.**
  - **Undo end**: restores the same plan, for 7 days after it ended and only if no other plan is active. It's for an accidental tap; dates and goals are unchanged.
  - **Run again**: for anything older. This creates a **new** upcoming plan with the same routines (copied), the same goal kinds with **fresh starting values**, the same length starting on a date the user picks, and `previous_plan_id` set. We don't reuse the old row, because its dates and results are history and should stay true.
- **Move a routine** (routine card menu → "Move to…"): the choices are the active plan, an upcoming plan, or "No plan". Finished plans aren't offered because they're read-only. Past workouts don't move, since they keep their own `plan_id`, so the old plan's results don't change.
- **Copy a routine** ("Copy to…"): the same choices. It duplicates the items and is named "{name} (copy)" if the name is already taken in that plan.
- **Routines of finished plans** are read-only and can't be started, which avoids mixing workouts into a closed plan. Each has a **Copy to…** button, and the new-plan wizard's "Copy a plan" step can copy several at once.

### 14.7 Data edge cases

| Case | Behaviour |
|---|---|
| Which workouts count | **Lift and body-weight goals** use every workout and weigh-in between the plan's dates, wherever they came from. **Adherence** counts only workouts stamped with the plan: from its routines, or empty workouts started while it's active. Workouts from loose routines are shown as "extra sessions". |
| Planned sessions | Planned = the sessions-per-week goal (default: the number of routines at the start) × the weeks that were active, not counting paused weeks. |
| A workout is in progress when the end date passes | It's stamped from its routine when saved. The scheduler marks the review as ready only after no workout is in progress, or the next day. |
| Workout edited or backdated | Re-stamped on save: from its routine's plan, or else from the plan whose dates contain `completed_at`. |
| Upcoming plan; the user starts one of its routines early | "This plan starts Monday. Start it now?" with **Start now** (moves the start date to today) or **Just this workout** (not stamped). |
| The lift goal's exercise is deleted | The FK becomes NULL and the goal shows "exercise removed, not enough data". |
| Body-weight goal with no weigh-ins | The review asks for a quick weight entry before giving its verdict, or marks the goal "not enough data". |
| Plan with zero workouts | Outcome `not_enough_data`. The review still asks what got in the way and offers a gentler next plan. |
| Plan with no routines left | Allowed. The card shows "Add routines" with links to New routine, Program or AI. |
| Timezones and units | Dates are worked out in `profile.timezone` (the scheduler already uses it), stored in kg and shown in the profile's unit. |
| Demo account | The fixture includes one active plan and one finished plan with a review. AI actions use the existing demo behaviour. |

### 14.8 Keeping the UI simple and consistent

- **One word: "plan".** Never "block", "meso" or "program" for the user's own plan; "Programs" are templates (open question 5).
- **No new navigation tab.** Everything lives under Routines: `/plans`, `/plans/new`, `/plans/[id]` and `/plans/[id]/review`.
- **Few new components, each reused:**
  - `PlanCard`: the routines page header, the `/plans` list and the review header.
  - `ProposalPreview`: Build with AI, the next plan, and every mid-plan AI change, in "new" or "diff" mode.
  - `ChoiceGrid` (from onboarding): the check-in feeling, the review reasons and the end-plan reason.
  - `PlanBanner`: one slot with the priority order from §14.4, styled like `DeloadBanner`.
- **Menus:**
  - Each routine card gets a "⋯" menu with Edit, Move to…, Copy to… and Delete.
  - The plan gets one with Edit, Pause/Resume, Adjust with AI, End plan, Run again and Delete.
  - Destructive actions use the existing confirm dialog.
- **Every number shown is explained** (start → now → target), and every suggestion has a "Not now".
- Before building any page, run `ui-consistency:finding-patterns`, and use only design tokens and shadcn parts.

### 14.9 Extra tests these cases need

- Onboarding with each of the three choices; plan creation failing while onboarding still completes.
- Start-a-plan card: shown, hidden for 30 days after "Not now", never shown with suggestions off. The planless-workouts card's threshold and cooldown.
- Pause and resume push the end date back; paused weeks are left out of adherence; auto-resume.
- Undo end within 7 days and refused after 7 days or when another plan is active. Run again creates a new row with fresh starting values.
- Moving a routine doesn't change the old plan's adherence; copying gets a unique name; routines of finished plans can't be started.
- Proposals: accept, undo, stale refusal, expiry, accepting twice, hidden when AI is off.
- Goal target edit is recorded; changing a goal's exercise takes a new starting value.
- Workout in progress at the end date; backdated workout re-stamped.

### 14.10 Effect on the phases (§11)

- **Phase 1**: add the statuses, routines of finished plans being read-only, Move/Copy, and End plan with the routines choice.
- **Phase 2**: add pause/resume, undo end and the banner slot.
- **Phase 3**: add the onboarding step, Run again and the start-a-plan suggestions.
- **Phase 4**: add `plan_proposals` and the AI mid-plan actions.

## 15. Additions (25 Dec) and what Phase 1 shipped

### 15.1 Extending a plan and its goals

- **Extend plan** is a plan-menu action: a dialog with "1 / 2 / 4 more weeks", each showing the new end date. It calls `PATCH /plans/{id}` with the new `endDate`. **Shipped in Phase 1.**
- The plan made by the migration has no end date, so it has no Extend action; Phase 2 adds "Set an end date" for it.
- **Extend a goal** (Phase 2, with `plan_goals`): from the goal's row, "Raise target" or "Give it more time". Raising a target keeps the baseline and records `original_target` / `target_changed_at` (§14.5). "More time" is the same as extending the plan, because goals are judged at the plan's end. When a goal is met before the end, the goal-met prompt offers **Raise target**, **Add a new goal** or **Finish the plan early**.

### 15.2 Routines done this week

- `GET /routines` returns `lastCompletedAt` for each routine (the latest workout logged from it). The routines page marks a routine **Done this week** when that time is on or after the user's own Monday 00:00, read in the browser.
- A done routine keeps its **Start** button, styled as secondary, so it can be done again the same week. **Shipped in Phase 1.**

### 15.3 Reasons on a suggested change

The AI change preview (mock: "AI change · approve step") gets a **"Why change it?"** row of option buttons, several allowed, plus an optional comment. The chosen reasons are sent with the request and stored on the `plan_proposals` row, so they shape the proposal and can be read later.

| Reason | What it steers the AI toward |
|---|---|
| Too hard | Fewer sets or reps, lighter targets, longer rest |
| Too easy | More volume or load |
| Not enough variety | Swap some exercises for ones that work the same muscles |
| Too long | Fewer exercises, supersets, shorter rest |
| Not enough time to train | Fewer days; merge routines |
| Pain or injury | Replace the exercises that load the sore area (the non-AI shortlist first, §14.5) |
| Missing equipment | Replace with exercises the user can do |
| Bored / losing motivation | New exercises and a fresh order, keeping the goal |
| Plateaued | Change rep ranges or progression for the stalled lifts, with the numbers behind it |
| Something else | Only the comment is used |

Rules: the reasons are fixed values, validated on the backend; the comment is capped at 500 characters and passed to the model as user data, not instructions. A proposal shows the reasons it used in its "Why" card. The "Adjust with AI" menu item opens the reasons step first; a check-in answer ("Struggling", "Too easy") preselects the matching reason.

### 15.4 Program templates by level, with filters and sorting

This is a change to the programs feature (`constants/programs.py`, `/programs`), separate from plans. It's worth doing before Phase 3, because creating a plan from a program uses it.

- Each goal (strength, muscle, fat loss, endurance, general) gets a **beginner, intermediate and expert** template: 15 in all. Each template records `goal`, `level`, `days_per_week`, `session_minutes` and the equipment it needs.
- The `/programs` page gets **filter chips** (goal, level, days per week, equipment) and a **sort** control (recommended, fewest days, shortest sessions, name). "Recommended" ranks the user's profile goal and experience first. Filters live in the URL query so a filtered view can be shared or bookmarked.
- The empty state for a filter with no matches offers "Clear filters" and "Build one with AI".

### 15.5 Where the code differs from this spec

- **Plan length**: 1 to 52 weeks (`MIN_PLAN_DAYS = 7`, `MAX_PLAN_DAYS = 364`), not 2 to 26. The wider range is cheap to narrow later.
- **Statuses in Phase 1**: only `upcoming`, `active` and `finished`. An upcoming plan becomes active when the current plan is read on or after its start date, unless another plan is still active. A plan past its end date stays active, and the card says the end date has passed (Extend or End); `review_due` arrives with the review in Phase 2.
- **Routines of finished plans** are hidden from the routines page rather than shown read-only. A plan detail page that lists them, with Copy to…, is Phase 2.
- **No plan picker in RoutineForm yet**: a new routine joins the active plan unless the API is sent `planId: null`, and "Move to…" in the routine menu moves it. The picker comes with the plan detail page.
