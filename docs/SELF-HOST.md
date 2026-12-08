# Host your own copy

The app is static files: no server code, no build, no database. Any static host works.

## GitHub Pages (free)

1. Fork this repository (it can stay public: it holds code only, never your data).
2. Repository → **Settings → Pages** → Source: **Deploy from a branch**, branch `main`, folder `/ (root)`.
3. After a minute your copy is live at `https://<you>.github.io/open-fitness-coach/`.

Every user's data stays in their own browser and, if they choose, their own private repository. Hosting the app gives you no access to anyone's data.

## Other hosts

Cloudflare Pages, Netlify, or any web server: serve the repository root as static files over **HTTPS** (needed for install, the service worker, location, the camera, and the encryption behind user IDs and passwords: over plain HTTP the browser has no Web Crypto, so the app falls back to an unencrypted local store with no sign-in). Serve `manifest.webmanifest` as `application/manifest+json` if your host doesn't already.

If your host can set headers, add these (GitHub Pages can't; the page's own Content-Security-Policy still applies):

```
Content-Security-Policy: frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: geolocation=(self), camera=(self), microphone=(self), interest-cohort=()
```

## Settings for your copy (`js/config.js`)

- `APP_REPO`: your fork, e.g. `you/open-fitness-coach`. The Garmin sync job downloads `tools/fitctl.mjs` from here.
- `GOOGLE_CLIENT_ID`: optional, to offer direct Google Drive backups. Without it, backups to Google Drive and iCloud Drive still work through the phone's share sheet and through a folder on a computer.

### Google Drive backups

1. In [Google Cloud console](https://console.cloud.google.com/), create a project, then **APIs & Services → Library → Google Drive API → Enable**.
2. **OAuth consent screen** (Google Auth Platform): app name, support email, and your app's URL. Add the scope `.../auth/drive.file` (non-sensitive: the app can only see files it creates). Publish the app.
3. **Credentials → Create credentials → OAuth client ID → Web application.** Authorized JavaScript origins: your site's origin, e.g. `https://you.github.io`.
4. Put the client ID in `js/config.js` as `GOOGLE_CLIENT_ID` and deploy.

The client ID is public by design; there is no client secret in a browser app. The access token stays in memory for an hour and is never stored.

## Local development

```bash
python3 tools/serve.py 5173   # static server with caching turned off
node tools/selftest.mjs       # engine, parsers and packaging tests
```

Open http://localhost:5173. The service worker isn't registered on localhost, so edits show up on reload.

## When you change files

- `sw.js` precaches the app shell. When you add, rename or remove a file under `js/`, `css/` or `fonts/`, run `node tools/build-shell.mjs`: it rewrites the `SHELL` list and bumps `VERSION`, or installed copies keep the old files. The self-test checks that every module is listed.
- A new outside service needs an entry in `js/privacy.js`, its host in the Content-Security-Policy in `index.html`, and a row in `PRIVACY.md`. See [CONTRIBUTING.md](../CONTRIBUTING.md).
- `docs/DEVICES.md` is generated: edit `js/data/devices.js`, then run `node tools/gen-devices-doc.mjs`.
- Keep the app build-free: plain ES modules, no bundler. Third-party code is either vendored in `js/vendor/` with its license header or loaded on demand from a CDN with a pinned version and an SRI hash.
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
