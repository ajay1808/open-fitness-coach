// Settings → Account: who's signed in, add a device (a password-sealed link), change password,
// sign out, remove this profile from the device.
import * as account from '../account.js';
import * as sync from '../sync.js';
import { html, icon, toast, busy, sheet, confirmSheet, $ } from '../ui.js';

export function accountCard() {
  const id = account.currentUser();
  if (!id) return html`<p class="small muted" style="margin:0">This browser can’t encrypt data, so there’s no sign-in here.</p>`;
  const others = account.accounts().filter((a) => a.userId !== id);
  return html`<div class="stack">
    <div class="row"><span class="pill good">${icon('lock', 12)} Encrypted</span><div class="grow small">Signed in as <b>${id}</b>. Your data on this device is encrypted with your password.${others.length ? ` Also on this device: ${others.map((a) => a.userId).join(', ')}.` : ''}</div></div>
    <div class="row wrap">
      <button class="btn sm primary" data-acc="link" type="button">${icon('phone', 16)} Add a device</button>
      <button class="btn sm" data-acc="password" type="button">Change password</button>
      <button class="btn sm ghost" data-acc="signout" type="button">Sign out</button>
    </div>
    <p class="small muted" style="margin:0">On another device, sign in with the same user ID and password. <b>Add a device</b> makes a link that brings your sync connection and AI key across; your log follows through sync. No sync? Use a backup file (Backups below).</p>
  </div>`;
}

function passwordSheet({ title, fields, ok, onOk }) {
  const s = sheet({ title,
    body: html`<form class="stack" id="acc-f">${fields.map(([name, label, auto]) => html`<label class="field">${label}<input type="password" name="${name}" autocomplete="${auto}" required></label>`)}
      <p class="small" id="acc-err" role="alert" style="color:var(--bad);margin:0" hidden></p><div id="acc-out"></div></form>`,
    footer: html`<button class="btn ghost" data-close type="button">Cancel</button><button class="btn primary" data-ok type="button">${ok}</button>`,
    onMount: (el) => {
      const f = $('#acc-f', el), err = $('#acc-err', el), btn = $('[data-ok]', el);
      const go = () => busy(btn, async () => { err.hidden = true; try { await onOk(f, el, s); } catch (e) { err.textContent = e.message; err.hidden = false; } }, 'Working…');
      btn.onclick = go;
      f.onsubmit = (e) => { e.preventDefault(); go(); };
      f.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
    } });
  return s;
}

export async function accountClick(e) {
  const b = e.target.closest('[data-acc]');
  if (!b) return false;
  const act = b.dataset.acc;
  if (act === 'link') {
    if (!sync.config()?.token) {
      sheet({ title: 'Add a device', body: html`<div class="stack small"><p style="margin:0">Two ways to bring your data to another phone or computer:</p>
        <ol style="padding-left:18px;margin:0"><li><b>Sync (stays up to date):</b> set up <a href="#/settings?s=sync" data-close>phone + laptop sync</a> once, then come back here for a link.</li>
        <li><b>A backup file (one-off copy):</b> in <a href="#/settings?s=data" data-close>Backups</a>, save a backup and send it to the other device (AirDrop, Files, Drive). There, create your profile with the same password and choose Restore a backup.</li></ol></div>`,
        footer: html`<button class="btn primary" data-close type="button">OK</button>` });
      return true;
    }
    passwordSheet({ title: 'Add a device', ok: 'Make the link', fields: [['password', 'Your password', 'current-password']],
      onOk: async (f, el) => {
        const url = await account.makeLink(f.password.value);
        f.password.value = '';
        $('#acc-out', el).innerHTML = String(html`<div class="stack small">
          <p style="margin:0"><b>Send this link to yourself only</b> (AirDrop, or a note or message to yourself), and open it on the new device. It asks for your password there. It carries your sync connection and AI key, sealed with your password.</p>
          <textarea readonly rows="3" style="width:100%;font-size:12px" aria-label="Device link">${url}</textarea>
          <div class="row wrap"><button class="btn sm" data-copy type="button">${icon('copy', 14)} Copy</button>${navigator.share ? html`<button class="btn sm" data-share type="button">${icon('upload', 14)} Share</button>` : ''}</div></div>`);
        $('[data-copy]', el).onclick = async () => { try { await navigator.clipboard.writeText(url); toast('Copied'); } catch { toast('Select the link and copy it'); } };
        const sh = $('[data-share]', el); if (sh) sh.onclick = () => navigator.share({ title: 'Open Fitness Coach: set up this device', url }).catch(() => {});
        el.querySelector('[data-ok]').hidden = true;
      } });
    return true;
  }
  if (act === 'password') {
    passwordSheet({ title: 'Change password', ok: 'Change', fields: [['old', 'Current password', 'current-password'], ['next', 'New password', 'new-password'], ['again', 'New password again', 'new-password']],
      onOk: async (f, el, s) => {
        if (f.next.value !== f.again.value) throw new Error('The new passwords don’t match.');
        await account.changePassword(f.old.value, f.next.value);
        s.close(); toast('Password changed. Use the new one on your other devices too.');
      } });
    return true;
  }
  if (act === 'signout') {
    if (await confirmSheet('Sign out on this device? Your data stays here, encrypted, until you sign in again with your password.', { ok: 'Sign out', title: 'Sign out?' })) (await import('../views/gate.js')).signOut();
    return true;
  }
  return false;
}

// "Erase": removes this person's profile and data from this device.
export async function eraseMine() {
  await account.removeFromDevice();
  location.hash = '#/today';
  location.reload();
}
