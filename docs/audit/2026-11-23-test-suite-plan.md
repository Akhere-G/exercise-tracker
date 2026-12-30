# Gains: Test Suite Reduction Plan (2026-11-23)

Goal: keep tests that prove behaviour a user or another part of the system relies on; remove tests that only re-check framework configuration (Pydantic `Field` bounds, Yup `min`/`max`, FastAPI `Query(ge=, le=)`), duplicate a test at another layer, or exercise trivial setters.

## Rules used to decide

**Keep** a test when it checks one of these:
- A business rule (progression, deload, streaks, PRs, milestones, unit conversion, superset linking).
- A user journey, or how the app behaves when something fails (failed save, retry, double submit, resume).
- Authorization (one user cannot reach another's data).
- A regression guard for a past bug (duration ×60, cookie lifetime, stored values outside input bounds).
- Data integrity (program exercises exist in the catalogue, every persona covers every action).

**Remove** a test when it is one of these:
- A bound check whose only logic is a declarative `Field`, Yup or `Query` constraint. Keep one representative 422 per endpoint family, at the router level.
- The same behaviour tested at both the schema or service layer and the router or integration layer. Keep the outer one.
- A long parameter list of equivalent cases. Keep the edge cases.
- A test of a library (Zustand `set`, SQLite pragma) rather than the app.
- An E2E test of something an integration test already covers with the same assertions.

## Totals

| Suite | Now | After | Change |
|---|---|---|---|
| Backend pytest | 210 (+ broken WIP file) | ~157 | −53 |
| Frontend unit + integration | 302 | ~238 | −64 |
| Playwright E2E | 21 | 16 | −5 |

The bigger win on the backend is speed, not count (see "Speed" below): about 90 s down to an estimated 10-15 s.

## Backend

| File | Action | Change |
|---|---|---|
| `schemas/test_user.py` (7) | Delete. Lowercasing and terms are covered by `routers/test_users.py`. Move one "username longer than 50 is a 422" case to the router file. | −6 |
| `schemas/test_workout.py` (11) | Keep `test_stored_values_outside_the_input_bounds_can_still_be_read` and `..._accepts_negative_weight_for_assisted_exercises`. Delete the 8-case bounds list and the negative-duration test. | −9 |
| `schemas/test_routine.py` (14) | Keep the stored-items-readable guard, one rejected and one accepted `start_time`, and the duplicate-exercise case. Delete the remaining bound cases. | −10 |
| `routers/test_exercises.py` (4) | Keep one paging case (`page=0`). | −3 |
| `routers/test_analytics.py` | Delete `rejects_too_many_weeks`, `reject_an_unknown_granularity`, `compare_periods_rejects_a_backwards_range`. Keep `require_login`, turned into an all-endpoints sweep. | −3 |
| `routers/test_routines.py` | Delete `batch_rejects_an_empty_list`. | −1 |
| `routers/test_logging_depth.py` | Delete `an_invalid_set_type_or_rpe_is_a_422`. | −1 |
| Malformed id lists (`test_logging_depth`, `test_progression`, `test_analytics`) | The same `int(i) for i in ids.split(",")` code is copied in three routers. Extract it into one dependency, test it once, and delete the other two tests. | −2 |
| `routers/test_programs.py` | Delete `lists_all_programs` (it echoes a constant). Merge the 5 parametrised catalogue checks into one loop. | −5 |
| `routers/test_progression.py` | Delete `lists_personas` (it echoes a constant). | −1 |
| `services/test_user.py` (2) | Delete. The same behaviour is covered by the router login-case tests. | −2 |
| `services/test_profile.py` | Keep only the concurrent first-access test. | −2 |
| `services/test_workout.py` | Delete `get_workouts_filters_by_inclusive_date_range` (the router test covers it). | −1 |
| `models/test_user.py` | Delete `sqlite_foreign_keys_hook` (covered by `test_reset_refuses_when_foreign_keys_are_off`). Mark the 2 s migration test `@pytest.mark.slow`. | −1 |
| `services/test_demo.py` | `invalid_fixtures_are_rejected`: 10 cases down to 4 (unknown exercise, future date, duplicate key, fractional weight). This validator only guards a developer-edited JSON file. | −6 |

Everything else stays: deload, progression, milestones, reminders, AI fallback, demo reset, goals, export, reuse, ordering and achievements.

## Frontend

| File | Action | Change |
|---|---|---|
| `workout/utils.test.ts` `getOrdinalSuffix` (12) | Keep 1, 2, 3, 11, 111. | −7 |
| `workout/store.test.ts` (4) | Delete the setter tests, which test Zustand. Keep "rehydrates a saved workout". `activeWorkout.test.tsx` covers resume. | −3 |
| `ai/schema.test.ts` (7) | Keep only "rejects unknown equipment and over-long notes". `routineBuilder.test.tsx` covers the equipment rule. | −6 |
| `body/schema.test.ts` (5) | Delete. `bodyWeight.test.tsx` covers "rejects an empty or impossible weight". | −5 |
| `onboarding/schema.test.ts` (8) | Keep "accepts a complete set" only. Bounds are Yup config, and `onboarding.test.tsx` covers the flow. | −7 |
| `auth/schema.test.ts` (3) | Delete. `auth.test.tsx` covers validation, matching passwords and terms. | −3 |
| `routines/schema.test.ts` (13) | Keep "flags both fields when neither reps nor duration", "empty rest means default", one invalid and one valid start time. | −9 |
| `workout/schema.test.ts` (4) | Keep "needs positive reps or a positive duration" and "requires at least one set". | −2 |
| `auth/session.test.ts` (7) | Keep same-id, different-ids, and one malformed token. | −4 |
| `analytics/utils.test.ts` `getPageEvent` (7) | Keep `/`, a dynamic id route, and the fallback. | −4 |
| `proxy.test.ts` (6 redirect cases) | Keep a top-level and a nested path. | −4 |
| `lib/axios.test.ts` stale token (4) | Collapse to one test over the list. | −3 |
| `timeInput.test.tsx` parsing (6) | Keep empty, 130 → 90 and 9959 → 5999 (the clamps). | −2 |
| `routines/utils.test.ts` | Round-trips: 3 → 1. `toggleSupersetLink` ignore cases (last, negative, undefined): 3 → 1. | −4 |
| `workout/actions.test.ts` | Delete "skips the request when there are no exercises". | −1 |

Keep all integration tests in `frontend/tests/integration`. They are the strongest part of the suite.

## E2E (Playwright)

Delete these, because an integration test makes the same assertions:
- `session-recovery.spec.ts`: "cancelling a workout discards it", "corrupt saved workout data does not break the app".
- `routines-programs.spec.ts`: "an incomplete routine is not saved", "the AI builder explains when the coach is unavailable".
- `auth.spec.ts`: "registering an email twice explains the problem".

Keep the journeys that need a real backend: register and onboard, workout journey, edit and delete, settings in pounds, CSV export, demo, expired session, progress.

## Missing tests (add these, about 12)

Most of these would have caught a finding in `2026-11-23-findings.md`:
1. `/auth/me` never returns `passwordHash` (A1).
2. Workout time round-trip: create → GET → PATCH unchanged → same instant. Frontend: a summary in a non-UTC zone shows local time (A2).
3. PATCH with explicit `null` on a required field is a 422, not a 500 (A3).
4. Profile with an unknown lift exercise is a 422 (A4).
5. Routine `targetWeight` round-trips. Make the untracked `test_routine_targets.py` importable first (A5).
6. Editing a PR workout down, or deleting it, lowers the PR (A6).
7. The deload recommendation survives a second GET until acknowledged (A7).
8. A reminder at 23:30 UTC fires, and running the job twice sends one reminder (A8).
9. Exercise search combined with a muscle filter (A9), ideally run on PostgreSQL in CI (a `services: postgres` job) because SQLite hides it.
10. Authorization sweep: user B gets 404 for user A's workout and routine on GET, PATCH and DELETE (no such test today).
11. A subscription endpoint that is not https, or not a known push host, is a 422 (A8).
12. Saving an AI preview that repeats an exercise succeeds (A11).

## Speed (backend)

The `engine` fixture builds a new in-memory database and seeds the whole exercise catalogue (`exercises.json`) and the achievements **for every test**. That costs about 0.4 s × 210, which is nearly all of the 92 s.

Proposed fix:
1. Make the seeded engine `scope="session"`.
2. Per test, open a connection, begin an outer transaction, and bind the session with `join_transaction_mode="create_savepoint"` (SQLAlchemy 2.0), so service-level `commit()` calls become savepoints. Roll back the outer transaction at teardown.
3. Point the `client` fixture's `get_db` override at that same connection.
4. In `conftest.py`, stop `Settings` reading `backend/.env` (`_env_file=None`), so tests never pick up a developer's Redis, AI keys or proxy settings.

Expected result: 10-15 s locally. Tests that need foreign keys off or a separate database (`test_reset_refuses_when_foreign_keys_are_off`, the migration test) keep their own engine.

## Housekeeping

- Add `.next-e2e/**` to `eslint.config.mjs` ignores.
- Add `ruff check` and `ruff format --check` to the CI backend job, after a one-off `ruff check --fix` and `ruff format` pass.
- Keep `test_routine_targets.py` out of `main` until `tests/helpers.py` defines `REPS_EXERCISE_ID`, `DURATION_EXERCISE_ID` and `DURATION_DISTANCE_EXERCISE_ID`. As it stands, it stops the whole backend suite from collecting.
