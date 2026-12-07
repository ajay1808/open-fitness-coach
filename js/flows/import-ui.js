// Screens for bringing in activities: the import sheet (files) and the "Devices & apps" settings
// card (intervals.icu connection + what to do for each brand).
import { readFiles, saveImported, icuConfig, setIcuConfig, testIcu, syncIcu } from './devices.js';
import { addDays, today, fmtDate, fmtDuration } from '../lib/dates.js';
import { html, icon, sheet, toast, busy, $, U } from '../ui.js';

const ACCEPT = '.fit,.tcx,.gpx,.zip,.gz,application/zip,application/gpx+xml,application/vnd.ant.fit,application/octet-stream';
const KIND = { run: 'Run', walk: 'Walk', strength: 'Strength', mobility: 'Mobility', sport: 'Sport', cross: 'Cardio' };

function preview(list) {
  const top = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  return html`<div class="list">${top.map((w) => html`<div class="li"><div class="grow"><div class="t">${KIND[w.type] || w.type}${w.run?.distKm ? ` · ${U.d(w.run.distKm, 2)}` : ''}${w.run?.timeSec ? ` · ${fmtDuration(w.run.timeSec)}` : w.durationMin ? ` · ${w.durationMin} min` : ''}</div>
    <div class="s">${fmtDate(w.date, 'md')} ${w.time || ''}${w.hr?.avg ? ` · avg HR ${w.hr.avg}` : ''}${w.device ? ` · ${w.device}` : ''}</div></div></div>`)}</div>
    ${list.length > top.length ? html`<p class="small muted">…and ${list.length - top.length} more.</p>` : ''}`;
}

// files: optional File[] to start with (e.g. shared from another app)
export function importSheet({ files = null } = {}) {
  let found = null;
  const since0 = addDays(today(), -84);
  const body = () => html`<div class="stack">
    <p class="small muted" style="margin:0">Pick activity files from your watch or phone app: <b>.fit</b>, <b>.gpx</b> or <b>.tcx</b>, several at once, or a whole export <b>.zip</b> (Garmin Connect, Strava “Download your data”, COROS, Polar). Files are read on this device; nothing is uploaded.</p>
    <label class="field">Only activities since<input type="date" id="imp-since" value="${since0}" max="${today()}"></label>
    <label class="btn block">${icon('upload', 18)} Choose files<input type="file" id="imp-files" accept="${ACCEPT}" multiple hidden></label>
    <div id="imp-result"></div></div>`;
  const s = sheet({ title: 'Import activities', body: body(), footer: html`<button class="btn primary block" data-act="imp-save" type="button" disabled>${icon('check', 18)} Import</button>`,
    onMount: (el) => {
      const run = async (list) => {
        const res = $('#imp-result', el);
        res.innerHTML = String(html`<div class="skeleton" style="min-height:80px"></div>`);
        try {
          const r = await readFiles(list, { since: $('#imp-since', el).value || since0, onProgress: (n) => { res.firstElementChild?.setAttribute('aria-label', `${n} files read`); } });
          found = r.workouts;
          res.innerHTML = String(html`<div class="card flat"><b>${found.length} activit${found.length === 1 ? 'y' : 'ies'} found</b><span class="small muted"> · ${r.seen} file${r.seen === 1 ? '' : 's'} read${r.older ? ` · ${r.older} older skipped` : ''}${r.duplicates ? ` · ${r.duplicates} duplicate${r.duplicates > 1 ? 's' : ''}` : ''}</span>
            ${found.length ? preview(found) : ''}${r.errors.length ? html`<details class="small muted" style="margin-top:6px"><summary>${r.errors.length} file${r.errors.length > 1 ? 's' : ''} couldn’t be read</summary>${r.errors.slice(0, 20).map((x) => html`<div>${x}</div>`)}</details>` : ''}</div>`);
          $('[data-act=imp-save]', el).disabled = !found.length;
        } catch (e) { res.innerHTML = String(html`<div class="msg warning">${icon('alert', 18)}<div>${e.message}</div></div>`); }
      };
      $('#imp-files', el).onchange = (e) => { if (e.target.files.length) run([...e.target.files]); };
      el.onclick = async (e) => {
        const b = e.target.closest('[data-act=imp-save]'); if (!b || !found?.length) return;
        await busy(b, async () => {
          const r = await saveImported(found);
          s.close();
          toast(`${r.added} added${r.merged ? `, ${r.merged} merged with what you logged` : ''}${r.same ? `, ${r.same} already here` : ''}`);
        }, 'Importing…');
      };
      if (files?.length) run(files);
    } });
  return s;
}

// ---------- Settings card ----------
export function devicesSection() {
  const c = icuConfig();
  return html`<div class="stack">
    <p class="small muted" style="margin:0">No device needed: plan, food and check-ins work on their own. If you have a watch or tracking app, bring its runs in so the plan sees what you actually did.</p>
    <button class="btn sm" data-act="dev-import" type="button" style="justify-self:start">${icon('upload', 16)} Import files (FIT, GPX, TCX, export .zip)</button>

    <div class="divider"></div>
    <b>intervals.icu: automatic sync for most watches</b>
    <p class="small" style="margin:0">Free service that Garmin, Polar, Suunto, COROS, Wahoo, Oura and others sync to. Connect your watch there once, then paste your personal API key here (intervals.icu → Settings → Developer Settings). The key stays on this device; activities, sleep, resting HR, HRV and weight then flow in every time you open the app.</p>
    ${c?.key ? html`<div class="row wrap"><span class="pill good">${icon('check', 14)} Connected${c.name ? `: ${c.name}` : ''}</span><span class="small muted">${c.lastSync ? `last sync ${new Date(c.lastSync).toLocaleString()}` : 'not synced yet'}</span></div>
      <div class="row wrap"><button class="btn sm" data-act="icu-sync" type="button">${icon('refresh', 16)} Sync now</button><button class="btn sm ghost" data-act="icu-back" type="button">Re-import last 12 weeks</button><button class="btn sm ghost" data-act="icu-off" type="button">Disconnect</button></div>`
    : html`<div class="row"><input id="icu-key" type="password" autocomplete="off" placeholder="intervals.icu API key" class="grow"><button class="btn sm teal" data-act="icu-connect" type="button">Connect</button></div>`}
    <p class="small muted" style="margin:0">Activities that reached intervals.icu from Strava can’t be passed on (Strava’s rules); connect your watch to intervals.icu directly.</p>

    <div class="divider"></div>
    <details><summary><b>Your device, step by step</b></summary><div class="small stack" style="margin-top:8px">
      <p><b>Garmin, Polar, Suunto, COROS, Wahoo:</b> connect it to intervals.icu (above) for automatic sync. Or export a single activity as .fit from the brand’s app/website, or request your full data export, and import the file or .zip.</p>
      <p><b>Apple Watch:</b> Apple Health has no web access. Apps such as HealthFit or RunGap export workouts as .fit files (and can send them to intervals.icu).</p>
      <p><b>Fitbit / Pixel Watch:</b> Google turned off the Fitbit Web API in 2026, and its replacement only admits reviewed apps, so there’s no direct link. Import any GPX/TCX/FIT you can export.</p>
      <p><b>Strava:</b> no direct link: Strava’s API rules forbid passing its data to AI apps. On strava.com, open an activity → ⋯ → Export GPX (or Settings → My Account → Download your data for everything) and import the file here. Strava subscribers can also use Strava’s official MCP connector with Claude Code.</p>
      <p><b>No watch:</b> record runs with your phone (Strava’s free app, or open-source apps like OpenTracks on Android) and import the GPX. On Android, once this app is installed you can share a GPX/FIT straight to it. Treadmill and gym sessions: log them in Train.</p>
    </div></details>
  </div>`;
}

// Returns true when it handled the click.
export async function devicesClick(e, root, redraw) {
  const b = e.target.closest('[data-act]');
  if (!b) return false;
  const a = b.dataset.act;
  if (a === 'dev-import') { importSheet(); return true; }
  if (a === 'icu-connect') {
    const key = $('#icu-key', root).value.trim();
    if (key.length < 10) { toast('Paste the API key from intervals.icu → Settings → Developer Settings'); return true; }
    await busy(b, async () => {
      const who = await testIcu(key);
      setIcuConfig({ key, name: who.name, athleteId: who.id, lastSync: null });
      const r = await syncIcu({ days: 84 });
      toast(`Connected. ${r.added} activities and ${r.wellness} days of wellness imported${r.skippedStrava ? `; ${r.skippedStrava} Strava activities skipped` : ''}.`);
      redraw();
    }, 'Connecting…');
    return true;
  }
  if (a === 'icu-sync' || a === 'icu-back') {
    await busy(b, async () => {
      const r = await syncIcu(a === 'icu-back' ? { days: 84 } : {});
      toast(`${r.added} new, ${r.merged} merged, ${r.wellness} wellness days${r.skippedStrava ? ` · ${r.skippedStrava} from Strava skipped` : ''}`);
      redraw();
    }, 'Syncing…');
    return true;
  }
  if (a === 'icu-off') { setIcuConfig(null); toast('Disconnected. Imported activities stay.'); redraw(); return true; }
  return false;
}
