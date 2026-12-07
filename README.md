# Open Fitness Coach

A free training and nutrition coach that runs in your browser and installs on your phone like an app. It builds a running and strength plan around **your** goal race, schedule, equipment, injuries, medicines and diet; plans meals from what's in your kitchen; checks the weather before every run; and tells you honestly how the week went. An optional AI coach (Claude, with your own API key) can read your logs, answer questions and change the plan for you.

**Open the app:** https://ajay1808.github.io/open-fitness-coach/

> **Not medical advice.** General fitness and nutrition information only. Check with your doctor before you start or change training, diet or medicines. See [DISCLAIMER.md](DISCLAIMER.md).

## What it does

| | |
|---|---|
| **Plan** | Run plan for any distance from 5K to marathon, built back from your goal race: easy/hard balance, long-run build with cut-back weeks, taper, run-walk for returning runners. Two strength sessions a week with progressive overload. Field-sport prevention work. Warns you when the build is too short or too steep and suggests a later race. |
| **Your constraints** | Training days and times, session length, gym or home equipment, health guardrails (healing wound, sensitive knees, low back, shoulder, recent sprain, posture work, or your own), and medicines. Blocked movements never appear in the plan, and phases relax on the dates you set. |
| **Life happens** | Add a trip, illness, wedding or busy week: the plan moves hard sessions and long runs around it instead of piling them up after. |
| **Food** | Log meals in plain words, from the food library, by barcode (Open Food Facts) or from a label. Daily targets for calories, protein and fiber move with the day's training. Meal plans from templates that fit your diet (vegetarian, vegan, pescatarian, egg/dairy, allergies, cuisines) and your pantry. Shopping list in store pack sizes. |
| **Run day** | Weather briefing from Open-Meteo: what to wear, how much to slow down for heat and humidity, the best time window, air quality, wind direction for the first half, and which saved route suits the conditions. Plan new routes (out-and-back or loop) on OpenStreetMap. |
| **Progress** | Weight trend (smoothed, not daily noise), weekly running volume against the plan, training heatmap, current fitness (VDOT) and race-time predictions, honest weekly review. |
| **Races** | Regional race lists with entry type, registration and qualification notes, plus "find races near me" with the AI coach. |
| **Devices (optional)** | Import FIT / GPX / TCX files or a whole export .zip from Garmin, COROS, Polar, Suunto, Wahoo, Strava and others. Or connect a free intervals.icu account for automatic sync of activities, sleep, resting HR, HRV and weight. See [docs/DEVICES.md](docs/DEVICES.md). |
| **AI coach (optional)** | Claude with tools: reads your data, logs meals and workouts, edits sessions, adds life events and races. Shows what every call cost and stops at your monthly budget. |

Everything except the AI coach works without an account, a key or a device.

## Your data stays yours

- Data lives **on your device** (IndexedDB). There is no server and no account.
- **Optional sync** to a **private** GitHub repository you own, so phone and laptop share data and you get full history. The app refuses public repositories. Your access token stays on the device that entered it.
- The **AI coach** sends the data it needs for your question to Anthropic's API with **your** key. Nothing goes to Anthropic unless you use the coach. Anthropic's API terms apply.
- Other services the app calls, only for the feature you're using: Open-Meteo (weather, air quality, elevation; your location), OpenStreetMap Nominatim (place search), OSRM / BRouter (routing), OpenFreeMap (map tiles), Open Food Facts (barcode lookup), intervals.icu (only if you connect it), Google Fonts and unpkg.com (fonts, map and barcode libraries).
- Export a full JSON backup any time; erase everything from Settings → Data.

## Install on your phone

1. Open the app link in **Safari** (iPhone) or **Chrome** (Android).
2. iPhone: Share → **Add to Home Screen**. Android: ⋮ → **Install app**.
3. Go through the short setup: goal, schedule, equipment, health, diet. Change anything later in Settings.

It works offline once installed; weather, maps and AI need a connection.

### Sync between devices (optional)

1. On GitHub, create a new **private** repository, e.g. `fitness-coach-data`.
2. Create a [fine-grained personal access token](https://github.com/settings/personal-access-tokens/new) with access to **only that repository** and the permission **Contents: Read and write**.
3. In the app: Settings → Sync → paste the owner/repo and token. Do this on each device.

Data is stored as readable JSON, one record per line: `app-data/core.json` and `app-data/log/YYYY-MM.json`. See [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md).

### AI coach (optional)

1. Get an API key at [platform.claude.com](https://platform.claude.com/) and add a little credit.
2. In the app: Settings → AI coach → paste the key, pick a model and set a monthly budget.

Typical cost with Claude Opus 5.5: a few cents per question, more when it searches the web. A daily check-in habit usually lands around $5–15 a month; Sonnet or Haiku cost less. The app shows today's, this month's and all-time spend.

**No API key? Use Claude Code instead.** If you already pay for Claude, open your private data repo in Claude Code and let it act as your coach with the command-line tool below. No extra API cost.

## Command line (`tools/fitctl.mjs`)

Reads and edits the same data files the app syncs, with the same planning engine. Needs Node 20+.

```bash
node open-fitness-coach/tools/fitctl.mjs summary --days 14
node open-fitness-coach/tools/fitctl.mjs meal --slot lunch --text "dal, 2 rotis" --items '[{"name":"Dal","kcal":230,"protein":14,"carbs":30,"fat":6,"fiber":8}]'
node open-fitness-coach/tools/fitctl.mjs event '{"title":"Work trip","start":"2027-01-12","end":"2027-01-15","type":"travel"}'
node open-fitness-coach/tools/fitctl.mjs import ~/Downloads/export.zip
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

Issues and pull requests are welcome, especially race lists for more regions, foods and store packs, translations, and guardrail templates reviewed by clinicians. Please never include personal health data in issues, tests or examples. `node tools/selftest.mjs` must pass.

## Credits

Weather, air quality and elevation: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Maps: © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, tiles by [OpenFreeMap](https://openfreemap.org/), rendered with [MapLibre GL JS](https://maplibre.org/). Routing: [OSRM](https://project-osrm.org/) (FOSSGIS server) and [BRouter](https://brouter.de/). Place search: [Nominatim](https://nominatim.org/). Food data: [USDA FoodData Central](https://fdc.nal.usda.gov/) and [Open Food Facts](https://world.openfoodfacts.org/) (ODbL). Barcode scanning: [ZXing](https://github.com/zxing-js/browser). Device sync: [intervals.icu](https://intervals.icu/). AI: [Anthropic](https://www.anthropic.com/) Claude, via the bundled [TypeScript SDK](https://github.com/anthropics/anthropic-sdk-typescript) (MIT). Garmin and other brand names belong to their owners; this project is not affiliated with them.

## License

[MIT](LICENSE). Provided as is, without warranty. You use it at your own risk.
