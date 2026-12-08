// The daily check-in, built per person. Everyone answers sleep, energy, soreness and illness; on top
// of that each condition adds its own items (knee pain, a wound check, blood pressure, breathing…),
// and anyone can switch items off or make their own in Settings → Health.
//
// Each answer maps to what today's plan should do (mode), from mildest to strongest:
//   note      keep the plan, show a tip
//   local     keep the plan, but leave out the exercises that load the sore area (`avoid`)
//   easy      hard sessions become easy ones; `avoid` drops the exercises that load the sore area
//   no-impact no running, jumping or games today; pain-free cross-training, walking and mobility
//   rest      a rest day: walking and gentle mobility only
//   stop      no training until it's checked by a clinician (the message says who to call)
// These are conservative, general defaults, not medical advice.

export const MODES = ['normal', 'note', 'local', 'easy', 'no-impact', 'rest', 'stop'];
export const MODE_LEVEL = { normal: 'green', note: 'green', local: 'amber', easy: 'amber', 'no-impact': 'red', rest: 'red', stop: 'red' };
export const MODE_LABEL = {
  note: 'Just note it',
  local: 'Skip exercises that load it',
  easy: 'Keep training easy',
  'no-impact': 'No running or jumping',
  rest: 'Rest day',
  stop: 'Stop and get checked',
};
export const stronger = (a, b) => (MODES.indexOf(b) > MODES.indexOf(a) ? b : a);

// Pain 0–10 for one body part. Pain-monitoring guidance: up to about 3/10 that settles by the
// next morning is usually fine; more than that means ease off what loads it.
const pain = (key, label, avoid, { warn = 4, stop = 6, redMode = 'no-impact', redAvoid = ['running', 'impact', 'sprint'], group = 'Pain', bone = false, local = false } = {}) => ({
  key, label: `${label} pain`, group, type: 'scale', max: 10, warn, stop,
  at: (v) => (v >= stop ? { mode: local ? 'local' : redMode, avoid: [...avoid, ...redAvoid], text: local
    ? `${label} pain ${v}/10: leave out everything that loads it today (the plan already does). If it doesn’t ease in a few days, get it looked at.`
    : bone ? `${label} pain ${v}/10 on the bone: no running or jumping. Pain in one spot on a bone can be a stress injury, so get it checked if it lasts.`
      : `${label} pain ${v}/10: nothing that loads it today. Pain-free cross-training, walking and mobility only.` }
    : v >= warn ? { mode: local ? 'local' : 'easy', avoid, text: local
      ? `${label} pain ${v}/10: train, but skip the exercises that load it.`
      : `${label} pain ${v}/10: easy today and skip what loads it. Pain that settles by tomorrow morning is fine; pain that builds means more rest.` }
      : null),
});

const choice = (key, label, options, group = 'Symptoms') => ({ key, label, group, type: 'choice', options: options.map(([v, mode, text, avoid]) => ({ v, mode, text, avoid })) });
const yesNo = (key, label, mode, text, group = 'Warning signs') => ({ key, label, group, type: 'yesno', at: (v) => (v ? { mode, text } : null) });

export const CHECKINS = [
  // Pain by body part
  pain('knee', 'Knee', ['impact', 'sprint', 'deep-knee-flexion', 'kneeling']),
  pain('achilles', 'Achilles or calf', ['impact', 'sprint']),
  pain('foot', 'Heel or foot', ['impact', 'sprint']),
  pain('shin', 'Shin', ['impact', 'sprint'], { warn: 3, stop: 5, bone: true }),
  pain('hip', 'Hip', ['deep-hip-flexion-loaded', 'impact', 'sprint']),
  pain('ankle', 'Ankle', ['impact', 'sprint', 'single-leg-balance']),
  pain('hamstring', 'Hamstring', ['sprint', 'impact']),
  pain('back', 'Low-back', ['spinal-flexion-loaded', 'lumbar-extension-loaded', 'heavy-strain'], { redMode: 'no-impact', redAvoid: ['impact', 'running', 'sprint'] }),
  pain('neck', 'Neck', ['overhead', 'contact', 'heavy-strain'], { local: true, redAvoid: ['impact'] }),
  pain('shoulder', 'Shoulder', ['overhead'], { local: true, redAvoid: ['wrist-load', 'contact'] }),
  pain('wrist', 'Wrist or hand', ['wrist-load'], { local: true, redAvoid: ['overhead'] }),
  pain('elbow', 'Elbow', ['wrist-load'], { local: true, redAvoid: ['overhead'] }),
  pain('joints', 'Joint', ['impact', 'sprint'], { group: 'Pain' }),

  // Wounds and surgery. Key "scar" kept for older check-ins.
  choice('scar', 'Wound or scar check', [
    ['ok', 'normal'],
    ['tender', 'easy', 'Wound tender: no pressure or friction on it today, and keep it clean and dry.', ['sacral-pressure', 'seated', 'cleft-friction', 'contact']],
    ['red/warm', 'stop', 'Wound red or warm: stop training and contact your surgeon or doctor today.'],
    ['drainage', 'stop', 'Wound draining: stop training and contact your surgeon or doctor today.'],
    ['opened', 'stop', 'Wound opened: cover it and contact your surgeon or doctor today.'],
  ], 'Wounds and surgery'),
  choice('swelling', 'Joint swelling', [
    ['none', 'normal'],
    ['some', 'easy', 'Some swelling: easy today, no jumping. Ice or elevate after.', ['impact', 'sprint']],
    ['a lot', 'no-impact', 'A lot of swelling: rest the joint. If it’s hot, red or you can’t bear weight, get it checked.'],
  ], 'Wounds and surgery'),

  // Heart, lungs and blood
  { key: 'bp', label: 'Blood pressure', group: 'Heart and blood', type: 'bp',
    at: (v) => {
      const [s, d] = String(v || '').split('/').map(Number);
      if (!s || !d) return null;
      if (s >= 180 || d >= 110) return { mode: 'stop', text: `Blood pressure ${s}/${d}: don’t exercise today. Re-check after 5 minutes sitting quietly. If it stays this high, or comes with headache, chest pain, confusion or vision changes, get medical help now.` };
      if (s >= 160 || d >= 100) return { mode: 'easy', avoid: ['heavy-strain', 'sprint'], text: `Blood pressure ${s}/${d}: easy aerobic work only, no heavy lifting or breath-holding. Tell your doctor if it’s often this high.` };
      if (s < 90 || d < 60) return { mode: 'easy', text: `Blood pressure ${s}/${d} is low: easy today, drink fluids and stand up slowly.` };
      return null;
    } },
  { key: 'glucose', label: 'Blood glucose before training', group: 'Heart and blood', type: 'glucose',
    // v is mg/dL (stored that way; the form converts mmol/L)
    at: (v) => {
      if (!(v > 0)) return null;
      if (v < 70) return { mode: 'rest', text: 'Glucose low: treat it now (about 15 g fast carbs), re-check in 15 minutes, and only train once it’s back above 90–100 mg/dL (5–5.5 mmol/L) and you feel normal. Update this check-in then.' };
      if (v < 90) return { mode: 'note', text: 'Glucose on the low side for training: have 15–30 g carbs before you start and carry fast sugar.' };
      if (v > 250) return { mode: 'easy', avoid: ['sprint', 'heavy-strain'], text: 'Glucose high: if you have type 1, check ketones; moderate or high ketones mean no exercise today. Otherwise keep it easy and drink water.' };
      return null;
    } },
  choice('ketones', 'Ketones (type 1 diabetes)', [
    ['none', 'normal'], ['trace', 'note', 'Trace ketones: drink water, keep it easy and re-check.'],
    ['moderate or high', 'stop', 'Moderate or high ketones: no exercise today. Follow your sick-day plan and call your diabetes team if they don’t clear.'],
  ], 'Heart and blood'),
  choice('breathing', 'Breathing', [
    ['normal', 'normal'],
    ['a bit tight', 'easy', 'Breathing a bit tight: easy today, longer warm-up, and take your reliever before training if your plan says so.', ['sprint']],
    ['wheezy', 'rest', 'Wheezy: rest today and follow your asthma or COPD action plan.'],
    ['short of breath at rest', 'stop', 'Short of breath at rest: don’t train. Use your action plan and get medical help if it doesn’t ease quickly.'],
  ], 'Heart and blood'),
  choice('dizzy', 'Dizziness or light-headedness', [
    ['no', 'normal'],
    ['a little', 'easy', 'A little dizzy: easy today, fluids and salt if your doctor allows, and prefer seated or lying exercise.', ['sprint', 'heavy-strain', 'single-leg-balance']],
    ['a lot or fainted', 'stop', 'Very dizzy or fainted: don’t train, and get checked by a doctor.'],
  ], 'Heart and blood'),
  yesNo('chest', 'Chest pain, pressure or unusual breathlessness', 'stop', 'Chest pain, pressure or unusual breathlessness: don’t train. If it’s new, severe or lasts more than a few minutes, call emergency services now.'),
  yesNo('calf', 'One calf swollen, warm or painful', 'stop', 'One swollen, warm or painful calf can be a blood clot: don’t train, and get medical help today.'),
  yesNo('numb', 'New numbness, weakness, or bladder or bowel changes', 'stop', 'New numbness, weakness, or bladder or bowel changes with back pain: get medical help today (urgently if it’s sudden).'),

  // Head and nerves
  pain('headache', 'Head', ['heavy-strain', 'sprint'], { warn: 4, stop: 7, redMode: 'rest', redAvoid: [], group: 'Head and nerves' }),
  choice('concussion', 'Concussion symptoms', [
    ['none', 'normal'],
    ['mild', 'easy', 'Mild concussion symptoms: light activity that doesn’t make them worse. No contact, heading or hard efforts.', ['contact', 'sprint', 'impact', 'heavy-strain']],
    ['worse with activity', 'rest', 'Symptoms get worse with activity: rest today and step back a stage in your return-to-sport plan.'],
  ], 'Head and nerves'),

  // Whole body
  choice('flare', 'Flare (arthritis, IBD, MS, lupus…)', [
    ['none', 'normal'],
    ['mild', 'easy', 'Mild flare: gentle movement keeps joints and energy up; skip hard work.', ['impact', 'sprint', 'heavy-strain']],
    ['flare', 'rest', 'Flare: rest and gentle mobility only. Tell your specialist if it lasts.'],
  ], 'Whole body'),
  choice('crash', 'Energy crash after activity', [
    ['none', 'normal'],
    ['some', 'easy', 'Some post-exertion crash: halve today’s plan and stop well before you feel tired. Pacing prevents the next crash.', ['sprint', 'heavy-strain', 'impact']],
    ['crash', 'rest', 'Crash after activity: rest today. Going easy now shortens it.'],
  ], 'Whole body'),
  choice('gut', 'Gut', [
    ['settled', 'normal'],
    ['unsettled', 'note', 'Gut unsettled: keep the session near a bathroom, eat simple food before, and keep it easy if it gets worse.'],
    ['bad day', 'easy', 'Bad gut day: easy session only, fluids and electrolytes.', ['sprint']],
  ], 'Whole body'),
  choice('pelvic', 'Pelvic floor (leaking or heaviness)', [
    ['none', 'normal'],
    ['some', 'easy', 'Leaking or heaviness: skip running and jumping today; pelvic floor and low-impact work instead.', ['impact', 'sprint', 'heavy-strain']],
  ], 'Whole body'),
  choice('period', 'Period', [
    ['no', 'normal'], ['light', 'normal'],
    ['heavy or cramps', 'note', 'Heavy period or cramps: easy movement often helps cramps; iron-rich food and extra fluids today.'],
  ], 'Tracking'),
  choice('mood', 'Mood', [
    ['good', 'normal'], ['okay', 'normal'],
    ['low', 'note', 'Low mood: a short, easy session outside or with someone often helps. If you’re thinking of harming yourself, call or text your local crisis line (988 in the US) now.'],
  ], 'Tracking'),
];
export const CHECKIN_BY_KEY = Object.fromEntries(CHECKINS.map((c) => [c.key, c]));
export const CHECKIN_GROUPS = [...new Set(CHECKINS.map((c) => c.group))];

// Which items each condition adds. Conditions not listed add none; anyone can add any item.
export const CONDITION_CHECKINS = {
  'knee-sensitive': ['knee'], 'knee-oa': ['knee', 'swelling'], meniscus: ['knee', 'swelling'], acl: ['knee', 'swelling'], 'knee-replacement': ['knee', 'swelling', 'scar'], 'it-band': ['knee'],
  'achilles-calf': ['achilles'], 'calf-strain': ['achilles'], 'plantar-heel': ['foot'], 'ankle-sprain': ['ankle', 'swelling'],
  'shin-splints': ['shin'], 'stress-fracture': ['shin'], hip: ['hip'], 'hip-oa': ['hip'], 'hip-replacement': ['hip', 'scar'], 'groin-strain': ['hip'], 'hamstring-strain': ['hamstring'],
  'low-back': ['back'], sciatica: ['back', 'numb'], stenosis: ['back', 'numb'], spondylolisthesis: ['back'], 'neck-pain': ['neck'],
  shoulder: ['shoulder'], 'rotator-cuff': ['shoulder'], 'frozen-shoulder': ['shoulder'], 'shoulder-dislocation': ['shoulder'], wrist: ['wrist'], elbow: ['elbow'],
  rheumatoid: ['joints', 'flare'], gout: ['joints', 'swelling'], hypermobility: ['joints'], fibromyalgia: ['joints', 'crash'],
  'tailbone-wound': ['scar'], 'abdominal-surgery': ['scar'], 'recent-surgery': ['scar'], hernia: ['back'],
  hypertension: ['bp'], 'heart-disease': ['bp', 'chest'], afib: ['chest', 'dizzy'], pots: ['dizzy'], anemia: ['dizzy'], 'blood-clot': ['calf', 'chest'], stroke: ['bp'],
  asthma: ['breathing'], copd: ['breathing'], 'long-covid': ['crash', 'breathing'],
  'type1-diabetes': ['glucose', 'ketones'], 'type2-diabetes': ['glucose'],
  ibs: ['gut'], ibd: ['gut', 'flare'], celiac: ['gut'],
  pregnancy: ['pelvic', 'dizzy'], postpartum: ['pelvic'], 'pelvic-floor': ['pelvic'], diastasis: ['pelvic'], endometriosis: ['period'],
  migraine: ['headache'], concussion: ['concussion', 'headache'], ms: ['flare'], 'mental-health': ['mood'], cancer: ['crash'],
};

// Your check-in: base items, plus each condition's, plus your own, minus what you switched off.
// conditionKeys: keys from activeRestrictions(...).checkIns.
export function myCheckIns(p = {}, conditionKeys = []) {
  const off = new Set(p.checkInsOff || []);
  const out = [], seen = new Set();
  const add = (c) => { if (c && !seen.has(c.key) && !off.has(c.key)) { seen.add(c.key); out.push(c); } };
  conditionKeys.forEach((k) => add(CHECKIN_BY_KEY[k]));
  (p.checkIns || []).forEach((x) => add(typeof x === 'string' ? CHECKIN_BY_KEY[x] : customItem(x)));
  return out;
}

// Your own items: { key, label, type: 'scale'|'yesno'|'number', badFrom, mode, unit }.
export function customItem(x) {
  if (!x?.key) return null;
  const mode = MODES.includes(x.mode) ? x.mode : 'note';
  const text = (v) => `${x.label}${x.type === 'scale' ? ` ${v}/10` : ''}: ${mode === 'note' ? 'noted.' : `${MODE_LABEL[mode].toLowerCase()} today (your rule).`}`;
  if (x.type === 'scale') { const from = Number(x.badFrom) || 5; return { ...x, custom: true, max: 10, warn: from, at: (v) => (v >= from ? { mode, text: text(v), avoid: x.avoid || [] } : null) }; }
  if (x.type === 'yesno') return { ...x, custom: true, at: (v) => (v ? { mode, text: text(v), avoid: x.avoid || [] } : null) };
  return { ...x, type: 'number', custom: true, at: () => null };
}

// One item's answer → { mode, text, avoid } or null when it's fine.
export function evaluate(item, value) {
  if (!item || value == null || value === '' || value === false) return null;
  if (item.type === 'choice') { const o = item.options.find((x) => x.v === value); return o && o.mode !== 'normal' ? { mode: o.mode, text: o.text, avoid: o.avoid || [] } : null; }
  const v = item.type === 'scale' || item.type === 'glucose' ? Number(value) : value;
  return item.at ? item.at(v) : null;
}

export const isAnswered = (item, m = {}) => m[item.key] != null && m[item.key] !== '';
export const mgdl = (v, unit) => (unit === 'mmol' ? Math.round(Number(v) * 18) : Number(v));
export const fromMgdl = (v, unit) => (v == null ? '' : unit === 'mmol' ? Math.round((v / 18) * 10) / 10 : v);
