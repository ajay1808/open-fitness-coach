// The language picker (Settings → Appearance, and the sign-in screen).
import * as i18n from '../i18n.js';
import { html, icon } from '../ui.js';

export const langField = ({ compact = false } = {}) => html`<label class="${compact ? 'row small lang-pick' : 'field'}">${compact ? icon('globe', 16) : html`<span>Language</span>`}
  <select data-lang aria-label="Language">${i18n.LANGS.map(([c, l]) => html`<option value="${c}" ${c === i18n.current() ? 'selected' : ''}>${l}</option>`)}</select></label>
  ${compact ? '' : html`<p class="small muted" style="margin:4px 0 0">Spanish is new: the main screens are translated; food, exercise and condition names stay in English for now. Your AI coach answers in the language you pick.</p>`}`;

// Reloads so every date, chart and screen comes back in the new language.
export async function langChange(e) {
  const t = e.target.closest?.('[data-lang]');
  if (!t) return false;
  await i18n.use(t.value);
  location.reload();
  return true;
}
