# Privacy

Open Fitness Coach is a web app with no server of its own. There is no online account, no email sign-up, no analytics, no ads, no crash reporting and no tracking. Your log stays in your browser, encrypted with your password, unless you choose to send it somewhere, and this page lists every place it can go.

This policy covers the app's code. Whoever hosts a copy (for example on GitHub Pages) can see ordinary web requests for the app's files, such as your IP address and browser, under their host's terms. The hosting provider never receives your log.

## What is stored, and where

| What | Where | Who can read it |
|---|---|---|
| Your log: profile, goals, health notes and medicines you enter, plans, workouts, routes, meals, check-ins, races, coach chats | This browser's storage (IndexedDB), encrypted (AES-256-GCM) with a key unlocked by your password (PBKDF2-SHA-256, 600,000 iterations) | You, on this device, after signing in |
| Your user ID and password | The user ID and an encrypted (wrapped) key are stored on the device. The password is never stored or sent anywhere | Nobody can reset a forgotten password, us included. Sync or a backup lets you start again |
| The same, if you turn on sync | A **private** GitHub repository you own | You, and GitHub as the storage provider |
| The same, in a backup | Wherever you save it: iCloud Drive, Google Drive, a folder, Downloads | You, and that storage provider. With a passphrase, the file is encrypted (AES-256-GCM; key from PBKDF2-SHA-256, 600,000 iterations) |
| AI keys (Claude, OpenAI, Gemini), GitHub token, intervals.icu key | This browser's storage, encrypted with the rest of your profile | You, on this device. Never synced and never in backups. A device link (below) carries them to your other device, sealed with your password |
| Backup passphrase | Not stored. A non-extractable key derived from it stays on the device that set it | Nobody can recover a forgotten passphrase |

## Outside services

These are **off until you turn them on**. Setup asks once, and anything still off is asked for in place, with what it sends. Change them any time in **Settings → Privacy**. Like any website, each service also sees your IP address.

| Service | Sends | For |
|---|---|---|
| Weather and air quality: [Open-Meteo](https://open-meteo.com/en/terms) | Your home location's coordinates | Run timing, clothing, heat, wind and air-quality advice |
| Maps, routes and place search: OpenFreeMap tiles, FOSSGIS OSRM and BRouter routing, [OpenStreetMap Nominatim](https://osmfoundation.org/wiki/Privacy_Policy), Open-Meteo elevation, unpkg.com (map code) | The map area you view, route points you plan, places you search for | The route planner and finding your home by name |
| Barcode lookup: [Open Food Facts](https://world.openfoodfacts.org/privacy), unpkg.com (scanner code on browsers without a built-in scanner) | The barcode number | Nutrition facts for packaged food |
| Voice typing: your browser's speech service (Google for Chrome, Apple for Safari) | What you say while the microphone is on | Dictating meals |

Code from unpkg.com is pinned to an exact version and checked with Subresource Integrity, so the browser refuses it if the bytes change.

## Connections you set up yourself

| Connection | What happens | How to stop |
|---|---|---|
| **AI coach** (your own key for Anthropic Claude, OpenAI or Google Gemini) | When you ask something, your message goes to the company whose key you added. The coach is a team: each specialist (training planner, nutritionist, logger, recovery, race scout) receives only the data its job needs, which can include your profile, health notes and medicines (so advice respects them), recent workouts and meals, and photos of meals or labels you choose to send. The race scout can search the web. That company's API terms apply: [Anthropic](https://www.anthropic.com/legal/commercial-terms), [OpenAI](https://openai.com/policies/business-terms/) (the app asks OpenAI not to store responses), [Google](https://ai.google.dev/gemini-api/terms) (on Google's free tier, Google may use your data to improve its products; a paid key avoids that). The app shows what each answer cost. | Settings → AI coach → Remove, and delete the key in that company's account |
| **Sync** (GitHub) | Your log is saved as JSON files in a private repository you own, with a token limited to that repository | Settings → Sync → Disconnect, and delete the token on GitHub |
| **intervals.icu** | The app reads your activities and sleep/recovery from your intervals.icu account, from your device, with your key | Settings → Devices → Disconnect, and delete the key in intervals.icu |
| **Garmin direct** | A GitHub Action in **your** repository fetches your Garmin data with Garmin's Personal API and commits it. The token is a GitHub secret; the app never sees it | Delete the workflow file and the secret; revoke the token in Garmin Connect |
| **Google Drive backups** (only if the host configured it) | Backups go to a folder the app creates. The `drive.file` permission lets the app see only files it created | Settings → Backups → Disconnect, and remove access at myaccount.google.com/permissions |
| **Backup folder** (computers) | The browser lets the app write to one folder you pick, once a day while the app is open. It keeps the newest 30 backups it made and removes its own older ones | Settings → Backups → Stop |

## Moving to another device

Settings → Account → **Add a device** makes a link that carries your sync connection, AI keys and intervals.icu key, sealed with your password (AES-256-GCM, key from PBKDF2-SHA-256). The sealed part sits after the `#` in the link, which browsers never send to the web server. Send it only to yourself. On the new device, opening the link and entering the same user ID and password sets it up; your log then arrives through your own sync repository. The link never contains your log.

## Browser permissions

The browser asks you before any of these, and the app never asks in the background.

- **Persistent storage**: only when you tap "Keep my data safe", so the browser doesn't clear your log when space runs low.
- **Location**: only when you tap "Use my current location". It sets your home area once; the app never tracks you.
- **Camera**: when you scan a barcode or photograph a meal or label. Images stay on the device unless you send a photo to the AI coach.
- **Clipboard**: when you tap Paste or Copy.

The app sends no notifications.

## Your control

- **Export**: Settings → Backups → back up or download at any time. The format is documented in [docs/DATA-FORMAT.md](docs/DATA-FORMAT.md).
- **Delete**: Settings → Backups → Remove my profile and data from this device. Delete your sync repository and backups where you keep them, and your AI keys in each company's account.
- **Check**: the code is open source. The Content-Security-Policy in `index.html` lists every host the page can contact; the browser blocks any other.

## Health information

Health notes and medicines are sensitive. They stay on your device unless you turn on sync, make a backup, or use the AI coach as described above. The app is not a medical service and is not covered by HIPAA or similar laws; see [DISCLAIMER.md](DISCLAIMER.md).

## Changes

Changes to this policy are in the repository's history.
