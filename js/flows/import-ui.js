// The import sheet: pick or drop activity files, see what's in them, then import. Shows how to
// get the file from the devices the user said they use (Settings → Devices).
import * as store from '../store.js';
import { readFiles, saveImported, saveWellness } from './devices.js';
import { TRACKER_BY_ID, guessPhone } from '../data/devices.js';
import { addDays, today, fmtDate, fmtDuration } from '../lib/dates.js';
import { html, raw, esc } from '../lib/html.js';
import { icon, sheet, toast, busy, $, U } from '../ui.js';

const ACCEPT = '.fit,.tcx,.gpx,.zip,.gz,.csv,text/csv,application/zip,application/gpx+xml,application/vnd.ant.fit,application/octet-stream';
const KIND = { run: 'Run', walk: 'Walk', strength: 'Strength', mobility: 'Mobility', sport: 'Sport', cross: 'Cardio' };
const md = (t) => raw(esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>'));

function preview(list) {
  const top = [...list].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8);
  return html`<div class="list">${top.map((w) => html`<div class="li"><div class="grow"><div class="t">${KIND[w.type] || w.type}${w.run?.distKm ? ` · ${U.d(w.run.distKm, 2)}` : ''}${w.run?.timeSec ? ` · ${fmtDuration(w.run.timeSec)}` : w.durationMin ? ` · ${w.durationMin} min` : ''}</div>
    <div class="s">${fmtDate(w.date, 'md')} ${w.time || ''}${w.hr?.avg ? ` · avg HR ${w.hr.avg}` : ''}${w.device ? ` · ${w.device}` : ''}</div></div></div>`)}</div>
    ${list.length > top.length ? html`<p class="small muted">…and ${list.length - top.length} more.</p>` : ''}`;
}

// How to get a file out of each device the user picked (without the final "import here" step).
function hints() {
  const ids = store.profile()?.tracking?.trackers || [];
  const ts = ids.map((id) => TRACKER_BY_ID[id]).filter((t) => t?.files?.length);
  if (!ts.length) return html`<p class="small muted" style="margin:0">Not sure how to get the file? Pick your watch or app in <a href="#/settings?s=devices">Settings → Devices</a> and the steps show up here.</p>`;
  return ts.map((t, i) => html`<details class="gmore" ${i === 0 ? 'open' : ''}><summary>Get the file from ${t.name}</summary>
    <ol class="small" style="margin:6px 0 0;padding-left:20px">${t.files.filter((x) => x.act !== 'import').map((x) => html`<li style="margin:4px 0">${md(x.t)}${x.link ? html` <a href="${x.link[1]}" target="_blank" rel="noopener">${x.link[0]} ${icon('external', 12)}</a>` : ''}</li>`)}</ol></details>`);
}

// files: optional File[] to start with (shared from another app or dropped on the window)
export function importSheet({ files = null } = {}) {
  let found = null, nights = [];
  const since0 = addDays(today(), -84);
  const iphone = guessPhone() === 'iphone';
  const body = () => html`<div class="stack">
    ${hints()}
    <label class="dropzone" id="imp-drop">${icon('upload', 22)}<b>Choose files</b><span class="small muted">${iphone ? 'Then tap Browse to pick from Files or iCloud Drive. ' : 'Or drop them here. '}FIT, GPX, TCX, a whole export .zip, or a sleep CSV (Fitbit, Oura, WHOOP, Samsung Health, AutoSleep, a spreadsheet…). Several at once is fine.</span>
      <input type="file" id="imp-files" accept="${ACCEPT}" multiple hidden></label>
    <label class="field">Only from<input type="date" id="imp-since" value="${since0}" max="${today()}"></label>
    <p class="small muted" style="margin:0">${icon('lock', 12)} Files are read on this device. Nothing is uploaded.</p>
    <div id="imp-result" aria-live="polite"></div></div>`;
  const s = sheet({ title: 'Import activities or sleep', body: body(), footer: html`<button class="btn primary block" data-act="imp-save" type="button" disabled>${icon('check', 18)} Import</button>`,
    onMount: (el) => {
      const run = async (list) => {
        const res = $('#imp-result', el);
        res.innerHTML = String(html`<div class="skeleton" style="min-height:80px" aria-label="Reading files"></div>`);
        try {
          const r = await readFiles(list, { since: $('#imp-since', el).value || since0 });
          found = r.workouts; nights = r.wellness || [];
          const sleepCard = nights.length ? html`<div class="card flat" style="margin-bottom:8px"><b>${nights.length} night${nights.length === 1 ? '' : 's'} of sleep and recovery</b><span class="small muted"> · ${fmtDate(nights[0].date, 'md')} to ${fmtDate(nights.at(-1).date, 'md')}</span>
            ${r.csv.map((c) => html`<p class="small muted" style="margin:6px 0 0">${c.name}: ${c.found.join(', ')}</p>`)}
            <p class="small" style="margin:6px 0 0">Your own check-in answers stay as they are; the file fills in the rest.</p></div>` : '';
          if (!found.length && nights.length) { res.innerHTML = String(html`${sleepCard}${r.errors.length ? html`<details class="small muted"><summary>${r.errors.length} file${r.errors.length > 1 ? 's' : ''} couldn’t be read</summary>${r.errors.slice(0, 20).map((x) => html`<div>${x}</div>`)}</details>` : ''}`); }
          else res.innerHTML = String(html`${sleepCard}<div class="card flat"><b>${found.length ? `${found.length} activit${found.length === 1 ? 'y' : 'ies'} found` : 'No activities found'}</b><span class="small muted"> · ${r.seen} file${r.seen === 1 ? '' : 's'} read${r.older ? ` · ${r.older} older than your “since” date` : ''}${r.duplicates ? ` · ${r.duplicates} duplicate${r.duplicates > 1 ? 's' : ''}` : ''}</span>
            ${found.length ? preview(found) : r.older ? html`<p class="small" style="margin:6px 0 0">Everything in these files is older than the “since” date. Move the date back and choose the files again.</p>` : ''}
            ${r.errors.length ? html`<details class="small muted" style="margin-top:6px"><summary>${r.errors.length} file${r.errors.length > 1 ? 's' : ''} couldn’t be read</summary>${r.errors.slice(0, 20).map((x) => html`<div>${x}</div>`)}</details>` : ''}</div>`);
          $('[data-act=imp-save]', el).disabled = !found.length && !nights.length;
          $('[data-act=imp-save]', el).innerHTML = String(html`${icon('check', 18)} Import ${[found.length ? `${found.length} ${found.length === 1 ? 'activity' : 'activities'}` : '', nights.length ? `${nights.length} night${nights.length === 1 ? '' : 's'}` : ''].filter(Boolean).join(' and ') || ''}`);
        } catch (e) { res.innerHTML = String(html`<div class="msg warning">${icon('alert', 18)}<div>${e.message}</div></div>`); }
      };
      $('#imp-files', el).onchange = (e) => { if (e.target.files.length) run([...e.target.files]); };
      const dz = $('#imp-drop', el);
      dz.ondragover = (e) => { e.preventDefault(); dz.classList.add('over'); };
      dz.ondragleave = () => dz.classList.remove('over');
      dz.ondrop = (e) => { e.preventDefault(); e.stopPropagation(); dz.classList.remove('over'); if (e.dataTransfer.files.length) run([...e.dataTransfer.files]); };
      el.addEventListener('click', async (e) => {
        const b = e.target.closest('[data-act=imp-save]'); if (!b || (!found?.length && !nights.length)) return;
        await busy(b, async () => {
          const r = found?.length ? await saveImported(found) : null;
          const n = nights.length ? await saveWellness(nights) : 0;
          s.close();
          toast([r ? `${r.added} added${r.merged ? `, ${r.merged} merged with what you logged` : ''}${r.same ? `, ${r.same} already here` : ''}` : '', n ? `${n} night${n === 1 ? '' : 's'} of sleep updated` : (nights.length ? 'Sleep already up to date' : '')].filter(Boolean).join(' · '));
        }, 'Importing…');
      });
      if (files?.length) run(files);
    } });
  return s;
}
