// The door: create a profile (user ID + password), sign in, or set up this device from a link.
// Runs before the app, because each person's data is encrypted until they sign in.
import { langField, langChange } from '../flows/lang-ui.js';
import * as store from '../store.js';
import * as account from '../account.js';
import { html, icon, toast, busy, $, sheet, confirmSheet } from '../ui.js';
import { installCard, installClick } from '../flows/install.js';

const linkParam = () => (location.hash.match(/^#\/link\?d=([A-Za-z0-9_-]+)/) || [])[1] || null;

const pwField = (name, label, auto) => html`<label class="field">${label}<input type="password" name="${name}" autocomplete="${auto}" required minlength="${account.MIN_PASSWORD}"></label>`;
const stay = html`<label class="row small" style="cursor:pointer"><input type="checkbox" name="stay" checked> Stay signed in on this device</label>`;

function createForm({ legacy, presetId = '' }) {
  return html`<form class="card stack" id="g-create" autocomplete="on">
    <h3 style="margin:0">${legacy ? 'Protect your data' : 'Create your profile'}</h3>
    <p class="small muted" style="margin:0">${legacy ? 'Your log is still here. Pick a user ID and password: from now on your data on this device is encrypted with it.' : 'No email and no account on a server: your user ID and password stay on your devices and encrypt your data.'}</p>
    <label class="field">User ID<input name="userId" value="${presetId}" autocomplete="username" autocapitalize="off" spellcheck="false" required placeholder="e.g. sam.runs"></label>
    ${pwField('password', 'Password', 'new-password')}${pwField('again', 'Password again', 'new-password')}
    ${stay}
    <p class="small" style="margin:0">${icon('alert', 14)} Write the password down. Nobody can reset it, us included; that’s what keeps your data private. Use the same user ID and password on your other devices.</p>
    <p class="small" id="g-err" role="alert" style="color:var(--bad);margin:0" hidden></p>
    <button class="btn primary block" type="submit">${legacy ? 'Protect my data' : 'Create profile'} ${icon('right', 18)}</button>
    ${legacy ? html`<div class="row wrap small" style="justify-content:center"><span class="muted">Only a test, or your data is in sync or a backup?</span><button class="btn ghost sm" data-g="fresh" type="button">Start fresh instead</button></div>` : ''}
  </form>`;
}

function signInForm() {
  const list = account.accounts();
  const last = store.local('lastUser');
  return html`<form class="card stack" id="g-signin" autocomplete="on">
    <h3 style="margin:0">Welcome back</h3>
    ${list.length > 1 ? html`<div class="chips">${list.map((a) => html`<label class="chip"><input type="radio" name="pick" value="${a.userId}" ${a.userId === (last || list[0].userId) ? 'checked' : ''}>${a.userId}</label>`)}</div>` : ''}
    <label class="field">User ID<input name="userId" value="${last || list[0]?.userId || ''}" autocomplete="username" autocapitalize="off" spellcheck="false" required></label>
    ${pwField('password', 'Password', 'current-password')}
    ${stay}
    <p class="small" id="g-err" role="alert" style="color:var(--bad);margin:0" hidden></p>
    <button class="btn primary block" type="submit">Sign in ${icon('right', 18)}</button>
    <div class="row wrap small"><button class="btn ghost sm" data-g="new" type="button">${icon('plus', 14)} Add another person</button><button class="btn ghost sm" data-g="forgot" type="button">Forgot password?</button></div>
  </form>`;
}

function linkForm(j) {
  const existing = account.find(j.u);
  return html`<form class="card stack" id="g-link">
    <h3 style="margin:0">Set up this device</h3>
    <p class="small muted" style="margin:0">This link connects this device to <b>${j.u}</b>’s data (sync and AI coach). Enter the same password you use on your other device.</p>
    <input type="hidden" name="userId" value="${j.u}">
    <label class="field">User ID<input value="${j.u}" disabled></label>
    ${pwField('password', 'Password', 'current-password')}
    ${stay}
    <p class="small" id="g-err" role="alert" style="color:var(--bad);margin:0" hidden></p>
    <p class="small" id="g-progress" aria-live="polite" style="margin:0"></p>
    <button class="btn primary block" type="submit">${existing ? 'Sign in and connect' : 'Unlock and connect'} ${icon('right', 18)}</button>
  </form>`;
}

const otherDevice = html`<details class="card flat"><summary><b>Already use it on another device?</b></summary><ol class="small" style="padding-left:18px;margin:8px 0 0">
  <li><b>With sync:</b> on your other device open <b>Settings → Account → Add a device</b>, and open that link here. Everything comes across.</li>
  <li><b>With a backup file:</b> create your profile here with the same password, then choose <b>Restore a backup</b>.</li></ol></details>`;

function screen(mode, opts = {}) {
  return html`<div class="gate">
    <div class="hero" style="margin-top:12px"><div class="kicker">Open Fitness Coach</div><h1 style="margin:6px 0 4px">Your coach for training, food and recovery</h1>
      <p style="margin:0;opacity:.95">Free and private: your data stays on your devices.</p></div>
    <div class="stack" style="margin-top:14px">
      ${mode === 'link' ? linkForm(opts.link) : mode === 'signin' ? signInForm() : createForm(opts)}
      ${mode === 'create' && !opts.legacy && !account.accounts().length ? otherDevice : ''}
      ${mode === 'create' && account.accounts().length ? html`<button class="btn ghost" data-g="back" type="button">${icon('left', 16)} Back to sign in</button>` : ''}
      ${installCard()}
      <div style="justify-self:center">${langField({ compact: true })}</div>
    </div></div>`;
}

const showErr = (root, m) => { const el = $('#g-err', root); el.textContent = m; el.hidden = false; el.scrollIntoView({ block: 'nearest' }); };

// Resolves once a person's store is open. Returns { linked } when set up from a link.
export async function run() {
  if (typeof indexedDB === 'undefined' || !window.crypto?.subtle) { await store.init(); return {}; } // no way to encrypt here: plain, as before
  const d = linkParam();
  if (!d && await account.resume()) return {};
  let legacy = account.accounts().length ? null : await store.readLegacy().catch(() => null);
  const root = $('#view');
  $('#nav').hidden = true;
  const link = d ? account.peekLink(d) : null;
  let mode = link ? 'link' : account.accounts().length ? 'signin' : 'create';
  return new Promise((resolve) => {
    const draw = () => { root.innerHTML = String(screen(mode, { legacy, link })); };
    draw();
    root.onclick = async (e) => {
      if (await installClick(e)) return;
      const b = e.target.closest('[data-g]'); if (!b) return;
      if (b.dataset.g === 'new') { mode = 'create'; draw(); }
      if (b.dataset.g === 'back') { mode = 'signin'; draw(); }
      if (b.dataset.g === 'fresh') {
        if (await confirmSheet('Delete what’s already in this browser and start with an empty profile? Choose this if it was only a test, or if your real data is in sync or a backup you can bring back. It can’t be undone.', { ok: 'Delete and start fresh', danger: true, title: 'Start fresh?' })) {
          await store.dropLegacy(); legacy = null; draw(); toast('Cleared. Create your profile.');
        }
      }
      if (b.dataset.g === 'forgot') {
        sheet({ title: 'Forgot your password?', body: html`<div class="stack small"><p style="margin:0">Your password is the only key to the data on this device, so it can’t be reset. If you can’t remember it:</p>
          <ol style="padding-left:18px;margin:0"><li>Tap <b>Add another person</b> and make a new profile.</li><li>Bring your data back with <b>Restore a backup</b> (an encrypted backup needs the password it was made with) or by connecting <b>sync</b>.</li><li>When everything is back, remove the old profile in Settings → Account.</li></ol></div>`,
          footer: html`<button class="btn primary" data-close type="button">OK</button>` });
      }
    };
    root.onchange = (e) => { if (e.target.matches?.('[data-lang]')) { langChange(e); return; } if (e.target.name === 'pick') { const f = $('#g-signin', root); f.userId.value = e.target.value; f.password.focus(); } };
    root.onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target, btn = f.querySelector('button[type=submit]');
      const v = { userId: f.userId.value, password: f.password.value, stay: f.stay.checked };
      await busy(btn, async () => {
        try {
          if (f.id === 'g-create') {
            const err = account.checkNew(v.userId, v.password, f.again.value);
            if (err) return showErr(root, err);
            await account.create({ ...v, legacy });
            toast(legacy ? 'Done: your data is now encrypted on this device' : `Welcome, ${account.currentUser()}`);
            resolve({});
          } else if (f.id === 'g-signin') {
            await account.signIn(v);
            resolve({});
          } else if (f.id === 'g-link') {
            const payload = await account.openLink(d, v.password);
            if (account.find(v.userId)) await account.signIn(v);
            else await account.create({ ...v });
            account.applyLink(payload);
            $('#g-progress', root).textContent = 'Connected. Bringing in your data…';
            const sync = await import('../sync.js');
            await sync.syncNow({ reason: 'link' }).catch(() => {});
            history.replaceState(null, '', `${location.pathname}#/today`);
            const st = sync.getStatus();
            toast(st.state === 'error' ? `Signed in, but sync failed (${(st.message.match(/GitHub \d+/) || [st.message.slice(0, 60)])[0]}). Check Settings → Sync on both devices.` : 'This device is set up and your data is here');
            resolve({ linked: true });
          }
        } catch (err) { showErr(root, err.message); }
      }, f.id === 'g-create' ? 'Encrypting…' : 'Unlocking…');
    };
  });
}

// Sign out: drop the remembered key and go back to the door.
export async function signOut() {
  await account.signOut();
  location.hash = '#/today';
  location.reload();
}
