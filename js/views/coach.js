// Coach: chat with Claude, which can change the plan through tools (life events, sessions, races,
// logging, targets). Shows the cost of every reply and this month's AI spend.
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { today } from '../lib/dates.js';
import { DISCLAIMER_SHORT } from '../data/legal.js';
import { html, icon, usd, $, toast, esc } from '../ui.js';

export const title = 'Coach';
export const live = false; // manages its own DOM while a reply streams in

const PROMPTS = [
  'I’m going skiing for 3 days next month: replan around it',
  'I missed my long run this weekend. What now?',
  'What should I eat for dinner to hit protein and fiber?',
  'How am I doing this week? Be honest.',
  'My knee hurts a bit after running',
  'Is my half marathon goal realistic?',
];
const TOOL_TEXT = {
  get_data: (i) => `Looked at your ${i.what}`,
  add_life_event: (i) => `Added “${i.title}” (${i.start} → ${i.end}) and rebuilt the plan`,
  edit_session: (i) => `${i.action === 'skip' ? 'Skipped' : i.action === 'move' ? `Moved to ${i.toDate}` : 'Changed'} the ${i.sessionType} session on ${i.date}`,
  upsert_race: (i) => `Saved race: ${i.name} (${i.date}, ${i.priority})`,
  log_meal: (i) => `Logged ${i.slot}: ${i.description}`,
  log_workout: (i) => `Logged workout: ${i.title}`,
  set_targets: (i) => `Set targets: ${i.kcalMin}–${i.kcalMax} kcal, ${i.proteinMin}–${i.proteinMax} g protein`,
  save_coach_note: () => 'Saved a note to your Today feed',
};

const thread = () => store.getMeta('chat', []);
const saveThread = (t) => store.setMeta('chat', t.slice(-60));

function bubble(m) {
  if (m.role === 'user') return html`<div class="bubble me">${m.text}</div>`;
  if (m.role === 'tool') return html`<div class="bubble tool">${icon(m.error ? 'alert' : 'check', 14)} ${m.text}</div>`;
  return html`<div class="bubble ai">${m.text}${m.cost != null ? html`<div class="small muted" style="margin-top:6px">${usd(m.cost)}${m.model ? ` · ${m.model.replace('claude-', '').replace(/-/g, ' ')}` : ''}</div>` : ''}</div>`;
}

function spendLine() {
  const s = ai.spend();
  return html`${icon('dollar', 14)} AI spend: <b>${usd(s.today)}</b> today · <b>${usd(s.month)}</b> this month${s.budget ? html` of ${usd(s.budget)} budget` : ''} · <a href="#/settings?s=ai">details</a>`;
}

export function render() {
  const t = thread();
  if (!ai.hasKey()) return html`
    <div class="row" style="margin:8px 0 10px"><h1 class="grow">Coach</h1></div>
    <div class="card"><h3>Two ways to get a coach</h3>
      <p style="margin-top:8px"><b>1. In the app (Claude API).</b> Add your own Anthropic API key in Settings. Then tell the coach things like “I’m skiing Jan 15–17” and it rebuilds your plan, logs meals from a sentence or photo, and writes your weekly review. You pay Anthropic per use; the app shows every cent.</p>
      <p><b>2. Free with Claude Code.</b> If you sync to a private GitHub repo, open that repo in Claude Code and talk to it there: it reads and edits the same data files.</p>
      <a class="btn primary" href="#/settings?s=ai">${icon('sparkles', 18)} Add API key</a></div>
    <p class="small muted" style="margin-top:12px">Everything else in the app (plans, feedback, weather, shopping) works without AI.</p>
    <p class="disclaimer">${DISCLAIMER_SHORT}</p>`;
  return html`
    <div class="row" style="margin:8px 0 4px"><h1 class="grow">Coach</h1>${t.length ? html`<button class="btn ghost sm" data-act="clear" type="button">New chat</button>` : ''}</div>
    <div class="small muted" id="spend">${spendLine()}</div>
    <div class="chat" id="chat" style="margin-top:12px">
      ${t.length ? t.map(bubble) : html`<div class="card flat"><b>Tell me what’s going on.</b><p class="small muted" style="margin:6px 0 10px">I can see your plan, food, workouts and check-ins, and I can change the plan for you.</p>
        <div class="chips">${PROMPTS.map((p) => html`<button class="chip" data-prompt="${p}" type="button">${p}</button>`)}</div></div>`}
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
          const m = s.type === 'tool' ? { role: 'tool', text: s.error ? `${s.name} failed: ${s.error}` : (TOOL_TEXT[s.name] || ((x) => x.name))(s.input), error: !!s.error } : { role: 'assistant', text: s.text };
          t.push(m); $('#typing', root)?.remove(); append(m);
          chat.insertAdjacentHTML('beforeend', '<div class="bubble ai typing" id="typing"><i></i><i></i><i></i></div>');
        } });
      const last = [...t].reverse().find((m) => m.role === 'assistant');
      if (last) { last.cost = r.costUsd; last.model = ai.models().main; const els = chat.querySelectorAll('.bubble.ai:not(.typing)'); const el = els[els.length - 1]; if (el) el.insertAdjacentHTML('beforeend', `<div class="small muted" style="margin-top:6px">${esc(usd(r.costUsd))} · ${esc(ai.models().main.replace('claude-', '').replace(/-/g, ' '))}</div>`); }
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
