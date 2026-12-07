# Watches, phones and fitness apps

You don't need a device. Plans, food, check-ins and weather all work on their own, and you can log any run or workout by hand in **Train**. If you do track with a watch or an app, bringing those activities in lets the plan see what you actually did: distance, time, heart rate, climb and the GPS line.

There are two ways in.

## 1. Import files (any device, no account)

**Train → Recent workouts → Import**, or **Settings → Devices → Import files**.

- Accepts **.fit**, **.gpx**, **.tcx**, gzipped files (**.fit.gz**, **.gpx.gz**), and whole export **.zip** files, including zips inside zips (Strava's "Download your data", Garmin's data export).
- Pick a "since" date so a five-year export doesn't flood your log. Duplicates are skipped; an imported run that matches one you logged by hand (same day, same type, distance within 15%) is merged, keeping your notes and effort rating.
- Files are read on your device. Nothing is uploaded.
- On Android, once the app is installed, you can **share** a FIT/GPX/TCX file from another app straight to Open Fitness Coach.
- When logging a single workout, "Fill from a file" pre-fills the form from one file.

## 2. intervals.icu (automatic sync)

[intervals.icu](https://intervals.icu/) is a free training-analysis site that most watch brands can sync to directly. Connect your watch there once, then in **Settings → Devices** paste your personal API key (intervals.icu → Settings → Developer Settings). From then on, each time you open the app (at most every 6 hours) it pulls new activities plus wellness data: resting heart rate, HRV, sleep, steps and weight. Numbers you entered yourself always win over device numbers.

The key stays on your device and is only sent to intervals.icu. Activities that reached intervals.icu from Strava are skipped, because Strava's terms don't allow passing them on; connect your watch to intervals.icu directly instead of through Strava.

## By brand

| Device or app | Best route |
|---|---|
| **Garmin** | intervals.icu sync, or export .fit from Garmin Connect (activity → ⚙ → Export Original) or your full data export. |
| **COROS, Polar, Suunto, Wahoo** | intervals.icu sync, or export .fit from the brand's app or website. |
| **Apple Watch** | Apple Health has no web access. Apps such as HealthFit or RunGap export workouts as .fit files and can also send them to intervals.icu. |
| **Fitbit / Pixel Watch** | No direct link. Google turned off the Fitbit Web API in autumn 2026; its replacement, the Google Health API, needs a Google Cloud project and Google's privacy and security reviews, which a free open-source web app can't pass on every user's behalf. Export what you can as GPX/TCX. |
| **Strava** | Export: activity page → ⋯ → **Export GPX**, or Settings → My Account → **Download or delete your account → Request your archive** for everything, then import the .zip. Strava subscribers who use Claude Code can also connect Strava's official MCP connector and ask Claude about their activities there. |
| **Phone only** | Record with any GPS app (Strava's free tier, or the open-source OpenTracks on Android), then import the GPX. Treadmill and gym sessions: log them in Train. |

## Why there's no direct Strava, Garmin or Fitbit connection

- **Strava:** its [API Agreement](https://www.strava.com/legal/api) only allows showing a user's data back to that user, and Strava's [2024 update](https://press.strava.com/articles/updates-to-stravas-api-agreement) bans using API data in AI models. Each self-hosted copy would also need its own registered Strava app. Exporting files is allowed and works. Strava's own [MCP connector](https://support.strava.com/en-us/articles/15401531-what-is-the-strava-mcp-connector) is the sanctioned way to use your Strava data with Claude (subscribers, read-only): `claude mcp add --transport http strava-mcp https://mcp.strava.com/mcp`.
- **Garmin:** the Garmin Connect Developer Program needs an approved business application. Garmin [opened a free personal tier](https://the5krunner.com/2026/10/22/garmin-personal-api/) in October 2026 (pull-only, your own data); support may be added once its sign-in flow works from a browser app. Until then, use intervals.icu or files.
- **Fitbit:** see above ([Google's announcement](https://support.google.com/googlehealth/thread/437070658/introducing-the-next-phase-of-the-fitbit-web-api?hl=en)).
- **intervals.icu** allows [personal API keys](https://www.intervals.icu/api-terms/) for your own data and serves browsers directly, so it works with no server in between.

## For developers

- `js/lib/fit.js`: a small FIT decoder (file_id, session, lap, record, activity), including compressed timestamps, big-endian definitions and developer fields. Protocol: [developer.garmin.com/fit/protocol](https://developer.garmin.com/fit/protocol/).
- `js/lib/unzip.js`: zip and gzip reading with the browser's `DecompressionStream`.
- `js/flows/devices.js`: FIT/TCX/GPX → workout records, de-duplication and merge, intervals.icu activities and wellness.
- `tools/fixtures/make-fit.mjs`: writes a synthetic FIT file for tests.
- From the command line: `node tools/fitctl.mjs import <files…> [--since YYYY-MM-DD]`.

Device and brand names are trademarks of their owners. This project isn't affiliated with or endorsed by any of them.
