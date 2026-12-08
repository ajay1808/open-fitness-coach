// Life events (trips, skiing, illness, weddings, busy weeks) reshape the plan around them.
// Rules: the event days replace planned sessions; hard sessions just before move earlier or get
// lighter; the days after ease back in; a key long run that falls inside the event is rescued to
// the closest safe day before it, never squeezed in the day after.
import { addDays, diffDays, range, fmtDate } from '../lib/dates.js';

export const EVENT_TYPES = {
  ski: { label: 'Skiing / snowboarding trip', activity: 'Skiing: counts as leg strength + aerobic work', after: 'legs', diet: 'travel', load: 'hard' },
  hike: { label: 'Hiking trip', activity: 'Hiking: counts as aerobic work', after: 'legs', diet: 'travel', load: 'moderate' },
  travel: { label: 'Travel (work or holiday)', activity: 'Travel: 20–30 min easy run or hotel circuit if you can', after: 'easy', diet: 'travel', load: 'light' },
  party: { label: 'Party / wedding / festival', activity: 'Event day: rest or a short walk', after: 'easy', diet: 'party', load: 'none' },
  illness: { label: 'Illness', activity: 'Rest. Above-the-neck symptoms only: a gentle walk is OK', after: 'return', diet: 'recovery', load: 'none' },
  injury: { label: 'Injury / pain flare', activity: 'Rest the injured area; pain-free cross-training only', after: 'return', diet: 'normal', load: 'none' },
  competition: { label: 'Tournament / competition', activity: 'Competition: warm up well, eat and drink between games', after: 'easy', diet: 'normal', load: 'hard' },
  busy: { label: 'Busy / exam / crunch week', activity: 'Minimum dose: 20 min easy run or 15-min strength circuit', after: 'normal', diet: 'simple', load: 'light' },
  other: { label: 'Other', activity: 'Plan paused', after: 'easy', diet: 'normal', load: 'none' },
};

export const DIET_MODES = {
  travel: ['Protein at every meal: eggs, yogurt, paneer, beans, tofu', 'One fruit or veg per meal', 'Pack 2 protein bars or shakes for the road', 'Alcohol: 0–2 drinks a day, water between each', 'Don’t “save up” calories: eat normally, just simply'],
  party: ['Eat a protein + fiber meal before going (e.g. Greek yogurt bowl)', 'Pick 1–2 treats you really want, skip the rest', 'Alternate every drink with water', 'Next day: back to normal targets. No skipping meals to compensate'],
  recovery: ['Fluids + electrolytes', 'Protein still matters: shakes, yogurt, eggs, dal', 'Easy-to-digest carbs: rice, toast, bananas'],
  simple: ['Default to quick meals: yogurt bowl, protein cereal, burger-in-roti, egg bhurji', 'Batch-cook one big pot of dal or chole on day 1'],
  normal: [],
};

const HARD = (s) => s.hard || s.type === 'race' || (s.type === 'run' && (s.subtype === 'long' || s.subtype === 'quality')) || (s.type === 'strength' && /lower|full/i.test(s.title)) || (s.type === 'sport' && /game/i.test(s.title));

export function applyEvents(sessions, events, { from, end }) {
  let out = [...sessions];
  const warnings = [];
  const evs = events.filter((e) => e.end >= from && e.start <= end && e.status !== 'cancelled').sort((a, b) => a.start.localeCompare(b.start));
  for (const ev of evs) {
    const T = EVENT_TYPES[ev.type] || EVENT_TYPES.other;
    const days = range(ev.start < from ? from : ev.start, ev.end);
    const inside = out.filter((s) => days.includes(s.date));
    const lostLong = inside.find((s) => s.subtype === 'long');
    const lostRace = inside.find((s) => s.type === 'race');
    out = out.filter((s) => !days.includes(s.date));
    if (lostRace) warnings.push(`${ev.title} overlaps ${lostRace.title}. Move the event or skip the race.`);
    days.forEach((date, i) => {
      out.push({ id: `plan-${date}-event`, kind: 'plan', date, type: 'event', eventId: ev.id, title: ev.title, subtitle: T.activity, source: 'engine', status: 'planned', phase: inside[0]?.phase,
        dietMode: T.diet, notes: [...(i === 0 && T.load === 'hard' ? ['Day 1: go easy for the first runs, legs fresh = fewer falls'] : []), ...(ev.notes ? [ev.notes] : [])] });
    });
    // Day before: no hard lower-body session before a leg-heavy trip.
    const before = addDays(ev.start, -1);
    if (T.load === 'hard' || T.load === 'moderate') {
      out = out.map((s) => (s.date === before && s.type === 'strength' && /lower|full/i.test(s.title)
        ? { ...s, type: 'mobility', title: 'Mobility + upper body only', subtitle: `Legs fresh for ${ev.title}`, exercises: (s.exercises || []).filter((x) => !/squat|lunge|rdl|wall|calf|step/i.test(x.exId)), notes: ['Moved: no heavy legs the day before the trip'] }
        : s));
    }
    // Rescue a lost long run to the nearest free day before the event (≥ 2 days after the previous hard session).
    if (lostLong) {
      let placed = false;
      for (let k = 1; k <= 3 && !placed; k++) {
        const d = addDays(ev.start, -k);
        if (d < from) break;
        const dayHard = out.some((s) => s.date === d && HARD(s));
        const prevHard = out.some((s) => HARD(s) && Math.abs(diffDays(s.date, d)) === 1 && s.type !== 'event');
        if (!dayHard && !prevHard) {
          out = out.filter((s) => !(s.date === d && s.type === 'run'));
          out.push({ ...lostLong, id: `plan-${d}-run`, date: d, notes: [...(lostLong.notes || []), `Moved from ${fmtDate(lostLong.date)} because of ${ev.title}`] });
          placed = true;
        }
      }
      if (!placed) warnings.push(`Long run of ${lostLong.targets?.distKm} km dropped for ${ev.title}; next week's long run stays at the same distance instead of growing.`);
    }
    // Days after
    const after1 = addDays(ev.end, 1), after2 = addDays(ev.end, 2);
    out = out.map((s) => {
      if (s.date === after1 && HARD(s) && s.type !== 'race') {
        if (T.after === 'legs' || T.after === 'return') return { ...s, type: 'mobility', subtype: undefined, title: 'Recovery: easy walk + mobility', subtitle: `Back from ${ev.title}`, targets: { durationMin: 25 }, exercises: [], notes: ['Legs need 48 h after a big trip before hard work'] };
        if (T.after === 'easy') return { ...s, subtype: s.type === 'run' ? 'easy' : s.subtype, title: s.type === 'run' ? 'Easy run 25 min' : s.title, notes: [...(s.notes || []), `Eased: day after ${ev.title}`] };
      }
      if (s.date === after2 && T.after === 'return' && HARD(s)) {
        return { ...s, subtype: s.type === 'run' ? 'easy' : s.subtype, title: s.type === 'run' ? 'Easy run 20–30 min' : s.title, notes: [...(s.notes || []), 'Return gradually: 2 easy days per sick/injured day before hard work'] };
      }
      return s;
    });
  }
  return { sessions: out.sort((a, b) => a.date.localeCompare(b.date)), warnings };
}
