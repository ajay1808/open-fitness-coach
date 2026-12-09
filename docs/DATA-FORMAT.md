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
  {"id":"meal-2027-01-05-lunch-1300","kind":"meal","date":"2027-01-05","time":"13:00","slot":"lunch","text":"bean burrito bowl","items":[…],"updatedAt":"2027-01-05T18:02:11.000Z"},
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
| `profile` | core | who you are and what you want | `sex`, `birthYear`, `heightCm`, `bodyGoal` (lose, recomp, maintain, gain), `units`, `startDate`, `focus` (`run`, `strength`), `schedule` (see below), `sessionMin`, `equipment`, `guardrails`, `medications`, `diet` (pattern, allergies, cuisines), `sports`, `region` (`us`, `ca`, `uk`, `ie`, `eu`, `in`, `au`, `nz`, `sg`, `ae`, `other`), `stores` (store ids, main store first), `customStores` (`[{id, label, kind}]`), `storeFor` (`{foodId: storeId}`, where you chose to buy an item), `main` (main activity, see below), `checkIns`, `checkInsOff`, `checkInAdapt`, `glucoseUnit` (see below), `adaptiveKcal`, `insightsOff`, `insightsSnooze`, `riskSnooze` (`{ family: date }`, an injury-risk alert you hid for 7 days), `reminders` (see below) |
| `prefs` | core | app settings that sync | `aiBudgetUsd`, weather limits, `privacy` (which outside services you allowed: `weather`, `maps`, `food`, `voice`, and `decidedAt`) |
| `race` | log | a race you're doing or considering | `name`, `date`, `distanceKm`, `priority` (A/B/C), `status` (considering, registered, done, skipped, tba), `goalTimeSec`, `startTime` (`HH:MM`), `runWalk` (`[runMinutes, walkSeconds]`, the run-walk plan picked in the race plan), `city`, `url`, `entry`, `notes` |
| `plan` | log | one planned session | `date`, `type` (run, strength, mobility, sport, rest, event), `subtype` (easy, long, tempo, intervals…), `title`, `subtitle`, `targets`, `exercises`, `status` (planned, done, skipped, moved), `workoutId`, `phase`, `week`, `source` (engine, coach, user), `sport` (activity id, for sport sessions), `hard` (counts as a hard day), `raceId` (on race-day sessions), `adapted` (see below), `runKind` (easy, long, tempo, intervals, hills, fartlek, progression, race-pace, strides, shakeout), `steps` (structured workout: `[{z, min|sec|km|m, reps, rest: {min|sec, z}, label}]`, `z` an effort zone), `activity` (catalog id for `cross` sessions: swim, bike, elliptical…), `original` (the plan's version before you or the coach changed it, for "Put back"), `movedFrom` / `movedTo` (a moved session and its copy) |
| `planmeta` | core | how the current plan was made | `generatedAt`, `from`, `reason`, `warnings`, `notes` (what the week shaper changed and why), `week` (`runDays`, `longRunDay`, `strengthDays`, `mobilityDays` as used), `phases` (week, phase, long-run km) |
| `workout` | log | what you actually did | `type`, `title`, `activity` (catalog id: swim, bike, yoga…), `distKm` (non-run distance), `kcalEst` (`kcal` is an estimate from the activity, time and effort), `durationMin`, `rpe`, `run` (`distKm`, `timeSec`), `sets`, `hr` (`avg`, `max`), `ascentM`, `kcal`, `routeId`, `track` (simplified GPS line), `device`, `source` (manual, file, intervals.icu, claude-code), `planId`, `shoeId` (runs: the pair worn; missing means the default pair on that date), `notes` |
| `meal` | log | something you ate | `time`, `slot` (breakfast, lunch, dinner, snack), `text`, `items` (`name`, `servings`, `kcal`, `protein`, `carbs`, `fat`, `fiber`, `foodId`), `totals`, `source` |
| `metric` | log | a day's body and recovery numbers (the date is the day you woke up) | `weightKg`, `sleepH`, `bedtime` and `wakeTime` (`HH:MM`), `sleepQ` (sleep quality 1–5), `sleepScore`, `restingHr`, `hrv`, `deviceRecovery` (a device's own recovery or readiness score), `steps`, `energy` (1–5), `soreness`, `ill` and `illType` (`head` for above-the-neck symptoms, `body`), `waterL`, check-in answers keyed by item (e.g. `knee` pain 0–10, `wound`, `bp`, `glucose` in mg/dL), `adaptOff` (keep the original plan today), `note`, `deviceFields` (which fields came from a device; a field you change by hand leaves this list) |
| `event` | log | life event the plan works around | `title`, `type` (travel, ski, hike, party, illness, injury, busy, other), `start`, `end`, `status` |
| `mealplan` | log | the meals planned for a day | `meals` (template + portions per slot), `totals`, `targets` |
| `food` | core | your own foods (from labels or barcodes) | `foodId`, `name`, `brand`, `serving`, nutrients per serving, `contains`, `barcode` |
| `pantry` | core | what's in your kitchen | `foodId`, `status` (have, low, out) |
| `storeitem` | core | store availability you reported | `itemId`, `availability` (out) |
| `shoe` | core | a pair of running shoes | `name`, `since` (first day worn), `startKm` (distance already on them), `limitKm` (when to replace; default 650), `isDefault`, `retiredOn` (runs before this date still count toward the pair) |
| `route` | core | saved running route | `name`, `coords` ([lon, lat] pairs), `distanceKm`, `ascentM`, `tags` (flat, lit, shade, waterfront, treadmill…) |
| `review` | log | weekly review written by the AI coach | `text`, `costUsd`, `batch` (true: written through the batch API at half price) |
| `coachnote` | log | a note from the AI coach or Claude Code | `text`, `source` |
| `ai` | log | one AI call's usage and cost | `time`, `provider` (`anthropic`, `openai`, `gemini`, or `custom` for an OpenAI-compatible endpoint), `model`, `purpose` (e.g. `coach`, `food`, `team:planner`), `input`, `output`, `cacheRead`, `cacheWrite` (tokens), `searches`, `costUsd` (`null` when the model has no price set), `tier` (`quick`, `main` or `deep`: which model setting answered), `batch` (true: billed at half price through the batch API) |

Not synced, kept only on the device: AI keys (`aiKeys`, one per company), a custom endpoint's address (`aiCustom`), the GitHub token, the intervals.icu key, model choices and prices, half-price AI jobs still waiting (`aiJobs`: the key that queued them is needed to collect them), whether the Monday review is on (`autoReview`), meals you confirmed after an AI estimate (`parseCache`, the newest 150, so the same words skip the AI next time), backup history and UI state. A backup passphrase is never stored; the device that set it keeps a non-extractable key derived from it.

### `schedule`

- `mode: "auto"` with `availableDays` (0 = Sunday … 6 = Saturday): the days the person *could* train. The app (or the AI training planner) picks run, long-run, strength and stretching days from them, within limits for the person's running level and age, and keeps rest days.
- `mode: "custom"` with `runDays`, `longRunDay`, `strengthDays`, `mobilityDays`: days per session type. They are kept, but trimmed to the same limits (the plan's `notes` say what changed). Profiles without a `mode` are custom.
- `by`: who set the days, `"auto"`, `"user"` or `"ai"`. An AI-drafted week is stored as custom days with `by: "ai"` and gets no exemptions.
- `runHour`: usual run time, for weather briefings.

### `main` and `sports`

- `main`: `{ id }` with an activity id from `js/data/activities.js` (`run`, `badminton`, `cycle`, `fitness`…), or `{ id: "custom", name }` for your own. It names the fourth tab and decides what that screen shows. Missing: `run`.
- `sports`: `[{ name, activityId, days }]`, sports you play on set days. Older entries without `activityId` are matched by name.

### Health and the check-in

- `guardrails`: `[{ templateId, start, active }]`, ids from `js/data/guardrails.js` or `js/data/conditions.js`. Your own (typed in, or described by the AI coach) carry `custom: true` and the template fields themselves: `label`, `phases`, `always`, `care`, `food`, `redFlags`, `checkIns`.
- `checkIns`: extra check-in items. A string is a built-in item key (`js/data/checkins.js`); an object is your own: `{ key, label, type: "scale" | "yesno" | "number", badFrom, mode, unit }`, where `mode` is what a bad answer does (`note`, `local`, `easy`, `no-impact`, `rest`, `stop`).
- `checkInsOff`: item keys you switched off. `checkInAdapt`: `"auto"` (default; the plan changes when an answer calls for it) or `"off"` (only advise).
- `glucoseUnit`: `"mgdl"` or `"mmol"` for display; stored values are always mg/dL.
- `adapted` on a plan session: `{ on, mode, why, change, original }`. The check-in on date `on` changed it; `original` is the session as planned, put back when you undo or the answer changes.

### Learning

- `schedule.longRunPref`: the weekday your long run actually happens (learned or set). In auto mode it's used when that day is free.
- `insightsOff`: ids of findings you dismissed for good. `insightsSnooze`: `{ family: date }`, findings of that kind stay hidden for 28 days.
- `adaptiveKcal`: `true` to set the calorie target from your learned expenditure. Your own calorie range is kept in `targetsKcalBefore` while it's on, used until there's enough data, and restored when you turn it off.

### Reminders

`reminders` on the profile holds what goes into the calendar file (Settings → Reminders); each part has an `on` switch:

- `sessions`: `weekday` and `weekend` times (`HH:MM`), `before` (alert minutes: 0, 10, 15, 30, 60 or 120), `weeks` (2, 4 or 8 ahead), `mobility` (include the short posture and mobility sessions).
- `races`: registered races and A races, at `startTime` (07:00 if not set), with alerts the evening before and 3 hours before.
- `checkin`: `time`, daily. `weighIn`: `day` (0 = Sunday) and `time`, weekly. `bedtime`: `time` to start winding down, daily.

The file is iCalendar (RFC 5545) with floating local times, so 7:00 stays 7:00 wherever the phone is. Event UIDs are stable (`<plan id>@open-fitness-coach`, `checkin@open-fitness-coach`…), so importing a newer file updates events in calendars that support it. On the device only: `calendar` (`at`, `until`, when the last file was downloaded and the last session it holds), `badge` (the app icon badge is on), and the language (`ofc.lang` in localStorage).

### On the device (app only)

Each person on a device has a user ID and password and their own IndexedDB database, `ofc-user-<id>`. The password is never stored: PBKDF2-SHA-256 (600,000 rounds, random salt) turns it into a key that unwraps a random AES-256-GCM data key. Records are stored as one encrypted box per file (`core.json`, `log/YYYY-MM.json`), and device settings (keys, tokens) as encrypted meta values. "Stay signed in" keeps the unwrapped, non-exportable key in the browser (`ofc-device` database) until sign-out. The repository and backups use the plain format above; only the copy on the device is encrypted this way.

A device link (`#/link?d=…`, made in Settings → Account → Add a device) carries the sync connection, AI keys and intervals.icu key, sealed with the account password (same PBKDF2 + AES-GCM). It sits in the URL fragment, which browsers never send to a web server.

The profile also holds `tracking` (`trackers`, `phone`, `accounts`: your answers in Settings → Devices) and, in `targets`, an optional `probiotic` servings goal (0 or missing: not tracked). Older profiles have one `store` instead of `stores`; the app still reads it and keeps it set to your main store. A `storeitem` `itemId` is a store's own item id (`c-…` on the Costco US list) or `<storeId>:<foodId>`. A planned meal may carry `scale` (portion multiplier, e.g. 1.25).

## Backups

A backup file is `{ "schema": "open-fitness-coach/1", "exportedAt", "records": [...] }`, every record as above. An encrypted backup is `{ "schema": "open-fitness-coach/encrypted-1", "kdf": { "name": "PBKDF2", "hash": "SHA-256", "iterations", "salt" }, "cipher": { "name": "AES-GCM", "iv" }, "data" }` with base64 values; decrypting `data` gives the plain backup. Restoring merges by `updatedAt`, like sync.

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
