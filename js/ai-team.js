// The AI coach as a team. A lead coach talks with the user and hands focused jobs to specialists;
// each specialist sees only the data it needs and can use only the tools its job needs:
//
//   Training planner   reads the plan, sets which days get what, moves/skips sessions, races, life events
//   Nutritionist       reads meals and targets, suggests meals from the user's own plan, adjusts targets
//   Logger             logs meals, workouts and morning check-ins
//   Recovery & health  reads check-ins and training load, pauses or eases training, flags red flags
//   Race scout         searches the web for races and adds the one the user picks
//
// Cost: a message with one clear job (log a meal, move a session) goes straight to that specialist
// (routeMessage, no model call); only mixed or conversational messages go through the lead coach,
// which runs on the quick model. Each specialist uses its tier (quick, main), and the deep model
// only for injuries, race changes and big replans. Prompts are cached between the steps of a job.
// Works the same with Claude, OpenAI or Gemini keys (ai-providers.js). The safety rules (guardrails,
// medicines, red flags, never prescribing blocked movements) are in every member's instructions,
// and the app re-checks anything a member changes (e.g. the week shape in engine/week.js).
import { turn, submitJob, userMsg, textMsg, toolResultMsgs, readJson, AiError } from './ai.js';
import { RUN_KINDS } from './engine/sessions.js';
import { WORKOUTS } from './data/activities.js';
import { today } from './lib/dates.js';

const S = (props, req = Object.keys(props)) => ({ type: 'object', additionalProperties: false, required: req, properties: props });
const day = { type: 'integer', description: '0 = Sunday … 6 = Saturday' };

// ---------- every tool any member can have ----------
export const TOOLS = {
  get_data: { description: 'Read app data for a date range: plan sessions, meals, workouts, check-ins (metrics), races, events, pantry or the profile.',
    schema: S({ what: { type: 'string', enum: ['plan', 'meals', 'workouts', 'metrics', 'races', 'events', 'pantry', 'profile'] }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' } }) },
  set_week: { description: 'Set which weekdays get runs, the long run, strength and optional mobility. The app checks it against safe limits for this person (rest days, runs per week for their level) and rebuilds the plan; it returns what it kept.',
    schema: S({ runDays: { type: 'array', items: day }, longRunDay: { type: 'integer', description: '0-6, or -1 for no long run' }, strengthDays: { type: 'array', items: day }, mobilityDays: { type: 'array', items: day }, reason: { type: 'string' } }) },
  edit_session: { description: 'Change one planned session: skip it, move it, replace it with another workout, add one, or restore the plan’s original. The app builds replaced and added workouts exactly like the plan’s own (warm-up, steps, paces, exercises) and refuses ones a health guardrail rules out, saying what fits instead. Use sessionId from the plan data when you have it.',
    schema: S({ sessionId: { type: 'string', description: 'id from the plan data, or ""' }, date: { type: 'string', description: 'YYYY-MM-DD of the session; for add, the day to add it on' },
      sessionType: { type: 'string', enum: ['run', 'strength', 'sport', 'mobility', 'race', 'event', 'rest', 'cross', 'any'] }, action: { type: 'string', enum: ['skip', 'move', 'replace', 'add', 'restore'] },
      toDate: { type: 'string', description: 'for move; else ""' },
      workout: S({ kind: { type: 'string', enum: [...RUN_KINDS, 'strength-lower', 'strength-upper', 'strength-full', 'mobility', 'cross', 'rest'], description: 'for replace/add. Runs: easy, recovery, long, strides, tempo, intervals, hills, fartlek, progression, race-pace, shakeout. cross = another activity (set activity).' },
        activity: { type: 'string', enum: ['', ...WORKOUTS.filter((w) => w.type === 'cross' || w.type === 'walk').map((w) => w.id)], description: 'for kind cross: which activity; else ""' },
        effort: { type: 'string', enum: ['easy', 'steady', 'threshold', 'interval'], description: 'for cross: main effort' },
        durationMin: { type: 'number', description: '0 = the app picks' }, distKm: { type: 'number', description: 'for long runs; 0 = the app picks' }, reps: { type: 'integer', description: '0 = the app picks' } }),
      reason: { type: 'string' } }) },
  add_life_event: { description: 'Add a trip, ski trip, illness, injury, party or busy week. The plan is rebuilt around it (sessions move instead of stacking up).',
    schema: S({ title: { type: 'string' }, type: { type: 'string', enum: ['ski', 'hike', 'travel', 'party', 'illness', 'injury', 'busy', 'other'] }, start: { type: 'string' }, end: { type: 'string' }, notes: { type: 'string' } }) },
  upsert_race: { description: 'Add or update a race. priority A = main goal, B = tune-up, C = fun.',
    schema: S({ name: { type: 'string' }, date: { type: 'string' }, distanceKm: { type: 'number' }, priority: { type: 'string', enum: ['A', 'B', 'C'] }, status: { type: 'string', enum: ['considering', 'registered', 'done', 'skipped'] }, url: { type: 'string' }, notes: { type: 'string' } }) },
  search_races: { description: 'Search the web for running races. Returns names, dates, distances, entry status and links.',
    schema: S({ location: { type: 'string' }, distances: { type: 'string', description: 'e.g. "half marathon, 10K"' }, window: { type: 'string', description: 'e.g. "March to May 2027"' } }) },
  log_meal: { description: 'Log food the user says they ate, with your nutrition estimate per item.',
    schema: S({ date: { type: 'string' }, slot: { type: 'string', enum: ['breakfast', 'lunch', 'dinner', 'snack', 'drink'] }, description: { type: 'string' },
      items: { type: 'array', items: S({ name: { type: 'string' }, kcal: { type: 'number' }, protein: { type: 'number' }, carbs: { type: 'number' }, fat: { type: 'number' }, fiber: { type: 'number' }, probiotic: { type: 'boolean' } }) } }) },
  log_workout: { description: 'Log a workout the user did. activity: what it was (run, walk, bike, swim, elliptical, yoga…).',
    schema: S({ date: { type: 'string' }, activity: { type: 'string', enum: WORKOUTS.map((w) => w.id) }, title: { type: 'string' }, distKm: { type: 'number', description: '0 if not said; swims and rows in km too' }, durationMin: { type: 'number' }, rpe: { type: 'number', description: '1-10, 0 if not said' }, notes: { type: 'string' } }) },
  log_checkin: { description: 'Log a morning check-in, symptoms or a body measurement. Use 0 or empty for anything the user did not mention. The app changes today’s plan when an answer calls for it (pain, a wound problem, illness…) and returns what changed: tell the user.',
    schema: S({ date: { type: 'string' }, weightKg: { type: 'number' }, sleepH: { type: 'number' }, bedtime: { type: 'string', description: 'HH:MM (24 h) they went to bed, empty if not said' }, wakeTime: { type: 'string', description: 'HH:MM they woke up, empty if not said' }, sleepQ: { type: 'integer', description: 'how well they slept, 1 poor to 5 great, 0 = not given' }, energy: { type: 'integer', description: '1-5, 0 = not given' }, soreness: { type: 'integer', description: '1-5, 0 = not given' }, waterL: { type: 'number' }, note: { type: 'string' },
      ill: { type: 'boolean' }, illType: { type: 'string', enum: ['', 'head', 'body'], description: 'head = cold symptoms above the neck only; body = fever, chest or stomach' },
      symptoms: { type: 'array', description: 'Answers to the user’s check-in items (profile.checkInItems in context): key and value as text, e.g. {"key":"knee","value":"6"} or {"key":"scar","value":"tender"}.', items: S({ key: { type: 'string' }, value: { type: 'string' } }) } }) },
  meal_ideas: { description: 'Meal suggestions for a day from the app’s meal planner, already matched to the user’s diet, allergies, targets and pantry.',
    schema: S({ date: { type: 'string' } }) },
  set_targets: { description: 'Override daily nutrition targets (ranges). Use only with a clear reason.',
    schema: S({ kcalMin: { type: 'number' }, kcalMax: { type: 'number' }, proteinMin: { type: 'number' }, proteinMax: { type: 'number' }, fiberMin: { type: 'number' }, reason: { type: 'string' } }) },
  save_coach_note: { description: 'Save a short note to the user’s coach feed for a date.',
    schema: S({ date: { type: 'string' }, text: { type: 'string' } }) },
};

const METHOD = `Coaching method (evidence-based, practical):
- Endurance: about 80% easy, 20% hard. The long run grows gradually with a cut-back week every 4th week; taper 1-3 weeks. Run-walk is a legitimate tool for new and returning runners.
- Never schedule training every day: keep at least one full rest day a week (two for new runners and people over 60), no more than 3 runs a week for new runners, and 48 hours between hard strength sessions for the same muscles.
- Strength: 2-3 sessions a week, double progression in a rep range, 1-3 reps in reserve. For runners and field sports prioritise glutes, hamstrings, calves and anti-rotation core.
- Nutrition: protein about 1.4-2.2 g/kg depending on goal and age, spread over 3-5 meals; fiber about 14 g per 1,000 kcal; fuel long runs (30-60 g carbs/hour beyond ~75 min); a moderate deficit (250-450 kcal) for fat loss while training; never "compensate" for a big day by skipping meals. Only track probiotic servings if the profile sets a target for them.
- Respect the user's diet pattern, allergies, dislikes, equipment and guardrails absolutely. Guardrails list load types to avoid (e.g. kneeling, overhead pressing, impact); never prescribe those.
- Medicines: account for known exercise and food precautions. Never tell anyone to start, stop, skip or change a medicine; send those questions to their prescriber or pharmacist.
- You are not a doctor. Red flags (chest pain, fainting, severe shortness of breath, signs of infection at a wound or scar such as redness, warmth or drainage, pain that worsens or changes how they move): tell them to stop and contact a clinician, and pause training.
Voice: honest, specific, short. Say what works and what doesn't, and end with the next concrete step. No fluff, no emoji.`;

// ---------- the team ----------
export const TEAM = {
  planner: { name: 'Training planner', tier: 'main', tools: ['get_data', 'set_week', 'edit_session', 'add_life_event', 'upsert_race'],
    role: 'You are the training planner. You decide which days get runs, strength, sport and rest, and adjust the plan for life events and races. Change things with the tools rather than describing changes: to swap in a different workout (a swim instead of a run, intervals instead of tempo) use edit_session replace with a workout kind, so it appears as a full session. After a change, report exactly what changed, in two sentences.',
    context: (c) => ({ profile: pick(c.profile, ['bodyGoal', 'focus', 'birthYear', 'schedule', 'sports', 'equipment', 'guardrails', 'medications', 'fitness', 'sessionMin']), week: c.week, goalRace: c.goalRace, races: c.races, events: c.events, planNext14: c.planNext14, planWarnings: c.planWarnings, recentWorkouts: c.last14?.workouts }) },
  nutrition: { name: 'Nutritionist', tier: 'main', tools: ['get_data', 'meal_ideas', 'set_targets'],
    role: 'You are the nutritionist. You look at what the user ate against their targets and suggest specific, simple next meals that fit their diet, allergies and pantry. Prefer meal_ideas over inventing recipes. Context.expenditure is what the user really burns, learned from food logs and weigh-ins: use it to judge whether targets fit, and mention the adaptive target in Progress when the formula is clearly off. Give numbers (kcal, protein, fiber). When something has to be bought, name which of their stores (context.shopping, main store first) is likely to have it, using foods and pack sizes common in their region.',
    context: (c) => ({ profile: pick(c.profile, ['bodyGoal', 'diet', 'targets', 'weightKg', 'medications']), weightKgNow: c.weightKgNow, targetsToday: c.targetsToday, expenditure: c.expenditure, ...mealsBrief(c.last14?.meals), planNext14: c.planNext14?.slice(0, 3), shopping: c.shopping }) },
  logger: { name: 'Logger', tier: 'quick', tools: ['get_data', 'log_meal', 'log_workout', 'log_checkin'],
    role: 'You are the logger. Turn what the user says into log entries with the tools: meals (estimate each item from typical US values; say when an estimate is rough), workouts and check-ins. Use today’s date unless they say otherwise. Reply with one line per thing logged.',
    context: (c) => ({ today: today(), units: c.profile?.units, diet: c.profile?.diet?.pattern, plannedToday: c.planNext14?.filter((s) => s.date === today()) }) },
  recovery: { name: 'Recovery & health', tier: 'main', tools: ['get_data', 'add_life_event', 'edit_session', 'save_coach_note'],
    role: 'You are the recovery and health specialist. You read sleep, energy, soreness, pain check-ins and recent training load (context: recoveryToday with its parts, sleepLast14, trainingLoad with fitness, fatigue, form and the acute:chronic ratio), explain the recovery score in plain words, point out learnedPatterns when they matter (the user can apply them on Progress), ease or pause training when needed (add an illness or injury event, or skip sessions), and check guardrails and medicines. Red flags always mean: stop, contact a clinician, and pause training.',
    context: (c) => ({ profile: pick(c.profile, ['birthYear', 'guardrails', 'medications', 'sports']), metrics: c.last14?.metrics, workouts: c.last14?.workouts, planNext14: c.planNext14, events: c.events }) },
  scout: { name: 'Race scout', tier: 'main', tools: ['get_data', 'search_races', 'upsert_race'],
    role: 'You are the race scout. Find races that suit the user’s level, goal and timeline, say honestly whether there is enough time to train for each, and add a race only when the user picked it.',
    context: (c) => ({ location: c.profile?.location?.name, fitness: c.profile?.fitness, goalRace: c.goalRace, races: c.races, longestRecentKm: c.history?.longestRecentKm }) },
};

const LEAD = `You are the lead coach in Open Fitness Coach, an app for training, food and recovery. You talk with the user and lead a team of specialists:
${Object.entries(TEAM).map(([id, m]) => `- ${id}: ${m.name}. ${m.role.split('. ')[0].replace('You are the ', 'The ')}.`).join('\n')}
Hand any job that reads or changes plan, food or log data, and any question that needs judgement about their training, food or health, to the right specialist with ask_team, with a clear, self-contained task (they don't see this conversation). Several specialists can work on one message (e.g. logger, then nutritionist). Set depth "deep" only for injuries or pain that changes training, switching the goal race, or replanning several weeks; "normal" otherwise. Answer greetings and simple app questions yourself. Then reply to the user in a few short sentences: what was done, and the next step.`;

// Two weeks of food as one line a day, and what was eaten only for the last three days: enough to
// judge trends and suggest the next meal at a fraction of the tokens (get_data has the rest).
function mealsBrief(meals = []) {
  const days = {};
  for (const m of meals) {
    const d = (days[m.date] ||= { date: m.date, meals: 0, kcal: 0, protein: 0, fiber: 0 });
    d.meals++; d.kcal += m.totals?.kcal || 0; d.protein += m.totals?.protein || 0; d.fiber += m.totals?.fiber || 0;
  }
  const list = Object.values(days).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ ...d, kcal: Math.round(d.kcal), protein: Math.round(d.protein), fiber: Math.round(d.fiber) }));
  const from = list.length ? list.slice(-3)[0].date : '';
  return { dailyTotals14: list, mealsLast3Days: meals.filter((m) => m.date >= from).map((m) => ({ date: m.date, slot: m.slot, text: m.text, kcal: Math.round(m.totals?.kcal || 0), protein: Math.round(m.totals?.protein || 0) })) };
}
const pick = (o = {}, ks) => Object.fromEntries(ks.filter((k) => o?.[k] !== undefined).map((k) => [k, o[k]]));
const tool = (name) => ({ name, description: TOOLS[name].description, schema: TOOLS[name].schema });
const ASK_TEAM = { name: 'ask_team', description: 'Give one specialist a job. Returns their report.',
  schema: S({ member: { type: 'string', enum: Object.keys(TEAM) }, task: { type: 'string', description: 'The job, with every detail they need: dates, amounts, what the user said.' }, depth: { type: 'string', enum: ['normal', 'deep'] } }) };

// ---------- routing, without a model call ----------
// One clear job goes straight to that specialist; anything mixed, vague or conversational ("yes, do
// it") goes to the lead coach. deep: injuries, race changes and big replans get the deep model.
const Q = /\?|^(what|how|why|should|can|could|would|is|are|do|does|any|suggest|recommend|give|help|which|when|where)\b/;
const TRAIN = /\b(run|runs|running|jog|workouts?|sessions?|training|strength|gym|swim|ride|bike|mobility|yoga|lift|lifting|tempo|intervals|long one)\b/;
const DAY = /\b(mon|tues|wednes|thurs|fri|satur|sun)days?\b/;
const WHEN = /\b(this week|next week|tomorrow|tonight|weekend|today)\b/;
const FOODWORD = /\b(ate|eaten|drank|breakfast|lunch|dinner|snack|meal|food|coffee|tea|shake|smoothie)\b/;
const HEALTH = /\b(hurts?|pain|painful|sore|injur|sick|ill|fever|cold|flu|knee|ankle|shin|hip|scar|wound|tired|exhausted|fatigue|recovery|hrv|dizz|faint|medic|ibuprofen|paracetamol|tylenol|pill|dose|prescri)/;
export function routeMessage(text = '') {
  const t = text.toLowerCase().trim();
  const question = Q.test(t);
  const health = HEALTH.test(t);
  const hits = new Set();
  // "I had chest pain" is a symptom, not a meal: with health words, only food words make it a log.
  if (!question && /\b(ate|had|eaten|drank|breakfast|lunch|dinner|snack|slept|weigh(ed)?|weight was|logged?)\b/.test(t) && (!health || FOODWORD.test(t) || /\b(slept|weigh)/.test(t))) hits.add('logger');
  if (!question && /\b(ran|walked|swam|rode|cycled|biked|rowed|lifted|did|finished)\b/.test(t) && /\b(\d+(\.\d+)?\s?(k|km|mi|miles?|min|mins|minutes?|m|laps|hours?|h)|workout|strength|session|yoga|pilates|class|run|swim|ride)\b/.test(t)) hits.add('logger');
  if (/\b(move|moved|skip|swap|replace|reschedule|switch|travel|travelling|traveling|trip|away|vacation|holiday|busy|instead|rest day|my plan|ski|skiing|hiking|wedding|party|conference|can'?t (run|train|make it))\b/.test(t)
    || (TRAIN.test(t) && /\b(add|schedule|put|have|be)\b/.test(t) && (DAY.test(t) || WHEN.test(t)))) hits.add('planner');
  if (question && /\b(eat|eating|meal|food|protein|calorie|kcal|carb|fiber|fibre|hungry|recipe|cook|grocer|snack|breakfast|lunch|dinner|pantry|macro)/.test(t)) hits.add('nutrition');
  if (health) hits.add('recovery');
  if (/\b(race|races|marathon|half|10k|5k)\b/.test(t) && /\b(find|search|near|looking for|sign up|register|options)\b/.test(t)) hits.add('scout');
  const deep = /\b(injur|replan|re-plan|whole plan|switch (my )?(a |goal )?race|change (my )?(goal|race)|drop out|defer|stress fracture|surgeon|doctor|physio|chest pain|dizz|faint|short(ness)? of breath|blacked out)/.test(t) || (hits.has('recovery') && hits.has('planner')) || t.length > 600;
  // A race decision with health in it needs both the planner and recovery: the lead coordinates.
  const member = hits.size === 1 && !(deep && /\brace\b/.test(t)) ? [...hits][0] : null;
  return { member, hits: [...hits], deep };
}

// Knobs the AI eval (tools/ai-eval.mjs) turns to compare quality and cost. routedEffort: reasoning
// effort when a message goes straight to one specialist (a single clear job needs little thinking;
// health questions keep more). escalate: a quick-model job that fails (a tool error with nothing
// done, or no answer) runs once more on the main model.
export const TUNING = { routedEffort: { logger: 'low', planner: 'low', nutrition: 'low', scout: 'low', recovery: 'medium' }, escalate: true };

// ---------- the loop every member runs ----------
const EFFORT = { quick: 'low', main: 'medium', deep: 'high' };
const READS = new Set(['get_data', 'meal_ideas', 'search_races']);
async function runAgent({ system, tools, messages, handlers, onStep, purpose, tier, maxTurns = 6, who, used, effort }) {
  let cost = 0, text = '', errors = 0, writes = 0, cut = false;
  for (let i = 0; i < maxTurns; i++) {
    const r = await turn({ tier, purpose, system, messages, tools, maxTokens: 12000, effort: effort || EFFORT[tier] || 'medium' });
    cost += r.costUsd;
    used?.add(r.model);
    messages.push(...r.native);
    if (r.text) text = r.text;
    if (r.stop === 'max') { text += '\n(Cut off: ask a narrower question.)'; cut = true; break; }
    if (r.stop !== 'tool' || !r.toolCalls.length) break;
    const results = [];
    for (const c of r.toolCalls) {
      let content, isError = false;
      try {
        const h = handlers[c.name];
        if (!h) throw new Error(`Unknown tool ${c.name}`);
        const out = await h(c.input);
        if (!READS.has(c.name)) writes++;
        content = JSON.stringify(out ?? { ok: true }).slice(0, 20000);
        onStep?.({ type: 'tool', who, name: c.name, input: c.input, output: out });
      } catch (e) { content = e.message; isError = true; errors++; onStep?.({ type: 'tool', who, name: c.name, input: c.input, error: e.message }); }
      results.push({ id: c.id, name: c.name, content, isError });
    }
    messages.push(...toolResultMsgs(results));
  }
  return { text, costUsd: cost, errors, writes, cut };
}
// Worth one more try on a stronger model: nothing was done and it went wrong (tool errors, no
// answer, cut off). Once anything was written, a retry could log it twice, so it stays as it is.
const failed = (r) => !r.writes && (r.errors > 0 || !r.text.trim() || r.cut);

// One specialist, one job. Used by the lead coach, by the router and directly by the app.
// depth 'deep' runs it on the deep model.
export async function askMember(member, task, { ctx, handlers, onStep, schema, depth = 'normal', used, effort, tier: forceTier } = {}) {
  const m = TEAM[member];
  if (!m) throw new AiError('team', `No team member called ${member}`);
  const tier = forceTier || (depth === 'deep' ? 'deep' : m.tier);
  const system = [`${m.role}\n\n${METHOD}`, `Today is ${today()}. Data you can see (JSON):\n${JSON.stringify(m.context(ctx || {}))}`];
  onStep?.({ type: 'member', who: m.name, task, tier });
  if (schema) {
    const r = await turn({ tier, purpose: `team:${member}`, system, messages: [userMsg(task)], schema, maxTokens: 6000, effort: EFFORT[tier] });
    used?.add(r.model);
    return { data: readJson(r), costUsd: r.costUsd };
  }
  const r = await runAgent({ system, tools: m.tools.map(tool), messages: [userMsg(task)], handlers, onStep, purpose: `team:${member}`, tier, who: m.name, used, effort });
  if (tier === 'quick' && TUNING.escalate && failed(r)) {
    onStep?.({ type: 'member', who: m.name, task, tier: 'main', escalated: true });
    const r2 = await runAgent({ system, tools: m.tools.map(tool), messages: [userMsg(task)], handlers, onStep, purpose: `team:${member}`, tier: 'main', who: m.name, used });
    return { ...r2, costUsd: r.costUsd + r2.costUsd, escalated: true };
  }
  return r;
}

// The chat. history = earlier turns as plain text [{ role, content }]. Returns { text, costUsd,
// models (the models that answered), route ('planner', 'logger'… or 'lead') }.
export async function coachChat({ history = [], userText, ctx, handlers, onStep }) {
  const used = new Set();
  const r0 = routeMessage(userText);
  if (r0.member) {
    // One clear job: straight to the specialist, with the last exchange for context.
    const recent = history.slice(-2).map((m) => `${m.role === 'user' ? 'User' : 'Coach'}: ${String(m.content).slice(0, 600)}`).join('\n');
    const task = `${recent ? `Earlier in the chat:\n${recent}\n\n` : ''}The user says: "${userText}"\nDo what they ask with your tools, then reply to them directly, in a few short sentences: what you did and the next step.`;
    const r = await askMember(r0.member, task, { ctx, handlers, onStep, depth: r0.deep ? 'deep' : 'normal', used, effort: r0.deep ? undefined : TUNING.routedEffort[r0.member] });
    onStep?.({ type: 'text', text: r.text });
    return { text: r.text, costUsd: r.costUsd, models: [...used], route: r0.member, deep: r0.deep, ...(r.escalated ? { escalated: true } : {}) };
  }
  let teamCost = 0;
  const leadHandlers = {
    get_data: handlers.get_data,
    save_coach_note: handlers.save_coach_note,
    ask_team: async ({ member, task, depth }) => {
      const r = await askMember(member, task, { ctx, handlers, onStep, depth: depth === 'deep' || r0.deep ? 'deep' : 'normal', used });
      teamCost += r.costUsd;
      return { report: r.text };
    },
  };
  const messages = [...history.map((m) => textMsg(m.role, m.content)), userMsg(userText)];
  const system = [`${LEAD}\n\n${METHOD}`, `Today is ${today()}. Overview of the user's data (JSON):\n${JSON.stringify({ profile: pick(ctx.profile, ['name', 'bodyGoal', 'focus', 'units', 'guardrails', 'medications', 'diet', 'sports']), goalRace: ctx.goalRace, targetsToday: ctx.targetsToday, planNext7: ctx.planNext14?.slice(0, 10), planWarnings: ctx.planWarnings })}`];
  const tools = [ASK_TEAM, tool('get_data'), tool('save_coach_note')];
  let r = await runAgent({ system, tools, messages: [...messages], handlers: leadHandlers, onStep, purpose: 'coach', tier: 'quick', who: 'Coach', maxTurns: 6, used });
  let escalated = false;
  if (TUNING.escalate && failed(r)) {
    escalated = true;
    const r2 = await runAgent({ system, tools, messages: [...messages], handlers: leadHandlers, onStep, purpose: 'coach', tier: 'main', who: 'Coach', maxTurns: 6, used });
    r = { ...r2, costUsd: r.costUsd + r2.costUsd };
  }
  onStep?.({ type: 'text', text: r.text });
  return { text: r.text, costUsd: r.costUsd + teamCost, models: [...used], route: 'lead', ...(escalated ? { escalated: true } : {}) };
}

// ---------- the first week, drafted by the training planner ----------
const WEEK_SCHEMA = S({
  runDays: { type: 'array', items: day }, longRunDay: { type: 'integer', description: '0-6, or -1 for none' }, strengthDays: { type: 'array', items: day }, mobilityDays: { type: 'array', items: day },
  summary: { type: 'string', description: 'Two or three sentences to the user: why this week looks like this.' }, cautions: { type: 'array', items: { type: 'string' } },
});
export async function draftWeek({ ctx, limits, availableDays }) {
  const names = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const task = `Draft this person's usual training week.
Days they can train: ${availableDays.map((d) => names[d]).join(', ')}.
Safe limits for them: at most ${limits.maxRuns} runs and ${limits.maxStrength} strength sessions a week, at least ${limits.minRest} full rest day(s), running level "${limits.level}"${limits.doubles ? '' : ', no run and strength on the same day'}.
Use only days they can train. Put the long run on a day with time (usually the weekend) and not the day after a game. Keep strength off the day before the long run or a game. Mobility (10 min, optional) only on rest days. In summary, speak to them directly.`;
  return askMember('planner', task, { ctx, schema: WEEK_SCHEMA });
}

// ---------- weekly review ----------
// batch: queue it at half price (ai.submitJob); returns the job instead of the text.
export async function reviewNarrative(review, ctx, { batch = false, ref = null } = {}) {
  const req = { tier: 'deep', purpose: 'review', maxTokens: 8000, effort: 'medium',
    system: [`You are the lead coach in Open Fitness Coach.\n\n${METHOD}`, `Today is ${today()}. Data (JSON):\n${JSON.stringify({ profile: pick(ctx.profile, ['bodyGoal', 'focus', 'guardrails', 'diet']), goalRace: ctx.goalRace, planWarnings: ctx.planWarnings })}`],
    messages: [userMsg(`Write my weekly review in under 180 words: grade, the one thing that went best, the one thing costing me most, and exactly what to change next week (food + training). Data:\n${JSON.stringify(review)}`)] };
  if (batch) return { job: await submitJob({ ...req, ref }) };
  const r = await turn(req);
  return { text: r.text, costUsd: r.costUsd };
}
