# Host your own copy

The app is static files: no server code, no build, no database. Any static host works.

## GitHub Pages (free)

1. Fork this repository (it can stay public: it holds code only, never your data).
2. Repository → **Settings → Pages** → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. After a minute your copy is live at `https://<you>.github.io/open-fitness-coach/`.

Every user's data stays in their own browser and, if they choose, their own private repository. Hosting the app gives you no access to anyone's data.

## Other hosts

Cloudflare Pages, Netlify, or any web server: serve the repository root as static files over **HTTPS** (needed for install, the service worker, location and the camera). Serve `manifest.webmanifest` as `application/manifest+json` if your host doesn't already.

## Local development

```bash
python3 tools/serve.py 5173   # static server with caching turned off
node tools/selftest.mjs       # engine, parsers and packaging tests
```

Open http://localhost:5173. The service worker isn't registered on localhost, so edits show up on reload.

## When you change files

- `sw.js` precaches the app shell. When you add, rename or remove a file under `js/` or `css/`, update the `SHELL` list and bump `VERSION`, or installed copies will keep the old files. The self-test checks that every module is listed.
- Keep the app build-free: plain ES modules, no bundler. Third-party code is either vendored in `js/vendor/` with its license header or loaded on demand from a CDN with a pinned version.
- Never commit personal data. The self-test fails on personal email addresses and on any words you list in `OFC_PRIVATE_WORDS` (for example `OFC_PRIVATE_WORDS="your name,your street" node tools/selftest.mjs`). Test data should be synthetic (see `tools/fixtures/`).

## Customizing

| What | Where |
|---|---|
| Race lists for your region | `js/data/races.js` (add a pack; mark unconfirmed dates `status: 'tba'`) |
| Foods | `js/data/foods.js` (per-serving values, allergens, shopping section) |
| Meal templates | `js/data/meals.js` |
| Store pack sizes | `js/data/stores.js` |
| Health guardrail templates | `js/data/guardrails.js` |
| Medication cautions | `js/data/medications.js` |
| Exercises | `js/data/exercises.js` (tag loads so guardrails can block them) |
| Colors and type | `css/app.css` (custom properties at the top) |
| Disclaimer text | `js/data/legal.js` |
