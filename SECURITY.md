# Security

## Reporting a vulnerability

Please report privately: on GitHub, open this repository's **Security** tab and choose **Report a vulnerability**. Don't open a public issue for security problems. You'll get a reply within a week. Fixes go out as a normal release, and you're credited unless you'd rather not be.

Only the latest version on `main` (the hosted app) gets fixes.

## How the app protects data

- **No server.** Data lives in the browser (IndexedDB) and, optionally, in a private repository, a backup location and the services the user connects. See [PRIVACY.md](PRIVACY.md).
- **Secrets stay on the device.** API keys and tokens are in localStorage, never synced and never in backups. The GitHub token is meant to be fine-grained and limited to one repository. The Garmin token is a GitHub Actions secret and never reaches the browser.
- **Content-Security-Policy** (in `index.html`): scripts only from the app and pinned CDN files, network requests only to the listed hosts, no plugins, no inline scripts and no `eval`.
- **Subresource Integrity** on every file loaded from a CDN (MapLibre, ZXing).
- **Escaped output.** HTML is built with a tagged template (`js/lib/html.js`) that escapes every value; only reviewed constants are inserted raw.
- **Encrypted backups** (optional): AES-256-GCM with a key from PBKDF2-SHA-256, 600,000 iterations, random salt and IV.
- **Few dependencies.** No build step and no npm packages at runtime. The Anthropic SDK is vendored with its license; OpenAI and Gemini are called with plain `fetch`; fonts are self-hosted.
- **Encrypted on the device.** Each profile's data is encrypted with AES-256-GCM under a random key, wrapped with a key derived from the password (PBKDF2-SHA-256, 600,000 iterations), using the browser's Web Crypto API. Someone with the unlocked device and "Stay signed in" on can open the app, as with any signed-in app; sign out on shared devices.

## Known limits

- Anything that can run script in the page (for example a malicious browser extension) can read the keys in localStorage. Use a separate, spend-limited API key.
- GitHub Pages can't send security headers, so `frame-ancestors` and HSTS depend on the host. If you host your own copy, add `Content-Security-Policy: frame-ancestors 'none'`, `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer` as headers.
- The Garmin sync job downloads this app's code from its repository on each run. A fork can point it at itself (`APP_REPO` in `js/config.js`).
