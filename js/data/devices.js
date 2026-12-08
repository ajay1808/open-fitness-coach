// Devices, apps and accounts, with step-by-step setup for each. One source for the in-app guide
// (Settings → Devices, setup, import sheet) and for docs/DEVICES.md (tools/gen-devices-doc.mjs).
//
// Steps are { id, t, link?: [label, url], act? } where t uses **bold** only, and act is an in-app
// action: 'icu' (paste intervals.icu key), 'import' (pick files), 'log' (log by hand), 'ai', 'sync'.
// Menu names checked against each brand's help pages and recent reports in December 2026; apps
// change, so every guide also offers the file route and the by-hand route.

import { APP_REPO } from '../config.js';

export const ICU_URL = 'https://intervals.icu/';
export const ICU_SETTINGS = 'https://intervals.icu/settings';
export const GARMIN_TOKEN_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken';

// What each source can bring in.
export const BRINGS = { runs: 'runs and workouts (distance, time, heart rate, GPS route)', wellness: 'sleep, resting heart rate and HRV', weight: 'weight', steps: 'steps' };

// ---------- Question 1: what do you track with? ----------
// auto: how it reaches intervals.icu automatically. 'direct' = intervals.icu connects to it;
// 'bridge' = an app on the phone forwards it; null = no automatic route.
export const TRACKERS = [
  { id: 'garmin', name: 'Garmin', group: 'Watch', auto: 'direct', icuName: 'Garmin', brings: ['runs', 'wellness', 'steps', 'weight'],
    connectNote: 'When Garmin asks, allow both **activities** and **health data**, or sleep and HRV won’t come through.',
    files: [
      { id: 'garmin-f1', t: 'In a web browser (the Garmin Connect app can’t export files), sign in at **connect.garmin.com**. On a phone, this works in Safari or Chrome too.', link: ['Open Garmin Connect', 'https://connect.garmin.com/'] },
      { id: 'garmin-f2', t: 'Open the activity, tap the **gear icon** (top right), then **Export File** (called **Export Original** on some versions). You get a .zip file.' },
      { id: 'garmin-f3', t: 'Here, tap **Import** and pick that .zip. No need to unzip it.', act: 'import' },
    ],
    bulk: 'Sign in at garmin.com → **Account** → **Data Management** → **Export Your Data**. Garmin emails a download link (it can take a few days). Import the .zip as it is; choose a “since” date so only recent months come in.',
    bulkLink: ['Garmin data management', 'https://www.garmin.com/account/datamanagement/'] },

  { id: 'apple', name: 'Apple Watch', group: 'Watch', auto: 'bridge', phones: ['iphone'], brings: ['runs'],
    why: 'Web apps can’t read Apple Health, so a small iPhone app forwards your workouts.',
    files: [
      { id: 'apple-f1', t: 'In **HealthFit** (App Store, small one-time price), open the workout, tap the **share** icon and choose **FIT**, then **Save to Files**.', link: ['HealthFit on the App Store', 'https://apps.apple.com/app/id1202650514'] },
      { id: 'apple-f2', t: 'Here, tap **Import** → **Browse** and pick the file from Files.', act: 'import' },
    ] },

  { id: 'coros', name: 'COROS', group: 'Watch', auto: 'direct', icuName: 'COROS', brings: ['runs', 'wellness'],
    files: [
      { id: 'coros-f1', t: 'In the **COROS** app, open the activity and tap the **menu** (top right) → **Export Data** → **.fit**. Save the file to your phone (or email it to yourself).' },
      { id: 'coros-f2', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ],
    bulk: '**COROS Training Hub** (training.coros.com) → **Activity List** → select activities → **Export** → **FIT**. COROS emails them to you.',
    bulkLink: ['COROS Training Hub', 'https://training.coros.com/'] },

  { id: 'polar', name: 'Polar', group: 'Watch', auto: 'direct', icuName: 'Polar', brings: ['runs', 'wellness'],
    files: [
      { id: 'polar-f1', t: 'Sign in at **flow.polar.com**, open **Diary**, then the training session.', link: ['Open Polar Flow', 'https://flow.polar.com/'] },
      { id: 'polar-f2', t: 'Tap **Export** (top right) → **FIT file** (or TCX if FIT isn’t listed).' },
      { id: 'polar-f3', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'suunto', name: 'Suunto', group: 'Watch', auto: 'direct', icuName: 'Suunto', brings: ['runs', 'wellness'],
    files: [
      { id: 'suunto-f1', t: 'In the **Suunto** app, open the workout and tap **⋯** (top right) → **Download FIT file**.' },
      { id: 'suunto-f2', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'wahoo', name: 'Wahoo', group: 'Watch', auto: 'direct', icuName: 'Wahoo', brings: ['runs'],
    files: [
      { id: 'wahoo-f1', t: 'In the **Wahoo** app, go to **History**, open the activity and tap **⋯** (top right) → **Download .fit activity**.' },
      { id: 'wahoo-f2', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'samsung', name: 'Samsung Galaxy Watch', group: 'Watch', auto: 'bridge', phones: ['android'], brings: ['runs', 'steps', 'weight'],
    why: 'Samsung doesn’t connect to other services, so the Health Sync app forwards your workouts through Android’s Health Connect.',
    files: [
      { id: 'samsung-f1', t: 'In **Samsung Health**, open an outdoor workout that has a map and tap **⋮** → **Export** if your version offers it (GPX or TCX). Not every version does: if you don’t see it, use the automatic route or log by hand.' },
      { id: 'samsung-f2', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'fitbit', name: 'Fitbit or Pixel Watch', group: 'Watch', auto: 'bridge', phones: ['android'], brings: ['runs', 'steps'],
    why: 'Google turned off the Fitbit Web API in 2026, so nothing can link to Fitbit directly. On Android, the Health Sync app forwards workouts through Health Connect.',
    files: [
      { id: 'fitbit-f1', t: 'In the **Google Health** app (the Fitbit app’s new name), go to **Fitness**, open the workout and tap **⋮ More** → **Export**. GPS workouts save as a **.tcx** file.' },
      { id: 'fitbit-f2', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'amazfit', name: 'Amazfit (Zepp)', group: 'Watch', auto: 'direct', icuName: 'Amazfit', brings: ['runs', 'wellness'],
    connectNote: 'You can also link it from the **Zepp** app: **Profile** → **Add accounts** → **Intervals.icu**.',
    files: [],
    noFiles: 'The Zepp app has no dependable file export (its GPX files often fail to import), so use the automatic route or log by hand.' },

  { id: 'huawei', name: 'Huawei', group: 'Watch', auto: 'direct', icuName: 'HUAWEI Health', brings: ['runs', 'wellness'],
    connectNote: 'Then in the **Huawei Health** app, open **3rd party services** and check that **Health Service Kit** is linked. Huawei only shares the last year of history, and in late 2026 some people reported sleep and resting heart rate not coming through.',
    files: [],
    noFiles: 'Huawei Health can’t export activity files. Use the automatic route, or Health Sync on Android.' },

  { id: 'oura', name: 'Oura Ring', group: 'Ring or band', auto: 'direct', icuName: 'Oura', brings: ['wellness'],
    files: [], noFiles: 'Rings don’t record GPS runs: track runs another way (or log them by hand). Oura adds sleep and recovery.' },

  { id: 'whoop', name: 'WHOOP', group: 'Ring or band', auto: 'direct', icuName: 'WHOOP', brings: ['wellness'],
    files: [], noFiles: 'WHOOP doesn’t record GPS runs: track runs another way (or log them by hand). WHOOP adds sleep and recovery.' },

  { id: 'strava', name: 'Strava app', group: 'Phone', auto: null, brings: ['runs'],
    why: 'Strava’s rules don’t allow its data to be passed to apps like this one (including through intervals.icu), so it comes in as files.',
    files: [
      { id: 'strava-f1', t: 'On a computer, open your run on **strava.com**. On a phone, use the browser, not the Strava app: open strava.com, sign in and turn on **Request desktop site** (Safari: **aA** menu; Chrome: **⋮** menu).', link: ['Open Strava', 'https://www.strava.com/athlete/training'] },
      { id: 'strava-f2', t: 'On the activity page, open the **⋯** menu → **Export GPX**.' },
      { id: 'strava-f3', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ],
    bulk: 'strava.com → **Settings** → **My Account** → **Download or Delete Your Account** → **Get Started** → **Request Your Archive**. Strava emails a .zip (a few hours, sometimes days). Import the whole .zip.',
    bulkLink: ['Strava account settings', 'https://www.strava.com/account'] },

  { id: 'phone', name: 'My phone’s GPS (no watch)', group: 'Phone', auto: null, brings: ['runs'],
    files: [
      { id: 'phone-f1', t: '**Android:** record with **OpenTracks** (free, open source, no account). After the run, tap **Share** and pick **Open Fitness Coach** (once it’s installed), or save the GPX file.', link: ['OpenTracks on Google Play', 'https://play.google.com/store/apps/details?id=de.dennisguse.opentracks'] },
      { id: 'phone-f2', t: '**iPhone:** record with **Strava** (free) and export the GPX as in the Strava steps, or use any GPS running app that can export **GPX**.' },
      { id: 'phone-f3', t: 'Here, tap **Import** and pick the file.', act: 'import' },
    ] },

  { id: 'none', name: 'Nothing: I’ll log by hand', group: 'Phone', auto: null, brings: [], files: [] },
];
export const TRACKER_BY_ID = Object.fromEntries(TRACKERS.map((t) => [t.id, t]));
export const TRACKER_GROUPS = ['Watch', 'Ring or band', 'Phone'];

// ---------- Question 3: what do you already have or pay for? ----------
// show(a): when to ask, given { trackers, phone }.
const has = (a, ...ids) => ids.some((id) => a.trackers.includes(id));
export const ACCOUNTS = [
  { id: 'icu', name: 'intervals.icu account', hint: 'free', show: (a) => a.trackers.some((t) => TRACKER_BY_ID[t]?.auto) },
  { id: 'companion', name: 'Intervals.icu Companion app', hint: 'iPhone, free', show: (a) => has(a, 'apple') },
  { id: 'healthfit', name: 'HealthFit app', hint: 'iPhone, paid', show: (a) => has(a, 'apple') },
  { id: 'healthsync', name: 'Health Sync app', hint: 'Android, paid', show: (a) => has(a, 'samsung', 'fitbit', 'huawei') && a.phone !== 'iphone' },
  { id: 'strava-sub', name: 'Strava subscription', hint: 'paid', show: () => true },
  { id: 'claude-plan', name: 'Claude Pro or Max plan', hint: 'includes Claude Code', show: () => true },
  { id: 'claude-key', name: 'Claude API key', hint: 'pay per use', show: () => true },
  { id: 'github', name: 'GitHub account', hint: 'free, for syncing devices', show: () => true },
];

// ---------- Shared steps ----------
const icuAccount = { id: 'icu-account', have: 'icu', t: 'Create a free **intervals.icu** account (email or Google sign-in). It’s a training site that most watches can send data to.', link: ['Sign up at intervals.icu', ICU_URL] };
const icuConnect = (tr) => ({ id: `icu-connect-${tr.id}`, t: `In intervals.icu, open **Settings** → **Connections**, find **${tr.icuName}** and tap **Connect**. Sign in to your ${tr.name} account and allow access.${tr.connectNote ? ` ${tr.connectNote}` : ''}`, link: ['Open intervals.icu settings', ICU_SETTINGS] });
const icuKey = { id: 'icu-key', t: 'Still in intervals.icu **Settings**, scroll to the bottom to **Developer Settings**. Next to **API Key**, tap **View** (or **Generate** if there’s none yet) and copy the key.', link: ['Open intervals.icu settings', ICU_SETTINGS] };
const icuPaste = { id: 'icu-paste', t: 'Paste the key below and tap **Connect**. Your last 12 weeks come in straight away, and new activities each time you open the app.', act: 'icu' };

// Bridge apps forward phone data to intervals.icu.
function bridgeSteps(tr, a) {
  if (tr.id === 'apple') {
    if (a.accounts.includes('healthfit') && !a.accounts.includes('companion')) return [
      { id: 'healthfit-icu', t: 'In **HealthFit**, add **Intervals.icu** as a service, sign in, and turn on **automatic upload**. Allow Apple Health access when asked.' },
    ];
    return [
      { id: 'companion-install', have: 'companion', t: 'Install **Intervals.icu Companion** from the App Store (free; an independent app, not made by intervals.icu).', link: ['Get it on the App Store', 'https://apps.apple.com/app/id6739638454'] },
      { id: 'companion-setup', t: 'Open it, sign in to intervals.icu, allow **Apple Health** access, and turn on **workout sync**. Workouts from your Apple Watch then upload on their own.' },
    ];
  }
  const source = tr.id === 'samsung' ? 'Samsung Health' : tr.id === 'fitbit' ? 'Health Connect' : 'Huawei Health';
  return [
    ...(tr.id === 'fitbit' ? [{ id: 'fitbit-hc', t: 'In the **Google Health** app, turn on sharing with **Health Connect** (usually under your profile → **Settings** → **Health Connect**) and allow **exercise**.' }] : []),
    { id: 'healthsync-install', have: 'healthsync', t: 'Install **Health Sync** from Google Play (free trial, then a small one-time fee or subscription).', link: ['Health Sync on Google Play', 'https://play.google.com/store/apps/details?id=nl.appyhapps.healthsync'] },
    { id: `healthsync-setup-${tr.id}`, t: `In Health Sync, pick **${source}** as the source and **Intervals.icu** as the destination, then sign in to intervals.icu. Allow it to read **exercise** data.` },
  ];
}

// The recommended route for one tracker, given the answers.
export function routeFor(tr, a) {
  const phoneOk = !tr.phones || !a.phone || tr.phones.includes(a.phone);
  if (tr.auto === 'direct') return { kind: 'auto', steps: [icuAccount, icuConnect(tr), icuKey, icuPaste] };
  if (tr.auto === 'bridge' && phoneOk) return { kind: 'auto', steps: [icuAccount, ...bridgeSteps(tr, a), icuKey, icuPaste] };
  if (tr.files.length) return { kind: 'files', steps: tr.files };
  return { kind: 'hand', steps: [] };
}

export const LOG_BY_HAND = [
  { id: 'hand-1', t: 'After a run: **Today** → tap the session → **Log it**, and enter distance and time. That’s all the plan needs to set your paces.', act: 'log' },
  { id: 'hand-2', t: 'Gym, treadmill, football or anything unplanned: **Train** → **Log workout**.' },
];

// ---------- Strava with Claude (subscribers) ----------
export const STRAVA_MCP = [
  { id: 'mcp-1', t: 'Strava’s official connector lets Claude read your Strava activities (subscribers only, read-only). It works in **Claude Code**, which your Claude plan includes.', link: ['About the Strava MCP connector', 'https://support.strava.com/en-us/articles/15401531-what-is-the-strava-mcp-connector'] },
  { id: 'mcp-2', t: 'In a terminal, run `claude mcp add --transport http strava-mcp https://mcp.strava.com/mcp`, start `claude`, and sign in to Strava when asked.' },
  { id: 'mcp-3', t: 'In your private data folder (it needs phone + laptop sync; see the README), ask Claude: “log my Strava runs from this week”. It reads them from Strava and logs them for you; the app picks them up on its next sync.' },
];

// ---------- Garmin direct (Garmin's free Personal API) ----------
// Garmin's API refuses calls from web pages, so a scheduled GitHub Action in the user's own data
// repository fetches the data (tools/fitctl.mjs garmin) and the app receives it through sync.
// Acts: 'gh-secret', 'gh-workflow', 'gh-run' render buttons that open the right page of that repo.
export const GARMIN_DIRECT = [
  { id: 'garmin-d-token', t: 'Open Garmin Connect’s **Personal API** page in a web browser (sign in if asked), create a token and copy it. Garmin added this page in late 2026; if you can’t find it, use the intervals.icu route for now.', link: ['Open Garmin Personal API', GARMIN_TOKEN_PAGE] },
  { id: 'garmin-d-secret', t: 'Save the token in your data repository as a secret named `GARMIN_TOKEN`. The button opens that page on GitHub: paste the name and the token, then **Add secret**.', act: 'gh-secret' },
  { id: 'garmin-d-job', t: 'Add the sync job. The button opens GitHub with the file `.github/workflows/garmin-sync.yml` filled in. Read it if you like, then tap **Commit changes**.', act: 'gh-workflow' },
  { id: 'garmin-d-run', t: 'Run it once: on the page that opens, tap **Run workflow**, set days to `84` to bring in the last 12 weeks, and tap the green **Run workflow**. After that it runs every 6 hours by itself.', act: 'gh-run' },
  { id: 'garmin-d-done', t: 'A minute later, reopen this app or tap **Sync now** in Settings → Sync. Garmin activities appear in **Train**, and this step ticks itself.' },
];

// Plain statements of where data goes, shown under "What this does" for each route.
export const FACTS = {
  icu: [
    'intervals.icu is an independent training site. Your watch sends activities and health data to your intervals.icu account, stored on their servers under their privacy policy.',
    'This app reads from intervals.icu with your API key, directly from this device. No other server is involved.',
    'The key is saved on this device only (not in your synced data). Disconnect here and delete the key in intervals.icu to stop access.',
  ],
  garmin: [
    'Uses Garmin’s free Personal API for your own data, under Garmin’s terms for it.',
    'The token is stored as an encrypted secret in your own GitHub repository. This app never sees it.',
    `Every 6 hours, a GitHub Action in that repository downloads this app’s open-source code from ${APP_REPO}, fetches your last 3 days from Garmin, and commits them to your data folder. It runs on GitHub’s servers under your account, using about 120 of the 2,000 free Actions minutes a month for private repositories.`,
    'To stop: delete the workflow file and the secret, and revoke the token in Garmin Connect.',
  ],
  coach: [
    'When you ask the coach something, your question and the data it needs (recent workouts, meals, plan, profile) go from this device to Anthropic’s API, billed to your key.',
    'Anthropic’s commercial terms apply: API inputs aren’t used to train models by default. The app shows what each answer cost.',
    'Without a key, nothing is sent anywhere for coaching.',
  ],
  sync: [
    'Your data is saved as JSON files in a private GitHub repository you own. GitHub stores it under its privacy policy.',
    'The token only reaches that one repository. It’s kept on each device, never in the synced files.',
  ],
};

// ---------- AI coach ----------
export function coachSteps(a) {
  const key = a.accounts.includes('claude-key'), plan = a.accounts.includes('claude-plan');
  const steps = [];
  if (!key) steps.push(
    { id: 'ai-1', t: 'Sign in at **platform.claude.com** (a separate account from a Claude Pro or Max plan; plans don’t include API use).', link: ['Open platform.claude.com', 'https://platform.claude.com/'] },
    { id: 'ai-2', t: 'Open **Billing** and add a small credit, for example $5. Most questions cost a few cents.' },
    { id: 'ai-3', t: 'Open **API keys** → **Create key**, name it “Open Fitness Coach”, and copy it.' },
  );
  steps.push({ id: 'ai-4', t: `${key ? 'Paste your key' : 'Paste it'} in **Settings** → **AI coach** and set a monthly budget. The key stays on this device.`, act: 'ai' });
  if (plan) steps.push({ id: 'ai-cc', t: 'Free alternative with your plan: with sync set up, open your data repository in **Claude Code** and talk to it as your coach. It logs meals and runs and changes the plan with the same engine. See the README’s “No API key?” section.', link: ['How it works', 'https://github.com/ajay1808/open-fitness-coach#ai-coach-optional'] });
  return steps;
}

// ---------- Phone + laptop sync ----------
export const SYNC_STEPS = [
  { id: 'sync-1', t: 'On GitHub, create a new **private** repository, for example `fitness-coach-data`.', link: ['New repository', 'https://github.com/new'] },
  { id: 'sync-2', t: 'Create a **fine-grained token** (the link fills in the name and **Contents: Read and write**). Set **Repository access** → **Only select repositories** → that one repo yourself: without it the app can’t see a private repository. Copy the token.', link: ['New fine-grained token', 'https://github.com/settings/personal-access-tokens/new?name=Open+Fitness+Coach+sync&description=Sync+for+Open+Fitness+Coach&expires_in=366&contents=write'] },
  { id: 'sync-3', t: 'Paste the owner, repository and token in **Settings** → **Sync**. Do the same on each device.', act: 'sync' },
];

// ---------- The whole guide for a set of answers ----------
// answers: { trackers: [], phone: 'iphone'|'android'|null, accounts: [] }
// Returns sections: { id, title, why?, kind, badge?, steps, alt?: { title, steps, bulk? }, note? }
const SLEEP_STEPS = [
  { id: 'sleep-1', t: 'Each morning, tap **Check in** on Today and add when you went to bed and woke up (or just the hours) and how well you slept. 20 seconds.' },
  { id: 'sleep-2', t: 'Months of sleep in another app? If it exports a **CSV** file (Oura, WHOOP, Samsung Health, AutoSleep, a Fitbit data download and many others do), import it here: the app finds the date, sleep, sleep score, resting heart rate and HRV columns itself.', act: 'import' },
  { id: 'sleep-3', t: 'Watches and rings that send sleep, HRV and resting heart rate automatically (through intervals.icu): Garmin, COROS, Polar, Suunto, Amazfit, Huawei, Oura and WHOOP.' },
];

export function buildGuide(answers) {
  const a = { trackers: [], phone: null, accounts: [], ...answers };
  const picked = a.trackers.map((id) => TRACKER_BY_ID[id]).filter(Boolean);
  const real = picked.filter((t) => t.id !== 'none');
  const sections = [];

  // One intervals.icu setup covers every direct/bridge device: merge their connect steps.
  const auto = real.filter((t) => routeFor(t, a).kind === 'auto');
  if (auto.length) {
    const seen = new Set();
    const steps = auto.flatMap((t) => routeFor(t, a).steps).filter((s) => !seen.has(s.id) && seen.add(s.id));
    const names = auto.map((t) => t.name);
    const brings = [...new Set(auto.flatMap((t) => t.brings))].map((b) => BRINGS[b]);
    // Paid only when a needed bridge app isn't already owned.
    const paid = auto.some((t) => t.auto === 'bridge' && t.id !== 'apple' && !a.accounts.includes('healthsync'));
    sections.push({ id: 'auto', title: `Automatic: ${names.join(' + ')}`, kind: 'auto', badge: `Recommended · ${paid ? 'Health Sync costs a few dollars' : 'free'} · about 5 minutes`,
      why: `${auto.map((t) => t.why).filter(Boolean).join(' ')} Brings in ${list(brings)}. Anything you type yourself always wins over watch numbers.`.trim(),
      steps, alt: altFiles(auto), facts: FACTS.icu });
  }

  // Phone/watch routes with no automatic option.
  // Strava files are redundant when a watch already syncs automatically (the watch is the source).
  for (const t of real.filter((x) => routeFor(x, a).kind !== 'auto' && !(x.id === 'strava' && auto.some((w) => w.brings.includes('runs'))))) {
    const r = routeFor(t, a);
    const wrongPhone = t.phones && a.phone && !t.phones.includes(a.phone);
    sections.push({ id: `files-${t.id}`, title: t.id === 'phone' ? 'Your phone’s GPS' : `${t.name}: import files`, kind: r.kind,
      why: wrongPhone ? `${t.name} needs ${t.phones.includes('android') ? 'an Android phone' : 'an iPhone'} for automatic sync. You can still bring in files.` : t.why || null,
      steps: r.kind === 'files' ? r.steps : [], note: t.noFiles || null, bulk: t.bulk ? { t: t.bulk, link: t.bulkLink } : null });
  }
  if (a.trackers.includes('strava') && a.accounts.includes('strava-sub') && a.accounts.includes('claude-plan')) sections.push({ id: 'strava-mcp', title: 'Optional: Strava + Claude', kind: 'mcp', badge: 'Strava subscription + Claude plan', steps: STRAVA_MCP });

  // Strava alongside a watch: say why the watch should connect directly.
  if (a.trackers.includes('strava') && auto.length) sections[0].note = 'Connect your watch to intervals.icu directly, not through Strava: activities that reach intervals.icu only via Strava can’t be passed on to this app.';

  // Sleep: when no connected watch or ring brings it, the morning check-in or a sleep CSV does.
  if (!auto.some((t) => t.brings.includes('wellness'))) {
    const noSleep = real.filter((t) => !t.brings.includes('wellness') && t.group !== 'Phone');
    sections.push({ id: 'sleep', title: 'Sleep and recovery', kind: 'hand', steps: SLEEP_STEPS,
      why: `${noSleep.length ? `${noSleep.map((t) => t.name).join(', ')} can’t pass sleep to this app automatically. ` : ''}Your daily recovery score works from the morning check-in, and gets sharper with sleep and heart-rate data from a file.` });
  }

  // Always: logging by hand works.
  sections.push({ id: 'hand', title: real.length ? 'Anything else: log it by hand' : 'Log by hand', kind: 'hand', steps: LOG_BY_HAND,
    why: real.length ? 'Treadmill runs, gym sessions and football don’t need a device.' : 'No device needed. Distance and time are enough for running paces; sets and reps for strength.' });

  sections.push({ id: 'coach', title: 'AI coach (optional)', kind: 'coach', why: 'Plans, food, weather and reviews all work without it.', steps: coachSteps(a), facts: FACTS.coach });
  if (a.accounts.includes('github')) sections.push({ id: 'sync', title: 'Use it on phone and laptop (optional)', kind: 'sync', why: 'Keeps one copy of your data in a private repository you own.', steps: SYNC_STEPS, facts: FACTS.sync });

  // Garmin without intervals.icu: needs the GitHub repository from the sync section.
  if (a.trackers.includes('garmin')) {
    if (a.accounts.includes('github')) sections.push({ id: 'garmin-direct', title: 'Optional: Garmin direct, without intervals.icu', kind: 'garmin', badge: 'Beta · free · about 10 minutes',
      why: 'Uses Garmin’s own free Personal API. Garmin doesn’t let web apps call it, so a small scheduled job in your private repository fetches your data and the app picks it up when it syncs. Needs phone + laptop sync (above). Brings in runs with GPS routes, sleep, resting heart rate, HRV, steps and weight.',
      steps: GARMIN_DIRECT, facts: FACTS.garmin });
    else if (sections[0]?.id === 'auto') sections[0].note = [sections[0].note, 'Rather not use intervals.icu? With a free **GitHub** account (tick it in question 3), Garmin’s own Personal API can bring your data in instead.'].filter(Boolean).join(' ');
  }
  return sections;
}

function altFiles(trackers) {
  const withFiles = trackers.filter((t) => t.files.length);
  if (!withFiles.length) return null;
  return { title: 'Rather not use intervals.icu? Import files instead', groups: withFiles.map((t) => ({ name: t.name, steps: t.files, bulk: t.bulk ? { t: t.bulk, link: t.bulkLink } : null })) };
}

const list = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

// Guess the phone from the browser, for the default answer.
export function guessPhone(ua = globalThis.navigator?.userAgent || '') {
  if (/iPhone|iPad|iPod/.test(ua)) return 'iphone';
  if (/Android/.test(ua)) return 'android';
  return null;
}
