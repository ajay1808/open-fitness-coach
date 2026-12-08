// Guardrail templates for common health constraints. The user picks any that apply, can edit the
// dates, and can add their own. These are conservative training defaults, not medical advice:
// the app always tells the user to follow their own clinician.
// phases: list of { untilWeek, avoid, caution } relative to the start date. After the last phase,
// only `always` tags stay blocked. More conditions (searchable) live in conditions.js.
import { CONDITIONS } from './conditions.js';
import { CONDITION_CHECKINS } from './checkins.js';

export const GUARDRAIL_TEMPLATES = [
  // Most common first. Pick any that apply; each can be edited, dated, or turned off.
  {
    id: 'new-to-running',
    group: 'Joints & injuries', aliases: ['beginner', 'new runner', 'couch to 5k', 'break from running', 'returning'],
    label: 'Returning to running after a long break',
    phases: [{ weeks: 4, avoid: ['sprint', 'impact'], caution: ['running'] }],
    always: [],
    care: ['Use run-walk intervals: tendons adapt slower than lungs'],
  },
  {
    id: 'knee-sensitive',
    group: 'Joints & injuries', aliases: ['runner’s knee', 'patellofemoral', 'pfps', 'patellar tendon', 'jumper’s knee', 'kneecap', 'knee pain'],
    label: 'Sensitive knees (kneecap pain, patellar tendon)',
    phases: [{ weeks: 4, avoid: ['kneeling', 'deep-knee-flexion', 'impact'], caution: ['running'] }],
    always: ['kneeling'],
    care: ['Pain up to 3/10 during exercise that settles within 24 h is acceptable', 'Isometrics (wall sits) can calm tendon pain'],
  },
  {
    id: 'low-back',
    group: 'Back & neck', aliases: ['back pain', 'lower back', 'lumbar'],
    label: 'Low-back pain (non-specific)',
    phases: [{ weeks: 4, avoid: ['spinal-flexion-loaded', 'lumbar-extension-loaded'], caution: ['impact'] }],
    always: [],
    care: ['Keep moving: walking is good medicine', 'See a clinician if pain radiates below the knee or with numbness'],
  },
  {
    id: 'achilles-calf',
    group: 'Joints & injuries', aliases: ['achilles', 'tendinopathy', 'heel cord'],
    label: 'Achilles or calf pain',
    phases: [{ weeks: 3, avoid: ['sprint', 'impact'], caution: ['running'] }],
    always: [],
    care: ['Slow calf raises (bent and straight knee) most days', 'Avoid hills and speed until pain is 3/10 or less the next morning'],
  },
  {
    id: 'plantar-heel',
    group: 'Joints & injuries', aliases: ['plantar fasciitis', 'heel pain', 'arch pain', 'foot pain'],
    label: 'Heel or arch pain (plantar fasciitis)',
    phases: [{ weeks: 4, avoid: ['impact'], caution: ['running', 'sprint'] }],
    always: [],
    care: ['First steps in the morning are the best gauge: track them', 'Supportive shoes at home; calf and foot strengthening'],
  },
  {
    id: 'ankle-sprain',
    group: 'Joints & injuries', aliases: ['rolled ankle', 'twisted ankle', 'ankle'],
    label: 'Recent ankle sprain',
    phases: [{ weeks: 3, avoid: ['impact', 'sprint', 'contact'], caution: ['running'] }],
    always: [],
    care: ['Balance work daily', 'Consider bracing for football for 6–12 months'],
  },
  {
    id: 'hip',
    group: 'Joints & injuries', aliases: ['hip pain', 'hip flexor', 'glute pain', 'trochanteric', 'bursitis'],
    label: 'Hip pain',
    phases: [{ weeks: 4, avoid: ['deep-hip-flexion-loaded', 'impact'], caution: ['running', 'sprint'] }],
    always: [],
    care: ['See a clinician if pain is in the groin, at night, or makes you limp'],
  },
  {
    id: 'shoulder',
    group: 'Joints & injuries', aliases: ['shoulder'],
    label: 'Shoulder pain',
    phases: [{ weeks: 4, avoid: ['overhead'], caution: [] }],
    always: [],
    care: [],
  },
  {
    id: 'apt',
    group: 'Back & neck', aliases: ['pelvic tilt', 'posture', 'swayback', 'tight hip flexors', 'lordosis'],
    label: 'Anterior pelvic tilt / tight hip flexors',
    phases: [],
    always: [],
    caution: ['lumbar-extension-loaded'],
    emphasis: ['glute-bridge', 'split-hip-flexor', 'wall-pelvic-tilt', 'split-squat', 'front-plank', 'pallof'],
    care: ['Daily 10-min posture routine counts as a win', 'Break up long sitting every 45–60 min'],
  },
  {
    id: 'tailbone-wound',
    group: 'After surgery', aliases: ['tailbone', 'coccyx', 'sacral wound', 'wound', 'cyst surgery'],
    label: 'Healing wound near the tailbone (e.g. after surgery there)',
    phases: [
      { weeks: 6, avoid: ['sacral-pressure', 'seated', 'cleft-friction', 'contact'], caution: ['supine', 'deep-hip-flexion-loaded'] },
      { weeks: 12, avoid: ['cleft-friction', 'contact'], caution: ['sacral-pressure', 'seated', 'supine'] },
    ],
    always: [],
    care: ['Shower soon after training; pat the area fully dry', 'Breathable, moisture-wicking underwear', 'Stop if sharp pulling, warmth, redness, swelling or drainage: contact your surgeon'],
  },
];

// The original ten stay first (they're the most common); the searchable list adds the rest.
GUARDRAIL_TEMPLATES.push(...CONDITIONS);
export const TEMPLATE_BY_ID = Object.fromEntries(GUARDRAIL_TEMPLATES.map((g) => [g.id, g]));
export const CONDITION_GROUPS = [...new Set(GUARDRAIL_TEMPLATES.map((g) => g.group).filter(Boolean))];
export const COMMON_IDS = ['knee-sensitive', 'low-back', 'new-to-running', 'plantar-heel', 'achilles-calf', 'hypertension', 'asthma', 'type2-diabetes', 'shin-splints', 'it-band', 'rotator-cuff', 'pregnancy'];

// Search by name, other names and group: "acl", "plantar", "bp", "pregnant".
const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'()/,.-]/g, ' ').replace(/\s+/g, ' ').trim();
export function searchConditions(q, limit = 12) {
  const words = fold(q).split(' ').filter(Boolean);
  if (!words.length) return [];
  const scored = [];
  for (const g of GUARDRAIL_TEMPLATES) {
    const name = fold(g.label).split(' '), al = (g.aliases || []).flatMap((a) => fold(a).split(' ')), grp = fold(g.group).split(' ');
    let total = 0;
    for (const w of words) {
      const q1 = name.includes(w) ? 0 : name.some((t) => t.startsWith(w)) ? 1 : al.includes(w) ? 1.5 : al.some((t) => t.startsWith(w)) ? 2.5 : grp.some((t) => t.startsWith(w)) ? 3.5 : null;
      if (q1 == null) { total = null; break; }
      total += q1;
    }
    if (total != null) scored.push([total + g.label.length / 300, g]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, g]) => g);
}

export const TAG_LABELS = {
  'sacral-pressure': 'pressure on the tailbone',
  seated: 'sitting on a hard seat or saddle',
  'cleft-friction': 'repeated friction at the tailbone (rowing, cycling, sit-ups)',
  supine: 'lying on your back',
  kneeling: 'kneeling',
  'deep-knee-flexion': 'deep knee bends',
  'deep-hip-flexion-loaded': 'deep loaded squats',
  'spinal-flexion-loaded': 'loaded crunching',
  'lumbar-extension-loaded': 'loaded low-back arching',
  impact: 'jumps and hops',
  running: 'running',
  overhead: 'overhead moves (pressing, serving, smashing)',
  contact: 'contact and slide tackles',
  sprint: 'sprints and hard intervals',
  'wrist-load': 'weight on your hands (push-ups, hand planks)',
  'heavy-strain': 'heavy lifts with breath-holding strain',
  'single-leg-balance': 'single-leg balance moves',
};

// Resolve the user's guardrails into the tags blocked / flagged on a given date.
export function activeRestrictions(guardrails = [], date) {
  const avoid = new Set(), caution = new Set(), notes = [], checkIns = [], emphasis = new Set(), food = [], flags = [];
  for (const raw of guardrails) {
    const g = { ...(TEMPLATE_BY_ID[raw.templateId] || {}), ...raw };
    if (g.active === false) continue;
    if ((g.from && date < g.from) || (g.until && date > g.until)) continue;
    const start = g.start || date;
    const days = Math.round((new Date(date) - new Date(start)) / 86400000);
    const weeks = days / 7;
    let w = 0, inPhase = null;
    for (const p of g.phases || []) { w += p.weeks; if (weeks < w) { inPhase = p; break; } }
    (inPhase?.avoid || []).forEach((t) => avoid.add(t));
    (inPhase?.caution || g.caution || []).forEach((t) => caution.add(t));
    (g.always || []).forEach((t) => avoid.add(t));
    (g.emphasis || []).forEach((t) => emphasis.add(t));
    // Check-in items (keys in checkins.js): the condition's own list, else the standard one for it.
    for (const k of [...(g.checkIns || CONDITION_CHECKINS[g.templateId || g.id] || []), ...(g.checkIn?.key ? [g.checkIn.key] : [])]) if (!checkIns.includes(k)) checkIns.push(k);
    (g.care || []).forEach((c) => notes.push(c));
    (g.food || []).forEach((c) => food.push(c));
    (g.redFlags || []).forEach((c) => flags.push(c));
  }
  return { avoid, caution, notes, checkIns, emphasis, food: [...new Set(food)], flags: [...new Set(flags)] };
}
