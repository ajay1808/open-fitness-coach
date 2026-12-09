# Open Fitness Coach

A free training and nutrition coach that runs in your browser and installs on your phone like an app. It builds a plan around **your** main activity (running, a sport like badminton or football, cycling, the gym, or your own), goal, schedule, equipment, health conditions, medicines and diet; plans meals from what's in your kitchen; checks the weather before every run; and tells you honestly how the week went. An optional AI coach team (Claude, OpenAI or Gemini, with your own API key) drafts your week, reads your logs, answers questions and changes the plan for you.

**Open the app:** https://ajay1808.github.io/open-fitness-coach/

> **Not medical advice.** General fitness and nutrition information only. Check with your doctor before you start or change training, diet or medicines. See [DISCLAIMER.md](DISCLAIMER.md).

## What it does

| | |
|---|---|
| **Your week** | Tick the days you *could* train; the app (or your AI coach) picks which get a run, strength, sport or rest, within safe limits for your level: rest days every week, 3 runs a week for new runners, no strength the day before a long run or game, and never training every day. It says what it changed and why. |
| **Plan** | Run plan for any distance from 5K to marathon, built back from your goal race: easy/hard balance, long-run build with cut-back weeks, taper, run-walk for returning runners. Two strength sessions a week with progressive overload. Pick a different main activity (29 to choose from, or your own) and the fourth tab, the sessions and the warm-up and prevention work follow it: practice and match days for badminton, rides for cycling, and so on. Warns you when the build is too short or too steep and suggests a later race. |
| **Your constraints** | Training days and times, session length, gym or home equipment, medicines, and health conditions: search almost 90 (injuries, surgery recovery, heart and lung, diabetes, pregnancy and postpartum, gut, nerves, mental health…), or describe one that isn't listed and the AI coach maps it to the same safe structure. Blocked movements never appear in the plan, and phases relax on the dates you set. |
| **Daily check-in** | Sleep, energy, soreness and illness for everyone, plus items your conditions add (knee pain, a wound check, blood pressure, glucose, breathing…) or your own. When an answer calls for it, today's plan changes (skip the exercises that load it, keep it easy, no running or jumping, rest, or stop and get checked) and says why; undo puts it back. |
| **Recovery and sleep** | A 0–100 recovery score from sleep, HRV and resting heart rate against your own baseline, training load and how you feel. Sleep comes from your watch or ring (through intervals.icu), from a CSV export (Oura, WHOOP, Fitbit, Garmin, Samsung Health, AutoSleep, a spreadsheet), or from bed and wake times you type in. Training load shows fitness, fatigue and form. |
| **Learns from you** | Notices the days you rarely train, session types that slip, when your long run really happens, short nights before hard days, and easy runs that feel hard, then offers a one-tap change to the plan. Optional adaptive calorie target learned from your food log and weigh-ins, updated weekly and never below a safe floor. |
| **Life happens** | Add a trip, illness, wedding or busy week: the plan moves hard sessions and long runs around it instead of piling them up after. Swap any session for one of 38 activities (swim, bike, elliptical, pool running, yoga, hiking, sports…): the app builds it at the same effort, filtered by your health limits and equipment. Logged a session on the wrong day? Edit it, mark it not done, or tap Undo. `node tools/scenarios.mjs` runs twelve such situations through the engine. |
| **Food** | Log meals in plain words, from the food library, by barcode (Open Food Facts) or from a label. Daily targets for calories, protein, carbs, fat and fiber move with the day's training (carbs up on long-run days, protein spread across meals). Meal plans from templates that fit your diet (vegetarian, vegan, pescatarian, egg/dairy, allergies, cuisines) and your pantry; tap a meal to see each ingredient, how much, and how to make it. “Cook from your pantry” lists the meals you can make now, or with one or two things to buy. Shopping list split across the stores you use (supermarkets, warehouse clubs, Indian and Asian grocers, delivery apps, or your own), in your region's pack sizes; “not in stock” moves an item to your next store. About 130 chains for the US (Walmart, Kroger, H-E-B, Safeway, Publix, Target, Aldi, Trader Joe's, Costco and 75 more), Canada, UK, Ireland, Europe, India, Australia, New Zealand, Singapore and the UAE. |
| **Run day** (or your sport's day) | Weather briefing from Open-Meteo: what to wear, how much to slow down for heat and humidity, the best time window, air quality, wind direction for the first half, and which saved route suits the conditions. Plan new routes (out-and-back or loop) on OpenStreetMap. |
| **Progress** | Weight trend (smoothed, not daily noise), weekly running volume against the plan, training heatmap, current fitness (VDOT) and race-time predictions, sleep and recovery charts, training load, what the app has learned, what you really burn, honest weekly review. |
| **Races** | Regional race lists with entry type, registration and qualification notes, plus "find races near me" with the AI coach. |
| **Race day** | A race plan for each race: your goal checked against what your training supports (the projection adds time while your long runs are short), even-effort splits per km or mile, a run-walk option, a printable pace band, and fueling: carbs per hour by race length, fluid, sodium, the pre-race breakfast for your diet, and caffeine left out with a reason when a condition calls for it. Race-week checklist, and the pace adjusted for the forecast in the last 6 days. |
| **Injury-risk alerts** | Single runs well past your longest of the last month (the strongest signal in a 5,200-runner study), weekly jumps, training load far above normal, pain that keeps coming back, too many days in a row, short sleep in a heavy week, and worn shoes. Each says why it matters and what to do; Today shows only the serious ones. |
| **Shoes** | Mileage per pair from the runs you log or import, a warning as they wear out, and a heads-up when they will pass their limit before race day. |
| **Report card and streaks** | Each Monday, a grade for last week's training, food, sleep and logging, what went best and one thing to focus on. Streaks for food logging, check-ins and training weeks, forgiving on purpose: one day off in any 7 doesn't break them. |
| **Reminders** | A calendar file with your planned sessions (what each one is), races (alerts the evening before and before breakfast), and the daily check-in, weekly weigh-in and wind-down for bed you pick. Your phone's calendar does the alerting, since a web app has no server to send notifications. A badge on the installed app's icon counts what's still open today. |
| **Report for your clinician** | A summary for your doctor, physio or dietitian: conditions and current limits, medicines, check-in and pain trends with charts, training, sleep and recovery, weight and food, and your notes. Print it, save it as a PDF, or download it as a file. |
| **Languages** | English and Spanish (beta: the main screens; food, exercise and condition names stay in English for now). The AI coach answers in the language you pick. Adding a language is one dictionary file. |
| **Devices (optional)** | Three quick questions (your watch or app, your phone, what you already have) give you a step-by-step guide with buttons that open the right pages. Automatic sync through a free intervals.icu account (Garmin, Apple Watch, COROS, Polar, Suunto, Wahoo, Samsung, Fitbit, Amazfit, Huawei, Oura, WHOOP), Garmin's own Personal API through a job in your sync repository, or FIT / GPX / TCX / .zip files from any device. See [docs/DEVICES.md](docs/DEVICES.md). |
| **Backups** | To iCloud Drive or Google Drive from the phone's share sheet, to a folder on your computer once a day (pick one inside iCloud Drive or Google Drive and it reaches the cloud by itself), or as a file. Optional passphrase encryption. |
| **AI coach (optional)** | A small team with your own key from Claude (Anthropic), OpenAI or Gemini (Google): a lead coach hands each job to a training planner, nutritionist, logger, recovery specialist or race scout, each with only the tools and data it needs. It drafts your first week during setup, logs meals and workouts, moves sessions around life events and finds races. Every draft is re-checked by the app against safe limits. Shows the expected monthly cost for each model before you pick one, what every call cost, and stops at your monthly budget. |

Everything except the AI coach works without a key or a device.

## Made for everyone

The plan, targets and meals come from your own answers: any goal (first 5K, marathon, weight loss, muscle, staying strong later in life, a field sport), any diet (omnivore, pescatarian, vegetarian, vegan, allergies, cuisines), your equipment, injuries and medicines. Nothing about any one person is a default. `node tools/personas.mjs` runs seven quite different made-up people through the whole engine, and the self-test checks each of them.

## Your data stays yours

- Data lives **on your devices** (IndexedDB), **encrypted with your password**. You pick a user ID and password on first open; there is no server and no email, so nobody (us included) can read or reset it. Several people can share a device, each with their own encrypted profile. No analytics, no ads, no tracking.
- **You're asked first.** Setup starts with a privacy step: weather, maps, barcode lookup and voice typing each say what they send and to whom, and stay off until you turn them on. The browser asks before location, camera or clipboard, only when you use them.
- **Optional sync** to a **private** GitHub repository you own, so phone and laptop share data and you get full history. The app refuses public repositories. Your access token stays on the device that entered it.
- The **AI coach** sends the data each team member needs to the AI company whose key you added (Anthropic, OpenAI or Google), and nowhere else. Nothing is sent unless you use the coach. OpenAI calls are made with `store: false`.
- **Backups** go where you choose, optionally encrypted. Keys and tokens are never in backups or synced data.
- Fonts are self-hosted; map and scanner code from a CDN is pinned and checked with Subresource Integrity; a Content-Security-Policy limits the page to the hosts listed in [PRIVACY.md](PRIVACY.md).
- Remove your profile from a device in **Settings → Backups**. Full details: [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md).

## Install on your phone

- **iPhone:** open the link in Safari, tap Share, then Add to Home Screen.
- **Android:** open the link in Chrome, tap ⋮, then Install app (or Add to Home screen).

The app shows these steps too (on the sign-in screen, on Today until you install it, and in Settings → About & install). Then create your profile (user ID and password) and go through the short setup: AI coach, privacy, you and your goal, your week, health and food, devices, and a first look at your week. Change anything later in Settings.

**Already use it on another device?** There, open Settings → Account → **Add a device**. It makes a link sealed with your password (it carries your sync connection and AI key, never your data). Open it on the new device and sign in with the same user ID and password; your log then arrives through sync. Without sync, save a backup file and restore it on the new device.

It works offline once installed; weather, maps and AI need a connection.

### Sync between devices (optional)

1. On GitHub, create a new **private** repository, e.g. `fitness-coach-data`.
2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new?name=Open+Fitness+Coach+sync&contents=write&expires_in=366) (the link fills in **Contents: Read and write**). Set **Repository access → Only select repositories → that repository** yourself: the default can't see private repositories. If the app says it can't see the repository, edit the token's repository access; the token itself stays the same.
3. In the app: Settings → Sync → paste the owner/repo and token. Do this on each device.

Data is stored as readable JSON, one record per line: `app-data/core.json` and `app-data/log/YYYY-MM.json`. See [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md).

### AI coach (optional)

1. No key yet? The app walks you through it, with buttons to the right pages: **Gemini** (Google AI Studio, free to start, no card; on the free tier Google may use your chats to improve its products), **Claude** (Claude Console, buy a little credit first) or **OpenAI** (platform.openai.com, $5 minimum credit). A Claude Pro or ChatGPT Plus subscription doesn't pay for API use. Under *Another service or a model on your computer* you can instead connect any OpenAI-compatible address: **OpenRouter** or **Groq**, or a free model running on your own computer with **Ollama** or **LM Studio** (your data then stays on your network; start Ollama with `OLLAMA_ORIGINS` set to the app's address, or turn on CORS in LM Studio). Those can't search the web for races or write the half-price weekly review, and small local models use the coach's tools less reliably.
2. Paste it in setup's first step, or later in Settings → AI coach. The app recognises which company it's from, checks it straight away (lists your models and sends one tiny test message, so a key without credit shows up now), and picks three models: a quick one for logging and routing, a balanced one for coaching, and the top one only for weekly reviews, injuries and big replans. Change them under *Models and prices*.
3. Set a monthly budget if you like.

How it keeps the bill small without cutting corners:

- Messages with one clear job (“had dal for lunch”, “move Thursday’s run”) go straight to the right specialist without an extra model call, thinking briefly; only mixed or vague ones go through a quick lead coach. Health questions, injuries and race changes get more thinking and the top model.
- A quick-model job that fails (a tool error with nothing done, or no answer) is retried once on the coaching model.
- Meals whose every part matches your foods (“2 rotis, dal and a cup of curd”), and meals you've logged before in the same words, are filled in without any AI call.
- The fixed instructions and your data are cached between steps and messages, so they're re-read at a tenth of the price; Settings shows how much that saved this month.
- The weekly review can go through the AI company's batch queue at half price (usually ready within the hour), by hand or every Monday.

With Claude, a typical answer costs about 2–3 cents, a logged meal a fraction of a cent, more when it searches the web; typical use lands around $1–3 a month. Each answer shows which models answered and what it cost, with an Undo for the changes it made. The app knows Claude's prices; for OpenAI and Gemini, enter your models' prices from their pricing pages to see dollars (without them it still counts tokens). The app shows today's, this month's and all-time spend.

**Changing models or prompts?** `node tools/ai-eval.mjs` runs about 40 scripted requests (logging, plan changes, food questions, pain and red flags, meal estimates, the weekly review, prompt caching) through the real app code with your key and grades what actually changed in the data. It prints the pass rate and the cost per model tier, so you can see whether a cheaper model holds up (`--models quick=…,main=…`). `--dry` lists the cases and an estimate without calling anything.

**No API key? Use Claude Code instead.** If you already pay for Claude, open your private data repo in Claude Code and let it act as your coach with the command-line tool below. No extra API cost.

## Command line (`tools/fitctl.mjs`)

Reads and edits the same data files the app syncs, with the same planning engine. Needs Node 20+.

```bash
node open-fitness-coach/tools/fitctl.mjs summary --days 14
node open-fitness-coach/tools/fitctl.mjs meal --slot lunch --text "bean burrito bowl" --items '[{"name":"Burrito bowl","kcal":620,"protein":28,"carbs":85,"fat":18,"fiber":19}]'
node open-fitness-coach/tools/fitctl.mjs event '{"title":"Work trip","start":"2027-01-12","end":"2027-01-15","type":"travel"}'
node open-fitness-coach/tools/fitctl.mjs import ~/Downloads/export.zip ~/Downloads/sleep.csv   # activities and sleep
GARMIN_TOKEN=… node open-fitness-coach/tools/fitctl.mjs garmin --days 7   # Garmin Personal API
node open-fitness-coach/tools/fitctl.mjs garmin-workflow                  # the GitHub Action that runs it every 6 hours
```

Run it with no arguments for the full list. Commit and push afterwards; the app picks the changes up on its next sync.

## Run it yourself

No build step: plain HTML, CSS and JavaScript modules.

```bash
git clone https://github.com/ajay1808/open-fitness-coach.git
cd open-fitness-coach
python3 tools/serve.py 5173
```

Then open http://localhost:5173. Run the tests with `node tools/selftest.mjs`. To host your own copy, see [docs/SELF-HOST.md](docs/SELF-HOST.md).

## How the advice is made

Training follows published coaching methods (Daniels' VDOT paces, polarized 80/20 intensity, run-walk returns, double progression for strength, FIFA 11+ style prevention). Nutrition targets use Mifflin–St Jeor and sports-nutrition protein ranges. Weather pace adjustment uses temperature plus dew point. Details and references: [docs/METHODS.md](docs/METHODS.md).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). Security reports: [SECURITY.md](SECURITY.md).

Issues and pull requests are welcome, especially store chains and pack sizes for more regions, foods, sports, health conditions and check-in items reviewed by clinicians, race lists, and sleep CSV formats that don't import yet. CONTRIBUTING.md has a table of which file holds each kind of data; the issue forms (**Bug**, **Idea**, **Add or fix data**) ask for what's needed. Please never include personal health data in issues, tests or examples. Every pull request runs the self-test (`node tools/selftest.mjs`) on GitHub Actions.

## Credits

Weather, air quality and elevation: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Maps: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, tiles by [OpenFreeMap](https://openfreemap.org/), rendered with [MapLibre GL JS](https://maplibre.org/). Routing: [OSRM](https://project-osrm.org/) (FOSSGIS server) and [BRouter](https://brouter.de/). Place search: [Nominatim](https://nominatim.org/). Food data: [USDA FoodData Central](https://fdc.nal.usda.gov/) and [Open Food Facts](https://world.openfoodfacts.org/) (ODbL). Barcode scanning: [ZXing](https://github.com/zxing-js/browser). Device sync: [intervals.icu](https://intervals.icu/). AI: [Anthropic](https://www.anthropic.com/) Claude via the bundled [TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (MIT), the [OpenAI](https://platform.openai.com/docs/api-reference/responses) Responses API, or the [Gemini](https://ai.google.dev/api) API, with your own key. Garmin and other brand names belong to their owners; this project is not affiliated with them.

## License

[MIT](LICENSE). Provided as is, without warranty. You use it at your own risk.
