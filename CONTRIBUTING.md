# Contributing

Thanks for helping. Issues and pull requests are welcome: bugs, new device guides, foods, race lists, translations and fixes to anything that reads unclearly.

## Ground rules

- **Everyone's goals, not one person's.** Defaults must suit a wide range of people: beginners and experienced athletes, any diet, any region, any body. Nothing about a particular user (their races, diet, injuries, city) belongs in defaults or examples.
- **No personal data**, ever, in code, tests, fixtures, issues or screenshots. Test data is synthetic (see `tools/fixtures/`). The self-test fails on email addresses and on words you list in `OFC_PRIVATE_WORDS`.
- **Privacy first.** A new outside service needs: an entry in `SERVICES` in `js/privacy.js` (so it's off until the user allows it), its host in the Content-Security-Policy in `index.html`, and a row in `PRIVACY.md`. Files from a CDN need a pinned version and an SRI hash.
- **No build step.** Plain ES modules. Third-party code is vendored with its license header, or loaded on demand with a pinned version and SRI.
- **Health content** stays general and cites sources (`docs/METHODS.md`). It is not medical advice.

## Before you open a pull request

```bash
node tools/build-shell.mjs   # after adding, renaming or removing files under js/, css/ or fonts/
node tools/selftest.mjs      # must pass
```

Then try your change in the app (`npm run serve`, open http://localhost:5173) on a narrow phone-sized window and in dark mode.

## Code of conduct

This project follows the [Contributor Covenant 2.1](https://www.contributor-covenant.org/version/2/1/code_of_conduct/). Be kind and assume good faith. Report problems to the maintainer through GitHub's private reporting (see [SECURITY.md](SECURITY.md)).
