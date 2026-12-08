// Settings → Backups: backups to iCloud Drive / Google Drive / a folder / a file, restore, and an
// optional passphrase. Plus the Today reminder when nothing has been backed up for a while.
import { LOCALE } from '../lib/dates.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import * as bk from './backup.js';
import { guessPhone } from '../data/devices.js';
import { html } from '../lib/html.js';
import { icon, toast, busy, sheet, confirmSheet, download, $ } from '../ui.js';

const ago = (iso) => {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
};
const when = (iso) => new Date(iso).toLocaleString(LOCALE, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const canShareFiles = () => { try { return !!navigator.canShare?.({ files: [new File(['{}'], 'x.json', { type: 'application/json' })] }); } catch { return false; } };

let folderState = null; // 'granted' | 'prompt' | null, filled in after render

export function backupCard() {
  const last = bk.lastBackup();
  const phone = guessPhone();
  const share = canShareFiles();
  const h = bk.folder();
  const key = bk.backupKey();
  const synced = !!sync.config()?.token;
  return html`<div class="stack" id="bk">
    <p class="small muted" style="margin:0">Your data lives in this browser${synced ? ' and in your private GitHub repository' : ''}. Keep a backup somewhere you control: if the phone is lost or the browser clears its storage, you can restore everything.</p>
    <div class="row bk-status ${last ? '' : 'warn'}">${icon(last ? 'check' : 'alert', 18)}<span class="small">${last ? html`Last backup ${ago(last.at)} (${when(last.at)}) to <b>${last.where}</b>.` : 'No backup from this device yet.'}</span></div>

    ${share ? html`<div class="bk-opt"><div class="bk-h">${icon('upload', 18)}<b>${phone === 'iphone' ? 'iCloud Drive or Files' : phone === 'android' ? 'Google Drive or Files' : 'Save with the share sheet'}</b></div>
      <p class="small muted">${phone === 'iphone' ? html`In the share sheet, tap <b>Save to Files</b>, then pick <b>iCloud Drive</b>.` : phone === 'android' ? html`In the share sheet, pick <b>Drive</b> (saves to Google Drive) or <b>Files</b>.` : 'Pick where to save it.'}</p>
      <button class="btn sm teal" data-bk="share" type="button" style="justify-self:start">${icon('upload', 16)} Save a backup…</button></div>` : ''}

    ${bk.folderSupported() ? html`<div class="bk-opt"><div class="bk-h">${icon('download', 18)}<b>Backup folder on this computer</b></div>
      ${h ? html`<p class="small muted">Saving to <b>${h.name}</b> once a day while the app is open, keeping the newest ${bk.KEEP} backups (older ones it made are removed).</p>
        <p class="small" id="bk-perm" hidden>${icon('alert', 14)} The browser needs your OK again to use this folder.</p>
        <div class="row wrap"><button class="btn sm teal" data-bk="folder-now" type="button">${icon('refresh', 16)} Back up now</button><button class="btn sm ghost" data-bk="folder-pick" type="button">Change folder</button><button class="btn sm ghost" data-bk="folder-off" type="button">Stop</button></div>`
      : html`<p class="small muted">Pick a folder inside <b>iCloud Drive</b> or <b>Google Drive</b> (with Google Drive for desktop installed) and every backup reaches the cloud on its own. The browser asks for permission to that one folder.</p>
        <button class="btn sm teal" data-bk="folder-pick" type="button" style="justify-self:start">${icon('download', 16)} Choose a backup folder…</button>`}</div>` : ''}

    ${bk.driveEnabled() ? html`<div class="bk-opt"><div class="bk-h">${icon('upload', 18)}<b>Google Drive</b></div>
      <p class="small muted">Saves to the folder “${bk.DRIVE_FOLDER}” in your Drive. The app can only see files it created there, nothing else in your Drive. Google asks you to sign in each session.</p>
      <div class="row wrap"><button class="btn sm teal" data-bk="drive-now" type="button">${icon('upload', 16)} Back up to Google Drive</button><button class="btn sm ghost" data-bk="drive-restore" type="button">Restore from Drive</button>${store.local('driveLinked') ? html`<button class="btn sm ghost" data-bk="drive-off" type="button">Disconnect</button>` : ''}</div></div>` : ''}

    <div class="row wrap"><button class="btn sm" data-bk="download" type="button">${icon('download', 16)} Download a backup file</button>
      <label class="btn sm">${icon('upload', 16)} Restore from a file<input type="file" id="bk-file" accept="application/json,.json" hidden></label></div>

    <div class="bk-opt"><div class="bk-h">${icon('lock', 18)}<b>Passphrase</b>${key ? html`<span class="pill good">On</span>` : ''}</div>
      ${key ? html`<p class="small muted">Backups made on this device are encrypted (AES-256). To restore one, you’ll need the passphrase. Set ${when(key.setAt)}.</p>
        <div class="row wrap"><button class="btn sm ghost" data-bk="pass-set" type="button">Change passphrase</button><button class="btn sm ghost" data-bk="pass-off" type="button">Turn off</button></div>`
      : html`<p class="small muted">Optional, and a good idea for cloud drives: encrypt backups so only someone with the passphrase can read them.</p>
        <button class="btn sm ghost" data-bk="pass-set" type="button" style="justify-self:start">${icon('lock', 16)} Set a passphrase</button>`}</div>

    <details class="gmore"><summary>What’s in a backup</summary><p class="small">Everything you’ve logged and set up: profile, goals, plans, workouts, routes, meals, check-ins, races and coach chats. <b>Not included:</b> your Claude API key, sync token, intervals.icu key and passphrase, which stay on each device. Restoring merges with what’s here: for each item the newer version wins, so nothing newer is lost.</p></details>
  </div>`;
}

// After the card is in the page: check whether the folder still has permission (no prompt).
export async function backupMounted(root) {
  const h = bk.folder();
  const el = $('#bk-perm', root);
  if (!h || !el) return;
  folderState = (await bk.folderAllowed(h).catch(() => false)) ? 'granted' : 'prompt';
  el.hidden = folderState === 'granted';
  if (folderState !== 'granted') { const b = $('[data-bk=folder-now]', root); if (b) b.lastChild.textContent = ' Allow and back up'; }
}

function passphraseSheet({ title, confirm }) {
  return new Promise((resolve) => {
    let done = false;
    const s = sheet({ title,
      body: html`<form class="stack" id="pp" autocomplete="off">
        <label class="field">Passphrase<input type="password" name="p1" autocomplete="new-password" autofocus required minlength="${confirm ? 8 : 1}"></label>
        ${confirm ? html`<label class="field">Type it again<input type="password" name="p2" autocomplete="new-password" required></label>` : ''}
        <p class="small" id="pp-err" role="alert" style="color:var(--bad);margin:0" hidden></p>
        ${confirm ? html`<p class="small muted" style="margin:0">Use 8 or more characters; a few random words work well. <b>If you forget it, encrypted backups can’t be opened by anyone.</b> Write it down somewhere safe.</p>` : ''}</form>`,
      footer: html`<button class="btn ghost" data-close type="button">Cancel</button><button class="btn primary" data-ok type="button">${confirm ? 'Save passphrase' : 'Unlock'}</button>`,
      onMount: (el) => {
        const ok = () => {
          const f = $('#pp', el), p1 = f.p1.value, err = $('#pp-err', el);
          const fail = (m, input) => { err.textContent = m; err.hidden = false; err.scrollIntoView({ block: 'nearest' }); input.focus(); };
          if (confirm && p1.length < 8) return fail('Use at least 8 characters.', f.p1);
          if (confirm && p1 !== f.p2.value) return fail('The two don’t match.', f.p2);
          if (!p1) return fail('Enter the passphrase.', f.p1);
          done = true; s.close(); resolve(p1);
        };
        $('[data-ok]', el).onclick = ok;
        $('#pp', el).onsubmit = (e) => { e.preventDefault(); ok(); };
        $('#pp', el).onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); ok(); } }; // two fields: no implicit submit
      },
      onClose: () => { if (!done) resolve(null); } });
  });
}

async function restoreText(text, label) {
  const j = await bk.readBackup(text, () => passphraseSheet({ title: 'Encrypted backup' }));
  if (!j) return;
  const at = j.exportedAt ? new Date(j.exportedAt).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric', year: 'numeric' }) : 'an unknown date';
  if (!(await confirmSheet(`${label} is from ${at} and has ${j.records.length} items. Restoring merges it with what’s on this device: for each item the newer version wins, so nothing newer is lost.`, { ok: 'Restore', title: 'Restore this backup?' }))) return;
  const n = await bk.restore(j);
  toast(n ? `Restored ${n} item${n === 1 ? '' : 's'}` : 'Nothing to restore: this device already has everything in it');
}

const redraw = () => { const el = document.getElementById('bk'); if (el) { el.outerHTML = String(backupCard()); backupMounted(document); } };

// Views call these; they return true when they handled the event.
export async function backupChange(e) {
  if (e.target.id !== 'bk-file') return false;
  const f = e.target.files[0];
  e.target.value = '';
  if (f) await restoreText(await f.text(), 'This backup').catch((err) => toast(err.message));
  return true;
}

export async function backupClick(e) {
  const b = e.target.closest('[data-bk]');
  if (!b) return false;
  const act = b.dataset.bk;
  try {
    if (act === 'download') {
      const x = await bk.makeBackup();
      download(x.name, x.text);
      bk.markDownloaded();
      toast(`Saved ${x.name}${x.encrypted ? ' (encrypted)' : ''}`);
    }
    if (act === 'share') {
      const x = await bk.makeBackup();
      const where = guessPhone() === 'iphone' ? 'Files / iCloud Drive' : guessPhone() === 'android' ? 'Drive / Files' : 'the share sheet';
      const go = async () => {
        try { await navigator.share({ files: [x.file], title: 'Open Fitness Coach backup' }); bk.markShared(where); toast('Backup saved'); redraw(); }
        catch (err) {
          if (err.name === 'AbortError') return;
          if (err.name === 'NotAllowedError') { toast('Backup ready', { action: 'Save it', onAction: go, ms: 10000 }); return; } // the tap expired while encrypting
          throw err;
        }
      };
      await go();
      return true;
    }
    if (act === 'folder-pick') {
      let h;
      try { h = await bk.pickFolder(); } catch (err) { if (err.name === 'AbortError') return true; throw err; }
      await busy(b, async () => { await bk.backupToFolder(h); toast(`Backing up to ${h.name}`); }, 'Saving…');
    }
    if (act === 'folder-now') {
      const h = bk.folder();
      if (!(await bk.folderAllowed(h, true))) { toast('The browser didn’t allow the folder. Choose it again.'); return true; }
      await busy(b, async () => { const x = await bk.backupToFolder(h); toast(`Saved ${x.name}`); }, 'Saving…');
    }
    if (act === 'folder-off') { await bk.forgetFolder(); toast('Stopped. Backups already in the folder stay there.'); }
    if (act === 'drive-now') await busy(b, async () => { const x = await bk.backupToDrive(); toast(`Saved ${x.name} to Google Drive`); }, 'Uploading…');
    if (act === 'drive-restore') {
      const files = await bk.driveList();
      if (!files.length) { toast('No backups in Google Drive yet'); return true; }
      const s = sheet({ title: 'Restore from Google Drive',
        body: html`<div class="list">${files.slice(0, 30).map((f) => html`<button class="li" type="button" data-id="${f.id}" data-name="${f.name}"><div class="grow"><div class="t">${when(f.createdTime)}</div><div class="s">${f.name}${f.size ? ` · ${Math.round(f.size / 1024)} KB` : ''}</div></div>${icon('right', 16)}</button>`)}</div>`,
        onMount: (el) => el.addEventListener('click', async (ev) => {
          const it = ev.target.closest('[data-id]'); if (!it) return;
          s.close();
          await restoreText(await bk.driveDownload(it.dataset.id), 'The backup').catch((err) => toast(err.message));
        }) });
      return true;
    }
    if (act === 'drive-off') { bk.driveDisconnect(); toast('Disconnected from Google Drive. Backups there stay.'); }
    if (act === 'pass-set') {
      const p = await passphraseSheet({ title: bk.backupKey() ? 'Change passphrase' : 'Set a passphrase', confirm: true });
      if (!p) return true;
      await bk.setPassphrase(p);
      toast('Passphrase set. New backups from this device are encrypted.');
    }
    if (act === 'pass-off') {
      if (!(await confirmSheet('New backups will be readable by anyone who gets the file. Backups already encrypted still need the passphrase.', { ok: 'Turn off', title: 'Stop encrypting backups?' }))) return true;
      await bk.setPassphrase(null);
      toast('Passphrase turned off');
    }
  } catch (err) { toast(err.message || String(err)); }
  redraw();
  return true;
}

// ---------- Today reminder ----------
const LOGGED = new Set(['meal', 'workout', 'metric', 'food', 'pantry', 'route', 'event']);
export function backupNudge() {
  if (sync.config()?.token) return ''; // the private repository is the backup
  if ((store.local('backupNudgeUntil') || '') > new Date().toISOString()) return '';
  // Only what the user logged counts: a fresh plan has nothing worth losing yet.
  if (store.allRaw().filter((r) => !r.deleted && LOGGED.has(r.kind)).length < 10) return '';
  const last = bk.lastBackup();
  if (last && Date.now() - Date.parse(last.at) < 7 * 864e5) return '';
  return html`<div class="card nudge" style="margin-top:12px"><div class="row" style="align-items:flex-start">${icon('download', 20)}<div class="grow"><b>Back up your data</b>
    <div class="small muted">${last ? `Last backup ${ago(last.at)}.` : 'Your log lives only in this browser so far.'} ${guessPhone() === 'iphone' ? 'Save a copy to iCloud Drive in two taps.' : guessPhone() === 'android' ? 'Save a copy to Google Drive in two taps.' : 'Save a copy to a folder or cloud drive.'}</div>
    <div class="row" style="margin-top:8px"><a class="btn sm teal" href="#/settings?s=data">Back up ${icon('right', 14)}</a><button class="btn sm ghost" data-act="backup-later" type="button">Later</button></div></div></div></div>`;
}
export function snoozeBackupNudge() { store.setLocal('backupNudgeUntil', new Date(Date.now() + 7 * 864e5).toISOString()); }
