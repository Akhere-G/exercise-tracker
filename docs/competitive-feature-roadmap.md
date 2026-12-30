# Gains: Competitive Feature Roadmap

Features Gains could add to compete with Hevy, Strong, Caliber, Fitbod and similar gym-logging apps.

## 1. Where Gains is today

- Routines with exercises, target sets and a weekly schedule
- Live workout logging (sets, reps, weight, rest) that survives refresh
- Calendar history with editing of past workouts
- Exercise library with per-exercise history and estimated 1RM chart
- Achievements, streaks and personal records
- Web push reminders before scheduled routines
- Stats page (in progress), demo mode

## 2. Table stakes (gaps versus every competitor)

These are expected by users switching from Strong or Hevy. Fix these first.

| Feature | Notes |
| :--- | :--- |
| Previous-session values per set | Show last time's weight/reps next to each set and allow one-tap prefill |
| Set types | Warm-up, normal, drop set, failure; warm-ups excluded from volume and PRs |
| RPE / RIR | Optional effort field per set |
| Supersets and circuits | Group exercises in a routine and in a live workout |
| Notes | Per-exercise notes (persist across sessions) and per-workout notes |
| Per-exercise rest timer | Auto-start after completing a set, configurable default per exercise |
| Custom exercises | User-created exercises with name, muscles, equipment and metric type |
| Richer exercise library | Muscle diagrams, GIF/video demos, filters by muscle and equipment |
| Real-time PR detection | Weight, reps, volume and e1RM PRs flagged during the workout with a badge |
| Plate calculator | Per-barbell plate breakdown, configurable bar and plate inventory |
| Units | kg/lb toggle, stored canonically and converted on display |
| Body tracking | Body weight, body measurements, body-fat, progress photos |
| Workout reuse | Duplicate a past workout, start an empty workout, save a finished workout as a routine |
| Routine organisation | Folders, reorder, archive, share a routine by link |
| Data portability | CSV export, import from Strong/Hevy CSV |
| Installable PWA and offline logging | Queue sets locally and sync when back online (gyms often have poor signal) |

## 3. Social features (Hevy's main draw)

- Follow other users and an activity feed of their workouts
- Likes and comments on workouts
- Public profile with PRs, streaks and recent training
- Shareable workout summary card (image) for Instagram/WhatsApp
- Leaderboards (friends, per exercise, per gym)
- Group challenges (most workouts in a month, total volume)
- Privacy controls: private, followers-only, public

## 4. Coaching and programming (Caliber / Fitbod style)

- Prebuilt programs (PPL, 5/3/1, Upper/Lower, 5x5) that generate routines
- Progressive-overload suggestions: "try 62.5 kg x 8 today" based on history
- Deload detection when performance stalls or RPE trends high
- AI workout builder from goals, equipment and available time
- Recovery view: muscle-fatigue heatmap based on recent volume per muscle
- Coach mode: a coach assigns routines, sees client logs and leaves feedback
- Goals: target weight on a lift, body weight, workouts per week, with progress tracking

## 5. Analytics

- Weekly volume per muscle group and muscle heatmap
- Strength standards / levels (beginner to elite) per lift by body weight
- Volume, frequency and duration trends over time
- 1RM calculator and rep-max table per exercise
- Consistency report: workouts per week, longest streak, best month
- Exercise comparison and side-by-side period comparison
- Monthly and yearly recap ("Wrapped" style)

## 6. Integrations and platforms

- Apple Health and Google Health Connect sync (workouts, body weight, heart rate)
- Garmin, Fitbit, Whoop and Strava export
- Heart-rate and calories during a workout
- Native apps (React Native or Capacitor) after the PWA proves demand
- Apple Watch / Wear OS companion for logging sets from the wrist
- Home-screen widgets and lock-screen live activity for the rest timer

## 7. Monetisation and retention

- Free tier plus Pro (unlimited routines, advanced analytics, programs, export)
- Streak freezes and weekly goals
- Weekly recap email and push notifications
- Referral rewards
- Templates marketplace where creators sell or share programs

## 8. Suggested phasing

**Phase 1: quick wins on current models**
Previous values, set types, RPE, notes, kg/lb, custom exercises, duplicate workout, CSV export.

**Phase 2: depth**
Body metrics, supersets, real-time PRs, plate calculator, PWA and offline sync, import from Strong/Hevy.

**Phase 3: community**
Follows, feed, likes/comments, share cards, public profiles, challenges.

**Phase 4: differentiation**
Programs, overload suggestions, AI builder, recovery heatmap, health integrations, coach mode, native apps.

## 9. Effort and impact

| Feature | Effort | Impact | Where it touches |
| :--- | :--- | :--- | :--- |
| Previous values + prefill | S | High | `features/workout` queries and components |
| Set types, RPE | S | High | `WorkoutSet` gets `set_type`, `rpe` (Alembic migration), schemas, PR logic |
| Notes | S | Medium | `Workout.notes`, new `ExerciseNote` or `WorkoutSet` note field |
| kg/lb toggle | S | High | user setting, display helpers in `lib` |
| Custom exercises | M | High | `Exercise.user_id` nullable + unique per user, exercises router/service |
| CSV export / import | M | Medium | new `services/export`, import mapping for Strong/Hevy |
| Real-time PRs | M | High | extend achievements service, live workout store |
| Supersets | M | Medium | `RoutineItem.group_id`, `WorkoutSet.group_id`, UI grouping |
| Plate calculator | S | Medium | frontend-only utility plus user plate settings |
| Body metrics + photos | M | High | new `BodyMeasurement` model, file storage for photos, `features/body` |
| PWA + offline sync | L | High | service worker, local queue, conflict handling on set sync |
| Social feed | L | High | new `Follow`, `Like`, `Comment` models, privacy fields, `features/social` |
| Progressive-overload suggestions | M | High | new `services/progression`, uses set history |
| Programs / AI builder | L | High | program templates, LLM service, routine generation |
| Health integrations | L | Medium | native app or Health Connect bridge |
| Coach mode | L | Medium | roles, assignments, permissions |

S = days, M = 1-2 weeks, L = several weeks.

## 10. Where Gains can stand out

Hevy wins on social, Strong on a fast and clean logger, Caliber on coaching. Gains already has scheduled routines with reminders and achievements. A sensible positioning is "the fastest logger that also tells you what to lift next": nail Phase 1 and 2 so logging feels as quick as Strong, then lead with progressive-overload suggestions and recovery insight before investing heavily in social.
