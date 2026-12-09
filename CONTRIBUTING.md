# Contributing

Thanks for helping. Issues and pull requests are welcome: bugs, new device guides, foods, race lists, translations and fixes to anything that reads unclearly.

## Ground rules

- **Everyone's goals, not one person's.** Defaults must suit a wide range of people: beginners and experienced athletes, any diet, any region, any body. Nothing about a particular user (their races, diet, injuries, city) belongs in defaults or examples.
- **No personal data**, ever, in code, tests, fixtures, issues or screenshots. Test data is synthetic (see `tools/fixtures/`). The self-test fails on email addresses and on words you list in `OFC_PRIVATE_WORDS`.
- **Privacy first.** A new outside service needs: an entry in `SERVICES` in `js/privacy.js` (so it's off until the user allows it), its host in the Content-Security-Policy in `index.html`, and a row in `PRIVACY.md`. Files from a CDN need a pinned version and an SRI hash.
- **No build step.** Plain ES modules. Third-party code is vendored with its license header, or loaded on demand with a pinned version and SRI.
- **Health content** stays general and cites sources (`docs/METHODS.md`). It is not medical advice.

## Where things live

Most contributions are data, and each kind has its own file with the format described at the top. No other code needs to change.

| To add or fix | Edit | Good sources |
|---|---|---|
| A grocery store, region or pack size | `js/data/stores.js` | The store's own site or app |
| A food | `js/data/foods.js` | USDA FoodData Central, the product label |
| A meal idea, or its steps | `js/data/meals.js` (`MEALS`, and `STEPS` for how to make it) | Built from foods already in the library; steps short and in order |
| A health condition (searchable in Settings → Health) | `js/data/conditions.js` | NHS, CDC, ACSM, ACOG, specialty societies |
| A daily check-in item | `js/data/checkins.js` | Same as conditions; prefer the milder `mode` |
| A sport or main activity | `js/data/activities.js` | National governing bodies, injury-prevention programs (e.g. FIFA 11+) |
| An exercise or warm-up | `js/data/exercises.js` | Physio or coaching references |
| A medicine caution | `js/data/medications.js` | Drug labels, national formularies |
| A race | `js/data/races.js` | The race's official page (aggregators: mark `confidence: 'aggregator'`) |
| A watch, ring or app guide | `js/data/devices.js`, then `node tools/gen-devices-doc.mjs` | The maker's help pages |
| A translation | `js/i18n/<code>.js` (see below) | A native speaker; keep the app's plain, direct tone |

The engine (plans, targets, recovery, load, patterns) is in `js/engine/`, screens in `js/views/`, and shared flows in `js/flows/`. `docs/METHODS.md` explains every formula and where it comes from; update it when you change one.

## Translations

The code writes English, and `js/i18n.js` swaps the text on screen for the chosen language from a dictionary. A dictionary is one file, `js/i18n/<code>.js`, with two exports:

- `strings`: English text exactly as it appears on screen → the translation. Whitespace is normalized, and a trailing `.`, `:` or `…` is handled for you.
- `patterns`: `[RegExp, replacement]` pairs for text with numbers or names in it, like `/^(\d+) weeks?$/`. The replacement is a string with `$1`, or a function `(match, tr) => text`, where `tr` translates a part.

To find what a screen still shows in English, open the app, run `localStorage.setItem('ofc.i18nMissing', '1')` in the browser console, reload, use the screens you are translating, then run `copy(ofcI18n.missing())` to copy those strings as a ready-to-fill object. Skip food, exercise and condition names and anything a person typed. `node tools/i18n-check.mjs` checks every dictionary and lists keys whose English no longer appears in the code.

To add a language, copy `js/i18n/es.js`, translate it, add the code and name to `LANGS` in `js/i18n.js`, and run `node tools/build-shell.mjs`.

## Good first contributions

- Pack sizes and chains for a region you shop in.
- A food you eat often that isn't in the library.
- A sport you play, with its usual sessions and warm-up.
- Spanish strings a screen still shows in English, or a new language.
- A sleep CSV from your tracker that doesn't import: open an issue with the **header row only** (no data rows).
- Anything that reads unclearly on a phone.

Open an issue first for bigger changes so we can agree on the approach.

## Before you open a pull request

```bash
node tools/build-shell.mjs   # after adding, renaming or removing files under js/, css/ or fonts/
node tools/selftest.mjs      # must pass
node tools/i18n-check.mjs    # after changing a dictionary in js/i18n/
node tools/ai-eval.mjs --dry # after changing AI prompts or routing; run it for real with OFC_AI_KEY set
```

Then try your change in the app (`npm run serve`, open http://localhost:5173) on a narrow phone-sized window and in dark mode.

## Code of conduct

See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) (Contributor Covenant 2.1). Be kind and assume good faith.

Every pull request runs `.github/workflows/test.yml` (syntax check and self-test). By contributing you agree your work is released under the [MIT license](LICENSE).
