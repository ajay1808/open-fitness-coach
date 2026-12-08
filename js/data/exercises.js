// Exercise library. `tags` describe loads that guardrails can block (see guardrails.js):
//  sacral-pressure   load/pressure directly on the tailbone (sit-ups, seated on hard surface, supine on hard floor for long)
//  seated            sitting on a bench/seat/saddle
//  cleft-friction    repeated hip flexion with friction at the tailbone (rowing machine, cycling, sit-ups)
//  supine            lying on your back on the floor/bench
//  kneeling          weight on the knees
//  deep-knee-flexion, deep-hip-flexion-loaded, spinal-flexion-loaded, lumbar-extension-loaded
//  impact (jumps/hops), running, overhead, contact (tackles), sprint
//  wrist-load (weight on the hands), heavy-strain (heavy breath-holding lifts), single-leg-balance
// equip: none, db, bench, mat, band, wall, treadmill, kb, pullup, ball, anchor, gym
// dose: default prescription. step: load increment suggestion (kg per dumbbell).

const X = (id, name, cat, equip, tags, dose, cues, extra = {}) => ({ id, name, cat, equip, tags, dose, cues, ...extra });

export const EXERCISES = [
  // Lower body
  X('wall-sit', 'Wall sit', 'lower', ['wall'], [], { sets: 3, sec: 40 }, ['Back flat on wall, knees over ankles', 'Thighs at or above parallel', 'Do it FIRST while quads are fresh'], { why: 'Isometric quad loading is tendon-friendly (patellar tendon).', next: 'goblet-squat-box' }),
  X('goblet-squat-box', 'Goblet squat to box/bench', 'lower', ['db', 'bench'], [], { sets: 3, reps: '8-12' }, ['Sit back until you touch the bench, don’t rest', 'Stay above parallel', 'Ribs down, squeeze glutes at top'], { step: 2, next: 'goblet-squat' }),
  X('goblet-squat', 'Goblet squat (full depth)', 'lower', ['db'], ['deep-hip-flexion-loaded', 'deep-knee-flexion'], { sets: 3, reps: '8-12' }, ['Elbows inside knees at bottom', 'Neutral spine, no butt wink'], { step: 2, prev: 'goblet-squat-box' }),
  X('db-rdl', 'Dumbbell Romanian deadlift', 'lower', ['db'], [], { sets: 3, reps: '8-12' }, ['Soft knees, push hips back', 'Dumbbells slide down thighs', 'Stop when hamstrings are stretched, spine neutral'], { step: 2, next: 'sl-rdl', why: 'Hamstring and glute strength: key for running economy and pelvic control.' }),
  X('sl-rdl', 'Single-leg RDL', 'lower', ['db'], ['single-leg-balance'], { sets: 3, reps: '8-10/side' }, ['Hips square to floor', 'Reach back with free leg'], { step: 2, prev: 'db-rdl' }),
  X('reverse-lunge', 'Reverse lunge', 'lower', ['db'], [], { sets: 3, reps: '8-10/side' }, ['Step back, lower under control', 'Front shin near vertical', 'Back knee hovers, never slams'], { step: 2, next: 'split-squat' }),
  X('split-squat', 'Split squat', 'lower', ['db'], [], { sets: 3, reps: '8-10/side' }, ['Stay tall, tuck pelvis slightly (posterior tilt)', 'Feel stretch in front of back hip'], { step: 2, next: 'bulgarian-split-squat', why: 'Trains hip extension and stretches hip flexors at the same time: useful for anterior pelvic tilt.' }),
  X('bulgarian-split-squat', 'Bulgarian split squat', 'lower', ['db', 'bench'], ['deep-knee-flexion', 'single-leg-balance'], { sets: 3, reps: '6-10/side' }, ['Rear foot on bench', 'Slight forward lean is fine'], { step: 2, prev: 'split-squat' }),
  X('step-up', 'Step-up', 'lower', ['db', 'bench'], [], { sets: 3, reps: '8-10/side' }, ['Drive through the top foot', 'Control the way down'], { step: 2 }),
  X('glute-bridge', 'Glute bridge', 'lower', ['mat'], ['supine'], { sets: 3, reps: '12-15' }, ['Tuck pelvis first (posterior tilt), then lift', 'Ribs down, squeeze glutes 2 s at top', 'Pad under upper back if tailbone is sensitive'], { next: 'sl-glute-bridge', why: 'Glute activation in posterior tilt: the core drill for anterior pelvic tilt.' }),
  X('sl-glute-bridge', 'Single-leg glute bridge', 'lower', ['mat'], ['supine'], { sets: 3, reps: '10/side' }, ['Hips level', 'Push through heel'], { prev: 'glute-bridge', next: 'hip-thrust' }),
  X('hip-thrust', 'Hip thrust (shoulders on bench)', 'lower', ['db', 'bench'], ['sacral-pressure'], { sets: 3, reps: '8-12' }, ['Start seated on floor: pad the floor', 'Chin tucked, ribs down'], { step: 2, prev: 'sl-glute-bridge' }),
  X('calf-raise', 'Standing calf raise (straight knee)', 'lower', ['db'], [], { sets: 3, reps: '12-15' }, ['Full range, 2 s up / 2 s down', 'Do on a step for extra range'], { step: 2, why: 'Calves absorb ~6–8x body weight per running stride.' }),
  X('soleus-raise', 'Bent-knee calf raise (soleus)', 'lower', ['db', 'wall'], [], { sets: 3, reps: '15-20' }, ['Knees bent ~30°, heels up/down slowly'], { step: 2 }),
  X('tib-raise', 'Tibialis raise (back to wall)', 'lower', ['wall'], [], { sets: 2, reps: '15-20' }, ['Heels ~30 cm from wall, lift toes'], { why: 'Shin-splint prevention.' }),
  X('copenhagen-short', 'Copenhagen plank (short lever, knee on bench)', 'lower', ['bench'], [], { sets: 2, sec: 15 }, ['Top knee on bench, lift hips', 'Bottom leg free or touching floor'], { next: 'copenhagen-long', why: 'Copenhagen adduction program cut groin problems ~41% in football (Harøy 2019).' }),
  X('copenhagen-long', 'Copenhagen plank (long lever)', 'lower', ['bench'], [], { sets: 2, sec: 20 }, ['Top ankle on bench', 'Straight line head to toe'], { prev: 'copenhagen-short' }),
  X('nordic', 'Nordic hamstring curl (eccentric)', 'lower', ['anchor', 'mat'], ['kneeling'], { sets: 2, reps: '3-6' }, ['Feet anchored under couch/partner', 'Lower as slowly as you can, push back up with hands', 'Thick pad under knees'], { why: 'Nordics roughly halve hamstring strains in football (van der Horst 2015, Petersen 2011).' }),
  X('lateral-band-walk', 'Lateral band walk', 'lower', ['band'], [], { sets: 2, reps: '12/side' }, ['Half squat, toes forward', 'Don’t let knees cave'] ),
  X('sl-hop-stick', 'Single-leg hop & stick', 'plyo', ['none'], ['impact', 'single-leg-balance'], { sets: 3, reps: '5/side' }, ['Land soft, knee over toes, hold 2 s'], { why: 'Landing control: FIFA 11+ part 2.' }),
  X('pogo', 'Pogo hops', 'plyo', ['none'], ['impact'], { sets: 3, reps: '20' }, ['Stiff ankles, quick ground contact'], { why: 'Builds tendon stiffness for running economy.' }),
  X('skater-hop', 'Skater hops', 'plyo', ['none'], ['impact', 'single-leg-balance'], { sets: 3, reps: '6/side' }, ['Stick each landing'] ),

  // Upper body
  X('db-bench', 'Dumbbell bench press', 'upper', ['db', 'bench'], ['supine'], { sets: 3, reps: '8-12' }, ['Feet planted, shoulder blades pinned', 'Lower to chest level'], { step: 2 }),
  X('push-up', 'Push-up', 'upper', ['none'], ['wrist-load'], { sets: 3, reps: '8-15' }, ['Body in one line, ribs down (no sag = no APT)', 'Elevate hands to regress'] ),
  X('db-row', 'One-arm dumbbell row', 'upper', ['db', 'bench'], [], { sets: 3, reps: '8-12/side' }, ['Hand and knee on bench', 'Pull elbow to hip'], { step: 2 }),
  X('db-ohp', 'Standing dumbbell overhead press', 'upper', ['db'], ['overhead'], { sets: 3, reps: '8-10' }, ['Squeeze glutes, ribs down: don’t arch low back', 'Press slightly in front of head'], { step: 1 }),
  X('db-ohp-seated', 'Seated dumbbell shoulder press', 'upper', ['db', 'bench'], ['overhead', 'seated'], { sets: 3, reps: '8-10' }, ['Back against bench'], { step: 1 }),
  X('chin-up', 'Chin-up / pull-up', 'upper', ['pullup'], ['overhead'], { sets: 3, reps: '3-8' }, ['Full hang to chin over bar', 'Use band to assist'] ),
  X('band-pull-apart', 'Band pull-apart', 'upper', ['band'], [], { sets: 2, reps: '15-20' }, ['Arms straight, squeeze shoulder blades'] ),

  // Core
  X('pallof', 'Standing Pallof press', 'core', ['band'], [], { sets: 3, reps: '10/side' }, ['Stand side-on to anchor', 'Press out, resist rotation, ribs down'], { why: 'Anti-rotation core: transfers to cutting and kicking in football.' }),
  X('bird-dog', 'Bird-dog', 'core', ['mat'], ['kneeling', 'wrist-load'], { sets: 3, reps: '8/side' }, ['Reach long, no low-back arch', '2 s hold'], { why: 'Trunk control without spinal flexion; use a pad under knees.' }),
  X('dead-bug', 'Dead bug', 'core', ['mat'], ['supine'], { sets: 3, reps: '8/side' }, ['Low back pressed into floor', 'Exhale fully as limbs extend'] ),
  X('side-plank', 'Side plank (on feet)', 'core', ['mat'], [], { sets: 2, sec: 30 }, ['Hips stacked and forward', 'Straight line'] ),
  X('front-plank', 'Front plank with posterior tilt', 'core', ['mat'], [], { sets: 3, sec: 30 }, ['Tuck pelvis, squeeze glutes, ribs down'] ),
  X('suitcase-carry', 'Suitcase carry', 'core', ['db'], [], { sets: 3, sec: 40 }, ['Heavy DB in one hand, walk tall, don’t lean'], { step: 2 }),
  X('crunch', 'Crunch / sit-up', 'core', ['mat'], ['sacral-pressure', 'cleft-friction', 'spinal-flexion-loaded', 'supine'], { sets: 3, reps: '15' }, ['Use a thick pad'] ),
  X('hollow-hold', 'Hollow hold', 'core', ['mat'], ['sacral-pressure', 'supine'], { sets: 3, sec: 20 }, ['Low back glued to floor'] ),

  // Mobility & posture
  X('split-hip-flexor', 'Standing split-stance hip flexor stretch', 'mobility', ['none'], [], { sets: 2, sec: 30 }, ['Tuck pelvis under first', 'Squeeze back-leg glute, shift forward slightly'], { why: 'Hip flexor length without kneeling.' }),
  X('half-kneel-hip-flexor', 'Half-kneeling hip flexor stretch', 'mobility', ['mat'], ['kneeling'], { sets: 2, sec: 30 }, ['Pad under knee', 'Posterior tilt, then lean'] ),
  X('wall-pelvic-tilt', 'Wall pelvic tilts', 'mobility', ['wall'], [], { sets: 1, reps: '8 × 5 s' }, ['Back to wall, flatten low back into it', 'Breathe out fully'], { why: 'Teaches the posterior-tilt position.' }),
  X('ninety-ninety', '90/90 breathing (feet on wall)', 'mobility', ['mat', 'wall'], ['supine'], { sets: 1, reps: '5 breaths' }, ['Exhale fully, feel ribs drop'] ),
  X('ankle-knee-to-wall', 'Knee-to-wall ankle mobility', 'mobility', ['wall'], [], { sets: 2, reps: '10/side' }, ['Heel down, knee tracks over 2nd toe'] ),
  X('worlds-greatest', 'World’s greatest stretch', 'mobility', ['none'], [], { sets: 1, reps: '5/side' }, ['Lunge, elbow to instep, rotate up'] ),
  X('thoracic-open-book', 'Open book (thoracic rotation)', 'mobility', ['mat'], [], { sets: 1, reps: '8/side' }, ['Side-lying, knees stacked'] ),

  // Bodyweight / band fallbacks (used when no dumbbells or bench)
  X('bw-squat-box', 'Bodyweight squat to chair', 'lower', ['none'], [], { sets: 3, reps: '12-20' }, ['Tap the chair, stand tall', 'Add a 2 s pause to make it harder'] ),
  X('backpack-rdl', 'Hip hinge with loaded backpack', 'lower', ['none'], [], { sets: 3, reps: '12-15' }, ['Hold backpack to chest, push hips back'] ),
  X('band-row', 'Band row (anchored in door)', 'upper', ['band'], [], { sets: 3, reps: '12-15' }, ['Elbows to ribs, squeeze shoulder blades'] ),
  X('inverted-row', 'Inverted row under a sturdy table', 'upper', ['none'], [], { sets: 3, reps: '6-12' }, ['Body straight, pull chest to edge'] ),
  X('pike-push-up', 'Pike push-up', 'upper', ['none'], ['overhead', 'wrist-load'], { sets: 3, reps: '6-10' }, ['Hips high, head between hands'] ),
  X('kb-swing', 'Kettlebell swing', 'lower', ['kb'], [], { sets: 3, reps: '15' }, ['Hinge, snap hips, arms are ropes'], { step: 4 }),
  X('kb-goblet', 'Kettlebell goblet squat to box', 'lower', ['kb', 'bench'], [], { sets: 3, reps: '8-12' }, ['Elbows in, sit back to box'], { step: 4 }),
  X('bb-squat', 'Barbell back squat', 'lower', ['barbell'], ['deep-hip-flexion-loaded', 'heavy-strain'], { sets: 3, reps: '5-8' }, ['Brace, break at hips and knees together'], { step: 2.5 }),
  X('bb-rdl', 'Barbell Romanian deadlift', 'lower', ['barbell'], ['heavy-strain'], { sets: 3, reps: '6-10' }, ['Bar close to legs, neutral spine'], { step: 2.5 }),
  X('cable-row', 'Cable row (standing or kneeling)', 'upper', ['cable'], [], { sets: 3, reps: '10-12' }, ['Stand to avoid sitting on the seat'], { step: 2.5 }),
  X('lat-pulldown', 'Lat pulldown', 'upper', ['cable'], ['seated'], { sets: 3, reps: '8-12' }, ['Chest up, elbows down to ribs'], { step: 2.5 }),

  // Cardio & sport
  X('easy-run', 'Easy run', 'cardio', ['none'], ['running'], { min: 30 }, ['Conversational: you can speak full sentences'] ),
  X('strides', 'Strides', 'cardio', ['none'], ['running', 'sprint'], { sets: 4, sec: 20 }, ['Smooth acceleration to ~90% then ease off', 'Full walk-back recovery'] ),
  X('incline-walk', 'Treadmill incline walk', 'cardio', ['treadmill'], [], { min: 20 }, ['3–8% incline, brisk'] ),
  X('elliptical', 'Elliptical', 'cardio', ['gym'], [], { min: 30 }, ['Easy aerobic, standing posture'] ),
  X('bike', 'Stationary bike', 'cardio', ['gym'], ['seated', 'cleft-friction'], { min: 30 }, ['Wide padded saddle'] ),
  X('rower', 'Rowing machine', 'cardio', ['gym'], ['seated', 'cleft-friction'], { min: 20 }, [] ),
  X('fifa-warmup', 'FIFA 11+ warm-up (running part)', 'sport', ['none'], ['running'], { min: 8 }, ['Jog straight, hip out, hip in, circling, shoulder contact (skip contact early), quick forward/back'], { why: 'FIFA 11+ cut football injuries by about a third (Soligard 2008).' }),
  X('ball-mastery', 'Ball mastery & dribbling', 'sport', ['ball'], ['running'], { min: 15 }, ['Close control, both feet', 'No slide tackles'] ),
  X('wall-passing', 'Wall passing & first touch', 'sport', ['ball', 'wall'], [], { min: 10 }, ['Both feet, vary distance'] ),
  X('cod-drill', 'Change-of-direction drill (cones)', 'sport', ['none'], ['running', 'sprint'], { sets: 6, sec: 10 }, ['Low hips, short steps into the cut'] ),
  X('pickup-game', 'Pickup / small-sided game', 'sport', ['ball'], ['running', 'sprint', 'contact'], { min: 60 }, ['Warm up with FIFA 11+ first'] ),
  // Other sports: prevention work
  X('band-ext-rot', 'Band external rotation', 'upper', ['band'], [], { sets: 2, reps: '12-15' }, ['Elbow at your side on a rolled towel', 'Slow out, slower back'], { why: 'Rotator-cuff strength protects the shoulder in throwing and racket sports.' }),
  X('wrist-curl', 'Wrist curls and reverse curls', 'upper', ['db'], [], { sets: 2, reps: '15' }, ['Light weight, forearm on your thigh', 'Slow lowering'], { why: 'Forearm strength helps prevent tennis and golfer’s elbow.' }),
  X('lateral-lunge', 'Lateral lunge', 'lower', ['none'], ['deep-knee-flexion'], { sets: 2, reps: '8/side' }, ['Sit back into the hip, chest up', 'Knee tracks over the toes'] ),
  X('shadow-footwork', 'Shadow footwork', 'sport', ['none'], ['sprint', 'single-leg-balance'], { sets: 4, sec: 30 }, ['Split-step, move to a corner, recover to the middle', 'Stay low, quick small steps'] ),
  X('pogo-hops', 'Pogo hops', 'plyo', ['none'], ['impact'], { sets: 3, reps: '15' }, ['Stiff ankles, quick ground contacts', 'Land quietly'], { why: 'Builds springy, resilient calves and Achilles.' }),
];

export const EX_BY_ID = Object.fromEntries(EXERCISES.map((e) => [e.id, e]));

// Session templates the plan generator draws from. Each slot lists preferred exercises; the first
// one allowed by the user's guardrails and equipment is used.
export const SESSION_TEMPLATES = {
  'strength-lower': {
    title: 'Strength A: lower body & hips',
    slots: [['wall-sit'], ['db-rdl', 'bb-rdl', 'kb-swing', 'sl-rdl', 'backpack-rdl'], ['goblet-squat-box', 'kb-goblet', 'goblet-squat', 'split-squat', 'bw-squat-box'], ['reverse-lunge', 'split-squat', 'step-up'], ['glute-bridge', 'sl-glute-bridge'], ['calf-raise', 'soleus-raise'], ['copenhagen-short', 'side-plank']],
    warmup: ['split-hip-flexor', 'wall-pelvic-tilt'],
  },
  'strength-upper': {
    title: 'Strength B: upper body & core',
    slots: [['db-bench', 'push-up'], ['db-row', 'cable-row', 'band-row', 'inverted-row'], ['db-ohp', 'pike-push-up', 'push-up'], ['chin-up', 'lat-pulldown', 'band-pull-apart'], ['pallof', 'bird-dog', 'front-plank'], ['side-plank'], ['suitcase-carry', 'front-plank'], ['nordic', 'sl-rdl']],
    warmup: ['worlds-greatest', 'band-pull-apart'],
  },
  'strength-full': {
    title: 'Strength: full body',
    slots: [['goblet-squat-box', 'kb-goblet', 'split-squat', 'bw-squat-box'], ['db-rdl', 'kb-swing', 'backpack-rdl'], ['db-row', 'band-row', 'inverted-row'], ['db-bench', 'push-up'], ['pallof', 'front-plank'], ['calf-raise', 'soleus-raise']],
    warmup: ['worlds-greatest', 'split-hip-flexor'],
  },
  mobility: {
    title: 'Posture & mobility (10 min)',
    slots: [['split-hip-flexor', 'half-kneel-hip-flexor'], ['wall-pelvic-tilt'], ['glute-bridge', 'front-plank'], ['ankle-knee-to-wall'], ['thoracic-open-book']],
    warmup: [],
  },
  'racket-prevention': {
    title: 'Racket sport: footwork and injury prevention',
    slots: [['shadow-footwork'], ['band-ext-rot', 'band-pull-apart'], ['lateral-lunge', 'reverse-lunge', 'split-squat'], ['sl-hop-stick', 'calf-raise'], ['wrist-curl'], ['pallof', 'side-plank']],
    warmup: ['worlds-greatest'],
  },
  'court-prevention': {
    title: 'Court sport: landing, ankles and agility',
    slots: [['pogo-hops', 'calf-raise'], ['sl-hop-stick'], ['skater-hop', 'lateral-lunge'], ['cod-drill'], ['split-squat', 'reverse-lunge'], ['pallof', 'side-plank']],
    warmup: ['worlds-greatest'],
  },
  'swim-dryland': {
    title: 'Shoulders and core (dryland)',
    slots: [['band-ext-rot'], ['band-pull-apart'], ['db-row', 'band-row'], ['front-plank', 'bird-dog'], ['side-plank'], ['thoracic-open-book']],
    warmup: [],
  },
  'sport-general': {
    title: 'Sport: warm-up, agility and injury prevention',
    slots: [['worlds-greatest'], ['sl-hop-stick', 'calf-raise'], ['lateral-lunge', 'reverse-lunge'], ['band-ext-rot', 'band-pull-apart'], ['pallof', 'side-plank'], ['cod-drill']],
    warmup: [],
  },
  'football-skills': {
    title: 'Football: warm-up, skills & landing control',
    slots: [['fifa-warmup'], ['ball-mastery'], ['wall-passing'], ['sl-hop-stick'], ['cod-drill']],
    warmup: [],
  },
};
