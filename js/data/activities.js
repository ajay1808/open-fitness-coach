// Main activities. The one a person picks names the fourth tab (Run, Badminton, Ride, Fitness…),
// decides what that screen shows, and shapes the sport sessions in the plan. Running keeps its own
// screen (weather + routes); everything else uses the activity screen (views/activity.js).
//
// view:     'run' = the running screen; 'activity' = the general one
// outdoor:  weather matters (the screen shows the forecast for the next session)
// sessions: what each of its days becomes, in order through the week; the last one is the "big"
//           session (match, long ride…). hard: counts as a hard day for the planner.
// prevent:  the warm-up / injury-prevention session template (exercises.js) used while ramping up
// warmup:   the 8-10 minute warm-up before each session
// tags:     movement tags (guardrails.js) the activity involves. If a health condition blocks one,
//           games turn into skills sessions until it's cleared.
// Contributions welcome: add a sport, with a public source for its warm-up or prevention advice.

const A = (id, label, group, o = {}) => ({ id, label, group, tab: o.tab || label, icon: o.icon || 'ball', view: o.view || 'activity', aliases: o.aliases || [], outdoor: !!o.outdoor,
  sessions: o.sessions || [{ name: 'Practice', min: 60 }, { name: 'Match', min: 75, hard: true }], prevent: o.prevent || 'sport-general', warmup: o.warmup || GENERAL_WARMUP,
  tags: o.tags || ['running', 'sprint'], soft: o.soft || ['contact'], ramp: o.ramp ?? 2, events: o.events || 'Tournaments and matches', note: o.note || '' });

const GENERAL_WARMUP = ['Easy jog or skips, 3 min', 'Leg swings and hip circles', 'World’s greatest stretch, 3 per side', '3 short build-up efforts'];
const RACKET_WARMUP = ['Easy jog or skipping, 3 min', 'Arm circles and band external rotation, 2 × 10', 'Lunges with reach, 5 per side', 'Split-steps and shadow footwork, 2 min', 'Easy rally, building up'];
const COURT_WARMUP = ['Easy jog and side shuffles, 3 min', 'Leg swings and hip circles', 'Pogo hops and single-leg landings, 2 × 5', '3 build-up sprints with stops'];
const FIELD_WARMUP = ['FIFA 11+ running part, 8 min', 'Planks and single-leg balance', '3 build-up sprints with cuts'];

export const ACTIVITIES = [
  // Running & endurance
  A('run', 'Running', 'Running & endurance', { tab: 'Run', icon: 'run', view: 'run', outdoor: true, aliases: ['jogging', 'marathon', '5k', 'half marathon', 'trail running'], tags: ['running'], events: 'Races' }),
  A('walk', 'Walking', 'Running & endurance', { tab: 'Walk', icon: 'activity', outdoor: true, aliases: ['brisk walking', 'steps', 'rucking'], tags: [], prevent: 'mobility',
    sessions: [{ name: 'Brisk walk', min: 40, sub: 'Brisk enough that talking takes a little effort' }, { name: 'Long walk', min: 75, sub: 'Hills or a longer route at an easy pace' }], warmup: ['Start easy for 5 minutes', 'Ankle circles and calf stretch'], events: 'Walking events', ramp: 0 }),
  A('hike', 'Hiking', 'Running & endurance', { tab: 'Hike', icon: 'route', outdoor: true, aliases: ['trekking', 'backpacking', 'mountains'], tags: ['impact'], prevent: 'strength-lower',
    sessions: [{ name: 'Brisk walk or stairs', min: 45, sub: 'Hills, stairs or incline treadmill' }, { name: 'Hike', min: 150, hard: true, sub: 'Steady pace you could keep all day' }], warmup: ['Start easy for 10 minutes', 'Calf and hip-flexor stretch'], events: 'Trips and challenges', ramp: 0 }),
  A('cycle', 'Cycling', 'Running & endurance', { tab: 'Ride', icon: 'activity', outdoor: true, aliases: ['bike', 'biking', 'road cycling', 'spin', 'peloton', 'mtb', 'mountain bike'], tags: ['seated', 'cleft-friction'], prevent: 'strength-lower',
    sessions: [{ name: 'Steady ride', min: 60, sub: 'Easy, conversational effort' }, { name: 'Intervals', min: 60, hard: true, sub: 'After a warm-up: 5 × 3 min hard, 3 min easy' }, { name: 'Long ride', min: 120, hard: true, sub: 'Easy pace; eat and drink every 30–45 min' }],
    warmup: ['10 minutes easy spinning', 'Hip-flexor and glute stretch after'], events: 'Rides and events', ramp: 0 }),
  A('swim', 'Swimming', 'Running & endurance', { tab: 'Swim', icon: 'drop', aliases: ['pool', 'laps', 'open water'], tags: ['overhead'], prevent: 'swim-dryland',
    sessions: [{ name: 'Technique swim', min: 40, sub: 'Drills, then easy laps' }, { name: 'Endurance swim', min: 50, hard: true, sub: 'Longer repeats with short rests' }],
    warmup: ['Band pull-aparts and external rotation, 2 × 10', 'Arm swings', '200 m easy, mixed strokes'], events: 'Meets and open-water events', ramp: 0 }),
  A('row', 'Rowing', 'Running & endurance', { tab: 'Row', icon: 'activity', aliases: ['erg', 'crew', 'kayak', 'paddling'], tags: ['seated', 'cleft-friction'], prevent: 'strength-full',
    sessions: [{ name: 'Steady row', min: 40, sub: 'Long, easy strokes' }, { name: 'Intervals', min: 45, hard: true, sub: '6 × 500 m hard, 2 min easy' }], warmup: ['5 minutes easy rowing', 'Hip hinge drill'], events: 'Regattas', ramp: 0 }),
  A('triathlon', 'Triathlon', 'Running & endurance', { tab: 'Tri', icon: 'activity', outdoor: true, aliases: ['duathlon', 'ironman'], tags: ['running', 'seated'], prevent: 'swim-dryland',
    sessions: [{ name: 'Swim', min: 45 }, { name: 'Bike', min: 75 }, { name: 'Brick (bike, then run)', min: 90, hard: true }], events: 'Races' }),

  // Racket sports
  A('badminton', 'Badminton', 'Racket sports', { icon: 'zap', aliases: ['shuttle', 'shuttlecock'], tags: ['sprint', 'impact', 'overhead', 'single-leg-balance'], prevent: 'racket-prevention', warmup: RACKET_WARMUP,
    sessions: [{ name: 'Footwork and stroke practice', min: 60, sub: 'Shadow footwork, drills, then rallies' }, { name: 'Match play', min: 90, hard: true, sub: 'Games with rest between' }] }),
  A('tennis', 'Tennis', 'Racket sports', { icon: 'zap', aliases: ['lawn tennis'], outdoor: true, tags: ['sprint', 'overhead', 'single-leg-balance'], prevent: 'racket-prevention', warmup: RACKET_WARMUP,
    sessions: [{ name: 'Drills and serve practice', min: 60 }, { name: 'Match play', min: 90, hard: true }] }),
  A('pickleball', 'Pickleball', 'Racket sports', { icon: 'zap', aliases: ['paddle'], outdoor: true, tags: ['sprint', 'single-leg-balance'], prevent: 'racket-prevention', warmup: RACKET_WARMUP,
    sessions: [{ name: 'Drills and dinking', min: 60 }, { name: 'Open play', min: 90, hard: true }], ramp: 1 }),
  A('squash', 'Squash or padel', 'Racket sports', { tab: 'Squash', icon: 'zap', aliases: ['padel', 'racquetball'], tags: ['sprint', 'impact', 'single-leg-balance'], prevent: 'racket-prevention', warmup: RACKET_WARMUP,
    sessions: [{ name: 'Drills and solo practice', min: 45 }, { name: 'Match play', min: 60, hard: true }] }),
  A('table-tennis', 'Table tennis', 'Racket sports', { tab: 'Table tennis', icon: 'zap', aliases: ['ping pong'], tags: ['single-leg-balance'], prevent: 'racket-prevention', warmup: ['Arm circles', 'Side shuffles, 2 min', 'Easy rally'],
    sessions: [{ name: 'Drill practice', min: 60 }, { name: 'Match play', min: 90 }], ramp: 0 }),

  // Team sports
  A('football', 'Football (soccer)', 'Team sports', { tab: 'Football', icon: 'ball', outdoor: true, aliases: ['soccer', 'futsal', '5-a-side', 'five a side'], tags: ['running', 'sprint', 'contact', 'impact'], prevent: 'football-skills', warmup: FIELD_WARMUP, ramp: 4,
    sessions: [{ name: 'Skills and fitness', min: 60, sub: 'FIFA 11+, ball work, small-sided games' }, { name: 'Game', min: 75, hard: true, sub: 'Warm up with FIFA 11+ first' }] }),
  A('basketball', 'Basketball', 'Team sports', { icon: 'ball', aliases: ['hoops', 'pickup basketball'], tags: ['running', 'sprint', 'impact', 'contact', 'single-leg-balance'], prevent: 'court-prevention', warmup: COURT_WARMUP, ramp: 3,
    sessions: [{ name: 'Shooting and skills', min: 60 }, { name: 'Pickup games', min: 90, hard: true }] }),
  A('volleyball', 'Volleyball', 'Team sports', { icon: 'ball', aliases: ['beach volleyball'], tags: ['impact', 'overhead', 'sprint'], prevent: 'court-prevention', warmup: COURT_WARMUP, ramp: 2,
    sessions: [{ name: 'Passing and serving practice', min: 60 }, { name: 'Games', min: 90, hard: true }] }),
  A('cricket', 'Cricket', 'Team sports', { icon: 'ball', outdoor: true, aliases: ['nets', 'bowling', 'batting'], tags: ['sprint', 'overhead'], prevent: 'sport-general', warmup: ['Easy jog, 3 min', 'Arm circles and band rotation', 'Lunges and side shuffles', 'Throws building up'],
    sessions: [{ name: 'Nets and fielding', min: 90 }, { name: 'Match', min: 180, hard: true }] }),
  A('hockey', 'Hockey', 'Team sports', { icon: 'ball', outdoor: true, aliases: ['field hockey', 'ice hockey'], tags: ['running', 'sprint', 'contact'], prevent: 'football-skills', warmup: FIELD_WARMUP, ramp: 3 }),
  A('rugby', 'Rugby or American football', 'Team sports', { tab: 'Rugby', icon: 'ball', outdoor: true, aliases: ['american football', 'flag football', 'touch rugby'], tags: ['running', 'sprint', 'contact', 'impact'], prevent: 'football-skills', warmup: FIELD_WARMUP, ramp: 4, soft: [] }),
  A('ultimate', 'Ultimate frisbee', 'Team sports', { tab: 'Ultimate', icon: 'ball', outdoor: true, aliases: ['frisbee', 'disc'], tags: ['running', 'sprint', 'impact'], prevent: 'court-prevention', warmup: COURT_WARMUP }),
  A('baseball', 'Baseball or softball', 'Team sports', { tab: 'Baseball', icon: 'ball', outdoor: true, aliases: ['softball'], tags: ['sprint', 'overhead'], prevent: 'sport-general' }),

  // Gym, studio and more
  A('fitness', 'General fitness', 'Gym, studio and more', { tab: 'Fitness', icon: 'heart', aliases: ['gym', 'health', 'weight loss', 'stay fit', 'generic', 'none'], tags: [], prevent: 'mobility', sessions: [], events: 'Challenges and events', ramp: 0,
    note: 'Strength, cardio and mobility, without a sport. Add a sport any time.' }),
  A('cardio', 'Cardio (any kind)', 'Gym, studio and more', { tab: 'Cardio', icon: 'heart', aliases: ['aerobic', 'conditioning', 'elliptical', 'treadmill', 'stairs'], tags: [], prevent: 'mobility', ramp: 1, warmup: ['5 minutes easy'],
    sessions: [{ name: 'Steady cardio', min: 35, sub: 'Brisk walk, bike, elliptical or swim, at a pace you could talk at' }, { name: 'Intervals', min: 30, hard: true, sub: 'After a warm-up: 6 × 1 min hard, 2 min easy' }] }),
  A('strength', 'Strength training', 'Gym, studio and more', { tab: 'Lift', icon: 'train', aliases: ['weightlifting', 'bodybuilding', 'powerlifting', 'lifting'], tags: [], prevent: 'mobility', sessions: [], events: 'Meets', ramp: 0 }),
  A('yoga', 'Yoga or Pilates', 'Gym, studio and more', { tab: 'Yoga', icon: 'leaf', aliases: ['pilates', 'stretching', 'barre'], tags: ['wrist-load'], prevent: 'mobility', warmup: ['Easy breathing and cat-cow', 'Gentle sun salutations'],
    sessions: [{ name: 'Class or flow', min: 60 }], events: 'Workshops', ramp: 0 }),
  A('climb', 'Climbing', 'Gym, studio and more', { tab: 'Climb', icon: 'route', aliases: ['bouldering', 'rock climbing'], tags: ['overhead', 'wrist-load'], prevent: 'swim-dryland', warmup: ['Arm circles and band rotation', 'Easy traverse, 5 min', 'Easy problems building up'],
    sessions: [{ name: 'Technique session', min: 75 }, { name: 'Projecting', min: 90, hard: true }] }),
  A('martial', 'Martial arts or boxing', 'Gym, studio and more', { tab: 'Training', icon: 'zap', aliases: ['boxing', 'mma', 'karate', 'judo', 'bjj', 'taekwondo', 'kickboxing', 'muay thai'], tags: ['contact', 'impact', 'sprint'], soft: [], prevent: 'sport-general',
    sessions: [{ name: 'Technique class', min: 60 }, { name: 'Sparring or conditioning', min: 60, hard: true }] }),
  A('dance', 'Dance', 'Gym, studio and more', { icon: 'activity', aliases: ['zumba', 'salsa', 'ballet', 'hip hop'], tags: ['impact', 'single-leg-balance'], prevent: 'court-prevention', warmup: ['Easy movement to music, 5 min', 'Ankle and hip circles'],
    sessions: [{ name: 'Class', min: 60 }], events: 'Performances', ramp: 0 }),
  A('ski', 'Skiing or snowboarding', 'Gym, studio and more', { tab: 'Ski', icon: 'activity', outdoor: true, aliases: ['snowboard', 'ski'], tags: ['impact', 'single-leg-balance'], prevent: 'strength-lower',
    sessions: [{ name: 'Ski-fit circuit', min: 40, sub: 'Squats, lunges, side hops and balance' }], events: 'Ski trips', ramp: 0 }),
  A('golf', 'Golf', 'Gym, studio and more', { icon: 'flag', outdoor: true, tags: [], prevent: 'mobility', warmup: ['Thoracic rotations', 'Hip circles', 'Easy swings building up'],
    sessions: [{ name: 'Range and short game', min: 60 }, { name: 'Round', min: 240 }], events: 'Tournaments', ramp: 0 }),
];
export const ACTIVITY_BY_ID = Object.fromEntries(ACTIVITIES.map((a) => [a.id, a]));
export const ACTIVITY_GROUPS = [...new Set(ACTIVITIES.map((a) => a.group))];

const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’'()/,.-]/g, ' ').replace(/\s+/g, ' ').trim();
export function searchActivities(q) {
  const t = fold(q);
  if (!t) return ACTIVITIES;
  return ACTIVITIES.filter((a) => fold(`${a.label} ${a.aliases.join(' ')} ${a.group}`).includes(t));
}

// A sport the person typed that isn't listed: same shape, general sessions.
export const customActivity = (name) => A('custom', String(name || 'My sport').slice(0, 30), 'Your own', { tab: String(name || 'Sport').slice(0, 12) });

// The person's main activity. Older profiles: running if they run, else their first sport, else
// general fitness.
export function mainActivity(p = {}) {
  if (p.main?.id === 'custom') return customActivity(p.main.name);
  if (p.main?.id && ACTIVITY_BY_ID[p.main.id]) return ACTIVITY_BY_ID[p.main.id];
  const focus = p.focus?.length ? p.focus : ['run', 'strength'];
  if (focus.includes('run')) return ACTIVITY_BY_ID.run;
  const sp = (p.sports || []).find((s) => s.active !== false);
  if (sp) return activityFor(sp.name);
  return ACTIVITY_BY_ID.fitness;
}

// A sport entry ({ name, activityId }) → its activity, matching older free-text names too.
export function activityFor(name = '', id = null) {
  if (id && ACTIVITY_BY_ID[id]) return ACTIVITY_BY_ID[id];
  const t = fold(name);
  return ACTIVITIES.find((a) => a.id !== 'fitness' && (fold(a.label) === t || fold(a.tab) === t || a.aliases.some((x) => fold(x) === t)))
    || ACTIVITIES.find((a) => a.id !== 'fitness' && t && fold(`${a.label} ${a.aliases.join(' ')}`).split(' ').includes(t.split(' ')[0]))
    || customActivity(name);
}

// ---------- workout catalog: logging and cross-training ----------
// Every kind of workout you can log, and the ones the plan can swap in when running isn't wise
// (pain, a guardrail, travel, ice). Calories use MET values from the Compendium of Physical
// Activities (Ainsworth 2011; Herrmann 2024 update) at a typical training effort; they are
// estimates, and a watch's own number wins when there is one.
//   met:    energy cost at a typical effort (1 = sitting still)
//   dist:   'km' | 'm' | null: whether distance is worth logging, and in what
//   impact: 0 none, 1 low, 2 moderate, 3 high (running)
//   needs:  equipment or access it takes (profile.equipment), any one of them; [] = nothing
//   runLike: how much running fitness it keeps (aerobic transfer, 0–1): used to rank substitutes
//   eq:     minutes of it that stand in for 1 minute of easy running (cycling needs longer)
//   tags:   movement tags (guardrails.js) it involves
const W = (id, label, o) => ({ id, label, icon: o.icon || 'activity', group: o.group || 'Cardio', met: o.met, dist: o.dist ?? null, impact: o.impact ?? 1, needs: o.needs || [], runLike: o.runLike ?? 0.3,
  eq: o.eq ?? 1, tags: o.tags || [], aliases: o.aliases || [], how: o.how || '', type: o.type || 'cross', sport: o.sport || null });
export const WORKOUTS = [
  W('run', 'Run', { icon: 'run', group: 'Running', met: 9.8, dist: 'km', impact: 3, runLike: 1, tags: ['running'], type: 'run', aliases: ['jog', 'treadmill run', 'trail run'] }),
  W('walk', 'Walk', { icon: 'activity', group: 'Running', met: 4.3, dist: 'km', impact: 1, runLike: 0.35, eq: 1.6, type: 'walk', aliases: ['brisk walk', 'rucking'], how: 'Brisk enough that talking takes a little effort' }),
  W('incline-walk', 'Incline walk', { group: 'Running', met: 5.3, dist: 'km', impact: 1, needs: ['treadmill', 'gym'], runLike: 0.55, eq: 1.25, aliases: ['treadmill walk', 'incline treadmill'], how: 'Treadmill at 6–12% incline, a pace you can talk at' }),
  W('hike', 'Hike', { icon: 'route', group: 'Running', met: 6.0, dist: 'km', impact: 2, runLike: 0.5, eq: 1.4, tags: ['impact'], aliases: ['trek'] }),
  W('pool-run', 'Pool running', { icon: 'waves', group: 'Low impact', met: 8.0, impact: 0, needs: ['pool'], runLike: 0.9, eq: 1, aliases: ['aqua jogging', 'deep water running'], how: 'Deep end with a float belt; run with your normal arm and leg action, no touching the floor' }),
  W('elliptical', 'Elliptical', { group: 'Low impact', met: 5.0, impact: 1, needs: ['gym'], runLike: 0.8, eq: 1.1, aliases: ['cross trainer'], how: 'Upright, light grip on the handles, steady cadence' }),
  W('bike', 'Bike ride', { icon: 'bike', group: 'Low impact', met: 7.5, dist: 'km', impact: 0, needs: ['bike'], runLike: 0.6, eq: 1.4, tags: ['seated', 'cleft-friction'], aliases: ['cycling', 'ride', 'road bike', 'mtb'], sport: 'cycle' }),
  W('indoor-bike', 'Indoor bike', { icon: 'bike', group: 'Low impact', met: 7.0, impact: 0, needs: ['bike', 'gym'], runLike: 0.6, eq: 1.4, tags: ['seated', 'cleft-friction'], aliases: ['spin', 'stationary bike', 'peloton', 'trainer'], how: 'Cadence 80–95, resistance so the effort matches the target' }),
  W('swim', 'Swim', { icon: 'waves', group: 'Low impact', met: 7.0, dist: 'm', impact: 0, needs: ['pool'], runLike: 0.5, eq: 1, tags: ['overhead'], aliases: ['laps', 'pool', 'open water'], sport: 'swim', how: 'Any stroke; rest at the wall when you need to' }),
  W('row', 'Rowing machine', { group: 'Low impact', met: 7.0, dist: 'm', impact: 0, needs: ['gym'], runLike: 0.6, eq: 1.1, tags: ['seated', 'cleft-friction'], aliases: ['erg', 'rower', 'concept2'], sport: 'row' }),
  W('stairs', 'Stair climber', { group: 'Low impact', met: 9.0, impact: 1, needs: ['gym'], runLike: 0.7, eq: 1, aliases: ['stairmaster', 'stepmill'] }),
  W('hiit', 'HIIT or circuit', { icon: 'zap', group: 'Gym and classes', met: 8.0, impact: 2, runLike: 0.4, tags: ['impact', 'sprint'], aliases: ['crossfit', 'bootcamp', 'circuit'] }),
  W('jump-rope', 'Jump rope', { icon: 'zap', group: 'Gym and classes', met: 11.8, impact: 3, runLike: 0.5, tags: ['impact'], aliases: ['skipping'] }),
  W('strength', 'Strength', { icon: 'train', group: 'Gym and classes', met: 3.5, impact: 0, runLike: 0, type: 'strength', aliases: ['weights', 'lifting', 'gym'] }),
  W('yoga', 'Yoga', { icon: 'leaf', group: 'Gym and classes', met: 2.5, impact: 0, runLike: 0, tags: ['wrist-load'], type: 'mobility', aliases: ['stretching'] }),
  W('pilates', 'Pilates', { icon: 'leaf', group: 'Gym and classes', met: 3.0, impact: 0, runLike: 0, type: 'mobility', aliases: ['barre', 'reformer'] }),
  W('mobility', 'Mobility', { icon: 'heart', group: 'Gym and classes', met: 2.3, impact: 0, runLike: 0, type: 'mobility', aliases: ['physio exercises', 'rehab'] }),
  W('dance', 'Dance class', { group: 'Gym and classes', met: 5.5, impact: 2, runLike: 0.3, tags: ['impact', 'single-leg-balance'], aliases: ['zumba'] }),
  W('climb', 'Climbing', { icon: 'route', group: 'Outdoors', met: 5.8, impact: 1, runLike: 0.1, tags: ['overhead', 'wrist-load'], aliases: ['bouldering'], sport: 'climb' }),
  W('paddle', 'Kayak or paddleboard', { icon: 'waves', group: 'Outdoors', met: 5.5, dist: 'km', impact: 0, runLike: 0.3, aliases: ['kayak', 'sup', 'canoe'] }),
  W('skate', 'Skating', { group: 'Outdoors', met: 7.5, dist: 'km', impact: 1, needs: ['skates'], runLike: 0.5, tags: ['single-leg-balance'], aliases: ['inline', 'rollerblading', 'ice skating'] }),
  W('ski', 'Skiing', { group: 'Outdoors', met: 5.3, impact: 2, runLike: 0.4, tags: ['impact', 'single-leg-balance'], aliases: ['snowboard'], sport: 'ski' }),
  W('xc-ski', 'Cross-country ski', { group: 'Outdoors', met: 9.0, dist: 'km', impact: 1, needs: ['skis'], runLike: 0.85, eq: 1, aliases: ['nordic ski'] }),
  W('golf', 'Golf', { icon: 'flag', group: 'Outdoors', met: 4.8, impact: 0, runLike: 0.1, aliases: [], sport: 'golf' }),
  // Sports: what the plan's sport sessions log as. met at casual-to-club effort.
  ...[['football', 7.0], ['basketball', 6.5], ['tennis', 7.3], ['badminton', 5.5], ['squash', 7.3], ['pickleball', 4.5], ['table-tennis', 4.0], ['volleyball', 4.0], ['cricket', 4.8], ['hockey', 7.8], ['rugby', 8.3], ['ultimate', 8.0], ['baseball', 5.0], ['martial', 7.0]]
    .map(([id, met]) => { const a = ACTIVITY_BY_ID[id]; return W(`sport-${id}`, a.label, { icon: a.icon, group: 'Sports', met, impact: a.tags.includes('impact') || a.tags.includes('running') ? 2 : 1, runLike: a.tags.includes('running') ? 0.5 : 0.25, tags: a.tags, aliases: a.aliases, type: 'sport', sport: id }); }),
];
export const WORKOUT_BY_ID = Object.fromEntries(WORKOUTS.map((w) => [w.id, w]));
export const WORKOUT_GROUPS = [...new Set(WORKOUTS.map((w) => w.group))];
export function searchWorkouts(q) {
  const t = fold(q);
  return t ? WORKOUTS.filter((w) => fold(`${w.label} ${w.aliases.join(' ')} ${w.group}`).includes(t)) : WORKOUTS;
}
// The catalog entry for a logged workout or planned session.
export function workoutKind(w = {}) {
  if (w.activity && WORKOUT_BY_ID[w.activity]) return WORKOUT_BY_ID[w.activity];
  if (w.sport) return WORKOUTS.find((x) => x.sport === w.sport) || null;
  return WORKOUT_BY_ID[{ race: 'run', rest: 'mobility', sport: '', cross: '' }[w.type] ?? w.type] || null;
}

// Active calories: (MET − 1) × kg × hours, i.e. on top of what the body burns at rest.
export function activeKcal(kind, { min, kg, rpe = null }) {
  if (!kind || !min || !kg) return null;
  const effort = rpe ? Math.min(1.35, Math.max(0.65, 0.55 + rpe * 0.09)) : 1; // RPE 5 ≈ the typical effort
  return Math.round(Math.max(0, kind.met * effort - 1) * kg * (min / 60));
}

// What can stand in for a run today. avoid: movement tags to stay clear of (guardrails + today's
// check-in); equipment: profile.equipment; maxImpact: 3 normally, 1 when it hurts to run.
// Ranked by how much running fitness each keeps, then what's at hand. [{ kind, ok, why }]
// easy: the session it replaces is easy, so all-out formats (HIIT, jump rope) don't fit.
const OUTSIDE = (k) => k.group === 'Outdoors' || ['walk', 'hike', 'bike'].includes(k.id);
export function substitutes({ avoid = new Set(), equipment = [], maxImpact = 3, outdoors = true, easy = false } = {}) {
  const have = (k) => !k.needs.length || k.needs.some((n) => equipment.includes(n));
  return WORKOUTS.filter((k) => k.runLike >= 0.35 && k.type !== 'sport' && k.id !== 'run')
    .map((k) => {
      const blocked = k.tags.filter((t) => avoid.has(t));
      const why = blocked.length ? 'blocked' : k.impact > maxImpact ? 'impact' : !have(k) ? 'equipment' : !outdoors && OUTSIDE(k) ? 'outdoors' : easy && ['hiit', 'jump-rope'].includes(k.id) ? 'too hard' : null;
      return { kind: k, ok: !why, why, blocked };
    })
    .sort((a, b) => (b.ok - a.ok) || (b.kind.runLike - a.kind.runLike));
}
