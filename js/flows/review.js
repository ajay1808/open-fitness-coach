// The coach's weekly review: written now (full price), or queued through the AI company's batch API
// at half price and collected whenever the app opens (usually within the hour). Optionally queued
// by itself every Monday for the week before (Settings → AI coach; a setting on this device, like
// the key that pays for it).
import * as store from '../store.js';
import * as app from '../app.js';
import * as ai from '../ai.js';
import { weeklyReview } from '../engine/coach.js';
import { today, addDays, mondayOf } from '../lib/dates.js';
import { round } from '../lib/html.js';

// The week ending on `end`, in the shape the review prompt takes.
export function reviewData(end) {
  const rev = weeklyReview({ end, meals: store.between('meal', addDays(end, -13), addDays(end, 1)), workouts: app.workouts(), metrics: app.metrics(), plan: store.between('plan', addDays(end, -13), addDays(end, 1)),
    targetsFor: app.targetsFor, race: app.goalRace(), vdotNow: app.history().vdot, since: app.profile()?.startDate });
  const { perDay, ...slim } = rev;
  return { ...slim, days: perDay.map((d) => ({ date: d.date, logged: d.logged, kcal: round(d.totals.kcal), protein: round(d.totals.protein), fiber: round(d.totals.fiber) })) };
}

const save = (end, text, costUsd, batch = false) => store.put({ id: `review-${end}`, kind: 'review', date: end, text, costUsd, ...(batch ? { batch: true } : {}) });
export const reviewFor = (end) => store.get(`review-${end}`);
// The newest review covering a week that ends within 6 days of `end` (a Monday review shows all week).
export const latestReview = (end) => reviewFor(end) || store.all('review').filter((r) => r.date <= end && r.date >= addDays(end, -6)).sort((a, b) => b.date.localeCompare(a.date))[0] || null;
export const pendingReview = () => ai.pendingJobs('review')[0] || null;

export async function writeNow(end) {
  const r = await ai.reviewNarrative(reviewData(end), app.aiContext());
  return save(end, r.text, r.costUsd);
}
export async function writeLater(end) {
  const { job } = await ai.reviewNarrative(reviewData(end), app.aiContext(), { batch: true, ref: end });
  return job;
}

// Collect finished jobs. Returns { done, failed } counts (0/0 when nothing was waiting).
export async function collect() {
  if (!ai.pendingJobs().length) return { done: 0, failed: 0 };
  const { done, failed } = await ai.checkJobs();
  for (const d of done) if (d.job.purpose === 'review' && d.text) await save(d.job.ref, d.text, d.costUsd, true);
  return { done: done.length, failed: failed.length };
}

export const autoReview = () => !!store.local('autoReview');
export const setAutoReview = (on) => store.setLocal('autoReview', !!on);

// On open: collect what's ready, then (if turned on) queue last week's review on or after Monday.
export async function onOpen() {
  if (!ai.hasKey()) return null;
  const got = await collect();
  if (!autoReview() || !ai.canBatch()) return got;
  const end = addDays(mondayOf(today()), -1); // last Sunday
  if (reviewFor(end) || pendingReview()) return got;
  const active = store.between('meal', addDays(end, -6), end).length + store.between('workout', addDays(end, -6), end).length;
  if (active < 3) return got; // not enough logged to review
  await writeLater(end);
  return got;
}
