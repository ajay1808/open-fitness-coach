// Guardrail templates for common health constraints. The user picks any that apply, can edit the
// dates, and can add their own. These are conservative training defaults, not medical advice:
// the app always tells the user to follow their own clinician.
// phases: list of { untilWeek, avoid, caution } relative to the start date. After the last phase,
// only `always` tags stay blocked.

export const GUARDRAIL_TEMPLATES = [
  // Most common first. Pick any that apply; each can be edited, dated, or turned off.
  {
    id: 'new-to-running',
    label: 'Returning to running after a long break',
    phases: [{ weeks: 4, avoid: ['sprint', 'impact'], caution: ['running'] }],
    always: [],
    care: ['Use run-walk intervals: tendons adapt slower than lungs'],
  },
  {
    id: 'knee-sensitive',
    label: 'Sensitive knees (kneecap pain, patellar tendon)',
    phases: [{ weeks: 4, avoid: ['kneeling', 'deep-knee-flexion', 'impact'], caution: ['running'] }],
    always: ['kneeling'],
    checkIn: { key: 'knee', label: 'Knee pain (0–10)', scale: 10 },
    care: ['Pain up to 3/10 during exercise that settles within 24 h is acceptable', 'Isometrics (wall sits) can calm tendon pain'],
  },
  {
    id: 'low-back',
    label: 'Low-back pain (non-specific)',
    phases: [{ weeks: 4, avoid: ['spinal-flexion-loaded', 'lumbar-extension-loaded'], caution: ['impact'] }],
    always: [],
    care: ['Keep moving: walking is good medicine', 'See a clinician if pain radiates below the knee or with numbness'],
  },
  {
    id: 'achilles-calf',
    label: 'Achilles or calf pain',
    phases: [{ weeks: 3, avoid: ['sprint', 'impact'], caution: ['running'] }],
    always: [],
    checkIn: { key: 'achilles', label: 'Achilles pain (0–10)', scale: 10 },
    care: ['Slow calf raises (bent and straight knee) most days', 'Avoid hills and speed until pain is 3/10 or less the next morning'],
  },
  {
    id: 'plantar-heel',
    label: 'Heel or arch pain (plantar fasciitis)',
    phases: [{ weeks: 4, avoid: ['impact'], caution: ['running', 'sprint'] }],
    always: [],
    care: ['First steps in the morning are the best gauge: track them', 'Supportive shoes at home; calf and foot strengthening'],
  },
  {
    id: 'ankle-sprain',
    label: 'Recent ankle sprain',
    phases: [{ weeks: 3, avoid: ['impact', 'sprint', 'contact'], caution: ['running'] }],
    always: [],
    care: ['Balance work daily', 'Consider bracing for football for 6–12 months'],
  },
  {
    id: 'hip',
    label: 'Hip pain',
    phases: [{ weeks: 4, avoid: ['deep-hip-flexion-loaded', 'impact'], caution: ['running', 'sprint'] }],
    always: [],
    care: ['See a clinician if pain is in the groin, at night, or makes you limp'],
  },
  {
    id: 'shoulder',
    label: 'Shoulder pain',
    phases: [{ weeks: 4, avoid: ['overhead'], caution: [] }],
    always: [],
    care: [],
  },
  {
    id: 'apt',
    label: 'Anterior pelvic tilt / tight hip flexors',
    phases: [],
    always: [],
    caution: ['lumbar-extension-loaded'],
    emphasis: ['glute-bridge', 'split-hip-flexor', 'wall-pelvic-tilt', 'split-squat', 'front-plank', 'pallof'],
    care: ['Daily 10-min posture routine counts as a win', 'Break up long sitting every 45–60 min'],
  },
  {
    id: 'tailbone-wound',
    label: 'Healing wound near the tailbone (e.g. after surgery there)',
    phases: [
      { weeks: 6, avoid: ['sacral-pressure', 'seated', 'cleft-friction', 'contact'], caution: ['supine', 'deep-hip-flexion-loaded'] },
      { weeks: 12, avoid: ['cleft-friction', 'contact'], caution: ['sacral-pressure', 'seated', 'supine'] },
    ],
    always: [],
    checkIn: { key: 'scar', label: 'Wound check', options: ['ok', 'tender', 'red/warm', 'drainage'] },
    care: ['Shower soon after training; pat the area fully dry', 'Breathable, moisture-wicking underwear', 'Stop if sharp pulling, warmth, redness, swelling or drainage: contact your surgeon'],
  },
];

export const TEMPLATE_BY_ID = Object.fromEntries(GUARDRAIL_TEMPLATES.map((g) => [g.id, g]));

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
  overhead: 'overhead pressing',
  contact: 'contact and slide tackles',
  sprint: 'sprinting',
};

// Resolve the user's guardrails into the tags blocked / flagged on a given date.
export function activeRestrictions(guardrails = [], date) {
  const avoid = new Set(), caution = new Set(), notes = [], checkIns = [], emphasis = new Set();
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
    if (g.checkIn) checkIns.push(g.checkIn);
    (g.care || []).forEach((c) => notes.push(c));
  }
  return { avoid, caution, notes, checkIns, emphasis };
}
