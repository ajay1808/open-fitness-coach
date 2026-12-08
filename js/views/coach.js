// Coach: chat with the AI coach team (Claude, OpenAI or Gemini). The lead coach hands jobs to
// specialists who change the plan, log food and workouts, and look after recovery, each with its own
// tools. Shows who did what, the cost of every reply and this month's AI spend.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today } from '../lib/dates.js';
import { DISCLAIMER_SHORT } from '../data/legal.js';
import { html, icon, usd, $, toast, esc } from '../ui.js';

export const title = 'Coach';
export const live = false; // manages its own DOM while a reply streams in

// Starter questions, fitted to the user's own goals rather than one example person.
function prompts() {
  const p = app.profile() || {};
  const race = app.goalRace();
  const runs = (p.schedule?.runDays || []).length > 0;
  return [
    'How am I doing this week? Be honest.',
    'I’m travelling for 3 days next month: replan around it',
    runs ? 'I missed my long run this weekend. What now?' : 'I missed two workouts this week. What now?',
    `What should I eat for dinner to hit my ${p.bodyGoal === 'gain' ? 'protein and calories' : 'protein and fiber'}?`,
    race ? `Is my ${race.name} goal realistic?` : runs ? 'Should I pick a race to aim for?' : 'What should I focus on next month?',
    'Something hurts a bit after training. What should I do?',
  ];
}
const TOOL_TEXT = {
  get_data: (i) => `Looked at your ${i.what}`,
  add_life_event: (i) => `Added “${i.title}” (${i.start} → ${i.end}) and rebuilt the plan`,
  edit_session: (i) => `${i.action === 'skip' ? 'Skipped' : i.action === 'move' ? `Moved to ${i.toDate}` : 'Changed'} the ${i.sessionType} session on ${i.date}`,
  upsert_race: (i) => `Saved race: ${i.name} (${i.date}, ${i.priority})`,
  log_meal: (i) => `Logged ${i.slot}: ${i.description}`,
  log_workout: (i) => `Logged workout: ${i.title}`,
  set_targets: (i) => `Set targets: ${i.kcalMin}–${i.kcalMax} kcal, ${i.proteinMin}–${i.proteinMax} g protein`,
  save_coach_note: () => 'Saved a note to your Today feed',
  set_week: (i) => `Set your week: runs ${days(i.runDays)}${i.longRunDay >= 0 ? `, long run ${days([i.longRunDay])}` : ''}, strength ${days(i.strengthDays)}`,
  log_checkin: () => 'Logged your check-in',
  meal_ideas: (i) => `Looked at meal ideas for ${i.date}`,
  search_races: (i) => `Searched for races near ${i.location}`,
};
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const days = (ds = []) => (ds.length ? ds.map((d) => DOW[d]).join(', ') : 'none');

const thread = () => store.getMeta('chat', []);
const saveThread = (t) => store.setMeta('chat', t.slice(-60));

function bubble(m) {
  if (m.role === 'user') return html`<div class="bubble me" translate="no">${m.text}</div>`;
  if (m.role === 'tool') return html`<div class="bubble tool">${icon(m.error ? 'alert' : m.member ? 'sparkles' : 'check', 14)} ${m.text}</div>`;
  return html`<div class="bubble ai"><span translate="no">${m.text}</span>${m.cost != null ? html`<div class="small muted" style="margin-top:6px">${usd(m.cost)}${m.model ? ` · ${m.model.replace('claude-', '').replace(/-/g, ' ')}` : ''}</div>` : ''}</div>`;
}

function spendLine() {
  const s = ai.spend();
  return html`${icon('dollar', 14)} AI spend: <b>${usd(s.today)}</b> today · <b>${usd(s.month)}</b> this month${s.budget ? html` of ${usd(s.budget)} budget` : ''} · <a href="#/settings?s=ai">details</a>`;
}

// "About $2–5 a month" for typical use with each company's recommended models.
function costLine() {
  try {
    const v = ['anthropic', 'openai', 'gemini'].map((id) => { const pr = ai.PROVIDERS[id].prefer; return ai.estimateMonthly({ main: pr.main[0], quick: pr.quick[0] }, 'typical'); })
      .filter((e) => !e.missing.length).map((e) => e.usd);
    if (!v.length) return '';
    const lo = Math.max(1, Math.floor(Math.min(...v))), hi = Math.ceil(Math.max(...v));
    return html`<p class="small" style="margin:0 0 6px"><b>Typical use costs about $${lo}–$${hi} a month</b>, depending on the company and model, and Gemini has a free tier. You see the estimate for each before you choose.</p>`;
  } catch { return ''; }
}

export function render() {
  const t = thread();
  if (!ai.hasKey()) return html`
    <div class="row" style="margin:8px 0 10px"><h1 class="grow">Coach</h1></div>
    <div class="card"><h3>Your AI coach team</h3>
      <p style="margin-top:8px">Paste a key from <b>Claude</b>, <b>OpenAI</b> or <b>Gemini</b>. Then just talk: “I’m skiing Jan 15–17”, “had a burrito bowl for lunch”, “my knee hurts”. A lead coach hands each job to a specialist (training planner, nutritionist, logger, recovery, race scout) who changes your plan or log for you. You pay the AI company per use; the app shows every cent.</p>
      ${costLine()}
      <p class="small muted">Free alternative: sync to a private GitHub repo and talk to Claude Code there; it edits the same data.</p>
      <a class="btn primary" href="#/settings?s=ai">${icon('sparkles', 18)} Add an AI key</a></div>
    <p class="small muted" style="margin-top:12px">Everything else in the app (plans, feedback, weather, shopping) works without AI.</p>
    <p class="disclaimer">${DISCLAIMER_SHORT}</p>`;
  return html`
    <div class="row" style="margin:8px 0 4px"><h1 class="grow">Coach</h1>${t.length ? html`<button class="btn ghost sm" data-act="clear" type="button">New chat</button>` : ''}</div>
    <div class="small muted" id="spend">${spendLine()}</div>
    <div class="chat" id="chat" style="margin-top:12px">
      ${t.length ? t.map(bubble) : html`<div class="card flat"><b>Tell me what’s going on.</b><p class="small muted" style="margin:6px 0 10px">I can see your plan, food, workouts and check-ins, and I can change the plan for you.</p>
        <div class="chips">${prompts().map((p) => html`<button class="chip" data-prompt="${p}" type="button">${p}</button>`)}</div></div>`}
    </div>
    <form class="composer" id="composer">
      <textarea name="q" rows="1" placeholder="Ask or tell your coach…" aria-label="Message"></textarea>
      <button class="btn primary" type="submit" aria-label="Send">${icon('send', 18)}</button>
    </form>
    <p class="disclaimer">${DISCLAIMER_SHORT} AI can be wrong: check anything important.</p>`;
}

export function bind(root) {
  const chat = $('#chat', root), form = $('#composer', root);
  if (!form) return;
  const ta = form.q;
  const draft = sessionStorage.getItem('ofc.coachDraft'); // e.g. from Food → Cook from your pantry
  if (draft) { sessionStorage.removeItem('ofc.coachDraft'); ta.value = draft; requestAnimationFrame(() => { ta.focus(); ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; }); }
  const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; };
  ta.oninput = grow;
  ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } };
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));
  let sending = false;

  const append = (m) => { chat.querySelector('.card.flat')?.remove(); chat.insertAdjacentHTML('beforeend', String(bubble(m))); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); };

  const send = async (text) => {
    if (sending || !text.trim()) return;
    sending = true;
    const t = thread();
    // text-only history (tool details stay on the device), merged into alternating turns
    const history = [];
    for (const m of t.filter((x) => x.role === 'user' || x.role === 'assistant').slice(-12)) {
      const last = history.at(-1);
      if (last && last.role === m.role) last.content += `\n\n${m.text}`; else history.push({ role: m.role, content: m.text });
    }
    while (history.length && history[0].role !== 'user') history.shift();
    if (history.at(-1)?.role === 'user') history.push({ role: 'assistant', content: '(no reply)' });
    const userMsg = { role: 'user', text, at: Date.now() };
    t.push(userMsg); append(userMsg);
    chat.insertAdjacentHTML('beforeend', '<div class="bubble ai typing" id="typing"><i></i><i></i><i></i></div>');
    form.querySelector('button').disabled = true;
    try {
      const r = await ai.coachChat({ history, userText: text, ctx: app.aiContext(), handlers: app.aiHandlers(),
        onStep: (s) => {
          if (s.type === 'text' && !s.text) return;
          const who = s.who && s.who !== 'Coach' ? `${s.who}: ` : '';
          const m = s.type === 'member' ? { role: 'tool', member: true, text: `${s.who} is on it` }
            : s.type === 'tool' ? { role: 'tool', text: `${who}${s.error ? `${s.name} failed: ${s.error}` : (TOOL_TEXT[s.name] || ((x) => x.name))(s.input)}`, error: !!s.error }
            : { role: 'assistant', text: s.text };
          t.push(m); $('#typing', root)?.remove(); append(m);
          chat.insertAdjacentHTML('beforeend', '<div class="bubble ai typing" id="typing"><i></i><i></i><i></i></div>');
        } });
      const last = [...t].reverse().find((m) => m.role === 'assistant');
      if (last) { last.cost = r.costUsd; last.model = ai.modelLabel(ai.models().main); const els = chat.querySelectorAll('.bubble.ai:not(.typing)'); const el = els[els.length - 1]; if (el) el.insertAdjacentHTML('beforeend', `<div class="small muted" style="margin-top:6px">${esc(usd(r.costUsd))} · ${esc(last.model)}</div>`); }
    } catch (e) {
      const m = { role: 'tool', text: e.message, error: true };
      t.push(m); append(m);
      if (e.code === 'no_key' || e.code === 'auth') setTimeout(() => { location.hash = '#/settings?s=ai'; }, 1500);
    } finally {
      $('#typing', root)?.remove();
      await saveThread(t);
      sending = false;
      form.querySelector('button').disabled = false;
      $('#spend', root).innerHTML = String(spendLine());
    }
  };

  form.onsubmit = (e) => { e.preventDefault(); const v = ta.value; ta.value = ''; grow(); send(v); };
  root.onclick = async (e) => {
    const p = e.target.closest('[data-prompt]');
    if (p) { send(p.dataset.prompt); return; }
    if (e.target.closest('[data-act=clear]')) { await saveThread([]); root.innerHTML = String(render()); bind(root); toast('New chat started'); }
  };
}
export { today };
