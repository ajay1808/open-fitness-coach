# Data format

Everything the app knows about you is a list of **records**. The app keeps them in the browser (IndexedDB) and, if you turn on sync, writes them to your private GitHub repository as plain JSON. The command-line tool `tools/fitctl.mjs` reads and writes the same files.

## Files

```
app-data/
  core.json            records without a date: profile, prefs, routes, pantry, foods, plan meta…
  log/2027-01.json     records dated in January 2027: meals, workouts, plan sessions, check-ins, races…
  log/2027-02.json
```

Each file is one JSON object with one record per line, so git diffs stay small and people (or Claude Code) can read and edit them:

```json
{"schema": "open-fitness-coach/1", "shard": "log/2027-01", "records": [
  {"id":"meal-2027-01-05-lunch-1300","kind":"meal","date":"2027-01-05","time":"13:00","slot":"lunch","text":"dal, 2 rotis","items":[…],"updatedAt":"2027-01-05T18:02:11.000Z"},
  {"id":"workout-2027-01-05-run","kind":"workout","date":"2027-01-05","type":"run","run":{"distKm":5.2,"timeSec":1830},"rpe":4,"updatedAt":"…"}
]}
```

## Rules

- Every record has `id`, `kind` and `updatedAt` (ISO 8601). Dated records have `date` as `YYYY-MM-DD` (local date) and live in the shard for that month.
- **Merging is per record:** when two devices (or the app and the CLI) edit the same record, the newer `updatedAt` wins. Always set `updatedAt` when you edit by hand; `fitctl` does it for you.
- **Deleting** writes a tombstone `{"id": …, "kind": …, "deleted": true, "updatedAt": …}` so the deletion syncs. Don't just remove the line, or another device will bring the record back.
- Unknown fields are kept, so you can add your own.

## Record kinds

| kind | where | what | main fields |
|---|---|---|---|
| `profile` | core | who you are and what you want | `sex`, `birthYear`, `heightCm`, `bodyGoal` (lose, recomp, maintain, gain), `units`, `startDate`, `schedule` (days, times, minutes), `equipment`, `guardrails`, `medications`, `diet` (pattern, allergies, cuisines), `sports` |
| `prefs` | core | app settings that sync | `aiBudgetUsd`, weather limits |
| `race` | log | a race you're doing or considering | `name`, `date`, `distanceKm`, `priority` (A/B/C), `status`, `goalTimeSec`, `url`, `entry`, `notes` |
| `plan` | log | one planned session | `date`, `type` (run, strength, mobility, sport, rest, event), `subtype` (easy, long, tempo, intervals…), `title`, `subtitle`, `targets`, `exercises`, `status` (planned, done, skipped, moved), `workoutId`, `phase`, `week`, `source` (engine, coach, user) |
| `planmeta` | core | how the current plan was made | `generatedAt`, `from`, `reason`, `warnings`, `phases` (week, phase, long-run km) |
| `workout` | log | what you actually did | `type`, `title`, `durationMin`, `rpe`, `run` (`distKm`, `timeSec`), `sets`, `hr` (`avg`, `max`), `ascentM`, `kcal`, `routeId`, `track` (simplified GPS line), `device`, `source` (manual, file, intervals.icu, claude-code), `planId`, `notes` |
| `meal` | log | something you ate | `time`, `slot` (breakfast, lunch, dinner, snack), `text`, `items` (`name`, `servings`, `kcal`, `protein`, `carbs`, `fat`, `fiber`, `foodId`), `totals`, `source` |
| `metric` | log | a day's body and recovery numbers | `weightKg`, `sleepH`, `sleepScore`, `restingHr`, `hrv`, `steps`, `energy` (1–5), `soreness`, `waterL`, guardrail check-ins (e.g. `knee` pain 0–10), `note`, `deviceFields` (which fields came from a device) |
| `event` | log | life event the plan works around | `title`, `type` (travel, ski, hike, party, illness, injury, busy, other), `start`, `end`, `status` |
| `mealplan` | log | the meals planned for a day | `meals` (template + portions per slot), `totals`, `targets` |
| `food` | core | your own foods (from labels or barcodes) | `foodId`, `name`, `brand`, `serving`, nutrients per serving, `contains`, `barcode` |
| `pantry` | core | what's in your kitchen | `foodId`, `status` (have, low, out) |
| `storeitem` | core | store availability you reported | `itemId`, `availability` (out) |
| `route` | core | saved running route | `name`, `coords` ([lon, lat] pairs), `distanceKm`, `ascentM`, `tags` (flat, lit, shade, waterfront, treadmill…) |
| `review` | log | weekly review written by the AI coach | `text`, `costUsd` |
| `coachnote` | log | a note from the AI coach or Claude Code | `text`, `source` |
| `ai` | log | one AI call's usage and cost | `time`, `model`, `purpose`, `input`, `output`, `cacheRead`, `cacheWrite` (tokens), `searches`, `costUsd` |

Not synced, kept only on the device: the Anthropic API key, the GitHub token, the intervals.icu key, model choice and UI state.

## Command line

```bash
node open-fitness-coach/tools/fitctl.mjs summary [--days 14]          # profile, next 7 days, recent logs, weekly review
node open-fitness-coach/tools/fitctl.mjs get meal --from 2027-01-01   # one record per line
node open-fitness-coach/tools/fitctl.mjs put '{"id":"…","kind":"…",…}' # add or replace records (validated)
node open-fitness-coach/tools/fitctl.mjs rm <id>                        # tombstone
node open-fitness-coach/tools/fitctl.mjs meal --slot dinner --text "…" --items '[…]' [--date D] [--time HH:MM]
node open-fitness-coach/tools/fitctl.mjs workout '{"type":"run","run":{"distKm":5,"timeSec":1800}}'
node open-fitness-coach/tools/fitctl.mjs event '{"title":"Ski trip","type":"ski","start":"2027-01-20","end":"2027-01-23"}'
node open-fitness-coach/tools/fitctl.mjs replan [--from D] [--reason "…"]
node open-fitness-coach/tools/fitctl.mjs import <file.fit|export.zip …> [--since D]
node open-fitness-coach/tools/fitctl.mjs validate
```

`--data <dir>` points at a different data folder (default `./app-data`). Run from the root of your data repo, then commit and push.
