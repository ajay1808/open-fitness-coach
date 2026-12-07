// Jack Daniels' VDOT model (Daniels & Gilbert): estimate fitness from a recent effort,
// then derive training paces and equivalent race times.

const vo2At = (v) => -4.6 + 0.182258 * v + 0.000104 * v * v; // v in m/min
const pctMax = (t) => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t); // t in min

export function vdot(distM, timeSec) {
  if (!distM || !timeSec) return null;
  const t = timeSec / 60;
  const v = distM / t;
  return vo2At(v) / pctMax(t);
}

function velocityForVo2(vo2) {
  const a = 0.000104, b = 0.182258, c = -(4.6 + vo2);
  return (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a);
}

// seconds per km at a fraction of VDOT
const paceAt = (vd, frac) => 1000 / velocityForVo2(vd * frac) * 60;

export function trainingPaces(vd) {
  if (!vd) return null;
  return {
    easy: [paceAt(vd, 0.70), paceAt(vd, 0.62)], // [fast, slow] sec/km
    long: [paceAt(vd, 0.68), paceAt(vd, 0.60)],
    marathon: [paceAt(vd, 0.80), paceAt(vd, 0.78)],
    threshold: [paceAt(vd, 0.88), paceAt(vd, 0.86)],
    interval: [paceAt(vd, 0.98), paceAt(vd, 0.96)],
  };
}

export function predictTime(vd, distM) {
  if (!vd) return null;
  let lo = distM / 1000 * 120, hi = distM / 1000 * 900; // 2:00–15:00 per km
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (vdot(distM, mid) > vd) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export const fmtPace = (secPerKm, units = 'metric') => {
  if (!secPerKm || !isFinite(secPerKm)) return '–';
  const s = units === 'imperial' ? secPerKm * 1.609344 : secPerKm;
  const t = Math.round(s); // round first, so 7:59.7 becomes 8:00, not 7:00
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}${units === 'imperial' ? '/mi' : '/km'}`;
};

// Best VDOT from recent runs (last ~6 weeks), using efforts of 3 km+ only.
export function currentVdot(runs, profile) {
  const cands = runs.filter((r) => r.run?.distKm >= 3 && r.run?.timeSec).map((r) => vdot(r.run.distKm * 1000, r.run.timeSec));
  const pr = profile?.fitness?.recentRun;
  if (pr?.distKm && pr?.timeSec) cands.push(vdot(pr.distKm * 1000, pr.timeSec));
  return cands.length ? Math.max(...cands) : null;
}
