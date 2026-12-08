// "Put it on your home screen": install steps for iPhone and Android, an Install button where the
// browser offers one, and the link to open on a phone when you're on a computer.
import * as store from '../store.js';
import { html, icon, toast } from '../ui.js';

let deferred = null;
if (typeof window !== 'undefined') {
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; document.querySelectorAll('[data-install=prompt]').forEach((b) => { b.hidden = false; }); });
  addEventListener('appinstalled', () => { deferred = null; document.querySelectorAll('.install-card').forEach((c) => c.remove()); });
}

export const installed = () => typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || navigator.standalone === true);
export function platform() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'desktop';
}
const appUrl = () => `${location.origin}${location.pathname}`;

const STEPS = {
  ios: html`<b>iPhone:</b> open the link in <b>Safari</b>, tap <b>Share</b> ${icon('upload', 14)}, then <b>Add to Home Screen</b>.`,
  android: html`<b>Android:</b> open the link in <b>Chrome</b>, tap <b>⋮</b>, then <b>Install app</b> (or <b>Add to Home screen</b>).`,
};

// dismissible: a small card on Today that can be hidden for good.
export function installCard({ dismissible = false } = {}) {
  if (installed()) return '';
  if (dismissible && store.local('installDismissed')) return '';
  const pf = platform();
  const order = pf === 'android' ? ['android', 'ios'] : ['ios', 'android'];
  return html`<div class="card install-card">
    <div class="row" style="align-items:flex-start">${icon('download', 20)}<div class="grow"><b>${pf === 'desktop' ? 'Use it on your phone' : 'Put it on your home screen'}</b>
      <p class="small muted" style="margin:2px 0 8px">${pf === 'desktop' ? 'It works best installed on your phone: full screen, offline, one tap away.' : 'Opens full screen like an app and works offline.'}</p>
      ${pf === 'desktop' ? html`<div class="row wrap" style="margin-bottom:8px"><code class="small" style="word-break:break-all">${appUrl()}</code><button class="btn sm ghost" data-install="copy" type="button">${icon('copy', 14)} Copy link</button></div>` : ''}
      <ul class="small install-steps">${order.map((k) => html`<li class="${k === pf ? 'on' : ''}">${STEPS[k]}</li>`)}</ul>
      ${pf === 'ios' && /CriOS|FxiOS|EdgiOS/.test(navigator.userAgent) ? html`<p class="small" style="margin:6px 0 0">You’re in another browser: Safari is the surest way to install it.</p>` : ''}
      <div class="row wrap" style="margin-top:8px"><button class="btn sm primary" data-install="prompt" type="button" ${deferred ? '' : 'hidden'}>${icon('download', 16)} Install now</button>
        ${dismissible ? html`<button class="btn sm ghost" data-install="dismiss" type="button">Not now</button>` : ''}</div></div></div></div>`;
}

export async function installClick(e) {
  const b = e.target.closest('[data-install]');
  if (!b) return false;
  if (b.dataset.install === 'copy') { try { await navigator.clipboard.writeText(appUrl()); toast('Link copied: send it to your phone'); } catch { toast(appUrl()); } }
  if (b.dataset.install === 'prompt' && deferred) { deferred.prompt(); const r = await deferred.userChoice.catch(() => null); deferred = null; b.hidden = true; if (r?.outcome === 'accepted') toast('Installed'); }
  if (b.dataset.install === 'dismiss') { store.setLocal('installDismissed', true); b.closest('.install-card')?.remove(); }
  return true;
}
