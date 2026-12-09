# How the advice is made

The rule-based engine does all planning without AI. The AI coach, when you turn it on, uses the same engine through tools and explains or adjusts what it produces. All of it is general guidance for healthy adults: see [DISCLAIMER.md](../DISCLAIMER.md).

## Running plan (`js/engine/plan.js`)

- **Built back from the goal race.** The long run starts from your recent longest run and builds to a peak of about 8 km (5K), 12 km (10K), 18 km (half) or 32 km (marathon), with a cut-back week every 4th week. Runners who already go longer keep their long run (up to 1.5× that peak) instead of dropping back. If the peak can't be reached safely in time, the plan says so.
- **Phases** (Daniels' four phases, Pfitzinger's blocks): base (easy running and strides), build (one quality session a week), peak (race-specific work), taper. Runners coming back from a break, or with a recent longest run under 8 km, keep easy base work for the first 40% of the build.
- **Usual build length:** 6 weeks for 5K, 8 for 10K, 12 for a half, 18 for a marathon, plus a taper (1 week under 20 km, 2 for a half, 3 for a marathon). If the race is closer than that, the plan still builds but shows a **Short build** warning and suggests a later race. A long-run jump over ~2 km a week or a ramp steeper than ~60% across the build shows an **Aggressive ramp** warning.
- **Intensity:** about 80% easy, 20% harder (Seiler's polarized model). Quality sessions come in only after the base phase and rotate by goal distance and phase (`sessions.js`): 5K/10K build with intervals at VO₂max pace, tempo and hill repeats, then race pace; a half with hills, tempo (cruise intervals at threshold) and intervals, then race pace and tempo; a marathon with tempo and progression runs, then marathon-pace work. Cut-back weeks swap the hard session for a fartlek and lighten strength (fewer sets, lighter loads; Bell et al. 2023). Peak-phase long runs for a half or marathon finish the last 3–5 km at goal pace (Pfitzinger). Runners coming back get only tempo and fartlek.
- **Sessions are structured:** warm-up, main set (reps, rests) and cool-down, each step with an effort zone, pace and RPE. The same builders make the plan, the check-in changes and the AI coach's edits, so a session the coach swaps in looks and works like the plan's own.
- **Substitutes** (`data/activities.js`): 38 activities with MET values from the Compendium of Physical Activities (Ainsworth 2011; Herrmann 2024). Calories burned on top of resting are (MET × effort − 1) × kg × hours. When a run can't happen (pain, a guardrail, icy roads), the substitute is ranked by how much running fitness it keeps (pool running, elliptical, bike, then walking), filtered by guardrail tags, impact and the equipment you have, with the time scaled to match the effort.
- **Run-walk** for people returning to running (Galloway; Hottenrott et al. 2016 found similar marathon times with less muscle pain and fatigue).
- **Paces** from Jack Daniels' VDOT tables, estimated from your recent runs of 3 km or more or a recent race time. Race predictions use the same model; they assume you complete the training.
- **Life events** (`events.js`): event days replace sessions; a hard session just before a trip becomes lighter; a long run that falls in the event moves to the nearest safe day before it; the days after ease back in.
- **Guardrails** (`data/guardrails.js`): each health constraint blocks movement tags (impact, kneeling, supine on the floor, seated pressure, loaded spinal flexion…) for set phases, then relaxes. Blocked exercises are swapped for alternatives, never just dropped. Templates are conservative defaults, not clinical protocols.

## Strength (`progression.js`, `data/exercises.js`)

Two sessions a week by default. **Double progression:** stay in a rep range; when every set reaches the top, go up one increment next time. Equipment filters (home, dumbbells only, full gym, bands…) and guardrail tags decide which exercises appear. Field-sport players get FIFA 11+ style warm-ups (Nordic hamstring curls, Copenhagen planks, landing drills).

## Nutrition (`targets.js`, `nutrition.js`, `mealplan.js`)

- **Energy:** Mifflin–St Jeor resting energy × an activity factor, then a goal adjustment (lose −450 kcal, recomp −250, gain +250) and a day adjustment (long run +350, training day +120, rest day −150, race day +400). Targets are shown as a range. Unless you set your own range, the target never drops below a floor: the larger of resting energy × 1.1 and 1,200 kcal (women), 1,500 (men) or 1,350 (not given), plus 100.
- **Adaptive calories** (optional, `expenditure.js`): over the 4 weeks ending last Sunday, expenditure ≈ average intake − weight change × 7,700 kcal per kg. Weight change is the least-squares slope of your weigh-ins, so water swings wash out; a day counts only when it looks fully logged. It needs 10 logged days and 6 weigh-ins over at least 10 days. The learned number is blended with the formula, with weight up to 0.85 as more days and weigh-ins come in, and is ignored when it's implausible (below 0.6× or above 1.6× the formula, which usually means unlogged food). 7,700 kcal/kg is a rule of thumb; real weight change slows over months (Hall et al. 2011), which is why the window is recent and rolling.
- **Protein:** 1.6–2.2 g per kg body weight (Morton et al. 2018 meta-analysis; ISSN position stand), starting at 1.8 when losing fat. Spread over the day: about 0.4 g/kg a meal (Schoenfeld & Aragon 2018); the meal planner marks down main meals well under that, and the meal after training gets 20–40 g.
- **Carbs follow the day's training** (Burke et al. 2011; Thomas, Erdman & Burke 2016): they fill the calories left after protein and fat, compared with a guide of 3–5 g/kg on rest days, 4–6 on training days, 5–7 on long-run days and 6–8 on race day. Long-run and race days favour easy-to-digest, carb-forward meals with moderate fiber, and 30–60 g of carbs an hour on runs over 75 minutes.
- **Fat:** 20–35% of calories, never under 20% (lower on big carb days).
- **Vegetarian and vegan diets:** the Food screen lists the nutrients that are harder to get (B12, iron, omega-3, zinc, iodine, calcium, vitamin D) with food sources, following the Academy of Nutrition and Dietetics position (Melina et al. 2016). Supplements only with a doctor or dietitian; B12 is the one vegans need.
- **Fiber:** 14 g per 1,000 kcal (Dietary Guidelines for Americans).
- **Weight trend:** an exponentially weighted moving average (α = 0.1), so one salty dinner doesn't look like fat gain.
- **Meal plans:** templates filtered by diet pattern, allergies and cuisines, scored on fit to the day's targets, what's in your pantry (in stock counts more, out of stock is avoided, especially for today and tomorrow) and variety. Gap fillers suggest the smallest snack that closes a protein or fiber gap.
- Food values are reference numbers from USDA FoodData Central and typical labels. Scan a barcode or enter the label once to use your exact product.

## Weather (`weather.js`)

Open-Meteo hourly forecast and air quality for your location.

- **Clothing** by feels-like temperature, with extra layers for wind, rain and long runs.
- **Pace adjustment** for heat and humidity with the temperature + dew point (°F) method popularized by Mark Hadley: no change up to 100, rising to about +8% at 170 and "run by effort" above that; plus adjustments for strong wind, snow and ice.
- **Safety flags** for thunderstorms, freezing rain and icy fog, cold below your treadmill threshold, heat stress, poor air quality (US AQI) and strong gusts.
- **Best time window** in your usual hours, keeping your normal time unless another hour is clearly better.
- **Wind:** start into the wind so it's behind you on the way home.
- **Route ranking:** saved routes scored against the hour's conditions (shade in heat, shelter in wind, lit routes in the dark, treadmill when it's bad out).

## Routes (`routing.js`)

Out-and-back and loop routes on OpenStreetMap with the FOSSGIS OSRM foot profile, with BRouter as fallback. Climb comes from Open-Meteo elevation, resampled along the route, median-filtered (the surface model includes buildings and bridges) and counted with a 4 m threshold.

## Recovery and sleep (`recovery.js`)

A 0–100 score from whatever is known today, each part scored 0–100 and averaged by weight over the parts present, so a check-in alone works and a wearable makes it sharper:

| Part | Weight | Scoring |
|---|---|---|
| Sleep | 0.30 | Against your need (default 7.5 h, or your own): −35 per hour short, a small penalty for very long sleep, −10 when the last 2–3 nights average an hour or more short. Hours from a device, typed in, or from bed and wake times. |
| Sleep quality | 0.10 | A device's sleep score, or your own 1–5 rating. |
| HRV | 0.20 | Today against your 28-day mean (needs 7+ days): 70 at your normal, ±1.5 points per % above or below. |
| Resting HR | 0.15 | Today against your 28-day mean: 75 at your normal, −7 per bpm above. |
| Training load | 0.10 | Yesterday's session-RPE load, back-to-back hard days, rest days, and an acute:chronic ratio above 1.3. |
| How you feel | 0.15 | Energy and soreness, 1–5; 3/5 is an ordinary day. |

Illness caps the score (35 for above-the-neck symptoms, 15 otherwise). 70+ is good, 45–69 moderate, under 45 low; under 40 with enough data turns the day's readiness to "easy". HRV and resting heart rate are individual, so only your own baseline is used (Plews et al. 2013); sleep needs follow the National Sleep Foundation ranges (Hirshkowitz et al. 2015). It's a training guide, not a medical measure.

Sleep CSV import (`lib/wellness-csv.js`) finds columns by name (sleep, in bed, score, resting HR, HRV, recovery; start and end times), reads units from the header or the size of the values, detects day-first dates, and files each night under the day you woke up.

## Training load (`load.js`)

- **Session load** = minutes × effort (RPE 1–10), the session-RPE method (Foster et al. 2001). When effort isn't logged, a typical value for the session type stands in, so watch imports still count.
- **Fitness (CTL)** and **fatigue (ATL)** are 42- and 7-day exponentially weighted averages of daily load; **form (TSB)** is fitness minus fatigue on the morning of the day (the Banister impulse-response idea as used in most training-load tools).
- **Acute:chronic ratio**: the last 7 days against the 4-week weekly average. Well above 1.3 means the load jumped; it's a flag to look at, not an injury prediction (Gabbett 2016, and the debate that followed).

## The check-in changes today's plan (`adapt.js`, `data/checkins.js`)

Every check-in answer maps to one of: note, skip the exercises that load the sore area, keep it easy, no running or jumping, rest, or stop and get checked. The strongest answer wins. Pain uses the pain-monitoring model common in physiotherapy: up to 3/10 that settles by the next morning is acceptable, more than that scales back the day. Illness follows the "neck check" (symptoms above the neck: easy session if you feel up to it; below the neck or fever: rest). A changed session keeps its original and goes back when you undo or the answer improves. You can turn changes off and keep only the advice.

## Learning from your weeks (`patterns.js`)

Looks at the last 8 weeks of what actually happened, not what was planned:

- **Days that rarely happen:** a weekday with 4+ planned sessions, at most 40% done and 25 points below your other days. Offers to move it to your most reliable free day.
- **Session types that slip:** e.g. strength done far less often than runs; offers shorter sessions.
- **Where your long run really happens:** if most long runs land on another day, offers to plan them there.
- **Short nights before hard days**, **weekend wake-time shifts** of 90+ minutes, **your usual training time**, and **easy runs that feel hard** (half or more logged at RPE 6+).

Each finding shows its evidence. A change is applied only when you tap it, and the plan rebuilds; "Not now" hides that kind of finding for 4 weeks.

## Readiness and reviews (`coach.js`)

- **Readiness** from your morning check-in: sleep, energy, soreness, pain scores and guardrail checks. With device data, resting heart rate 6+ bpm above your 3-week median or HRV below 80% of it turns the day amber. Red flags (pain that changes how you move, wound redness or drainage, chest pain, fainting) say stop and see a clinician.
- **Weekly review:** sessions done vs planned, long run, average calories, protein and fiber vs targets, weight trend. Praise what worked, name what didn't, end with the next concrete step.

## Race day (`raceday.js`, `flows/raceplan.js`)

- **Projection:** race time from your current VDOT (Daniels), plus up to 12% (half) or 15% (marathon) while your longest recent run is short of about 16 km (half) or 30 km (marathon): fitness alone overestimates what you can hold over a distance you haven't built up to.
- **Target:** your goal time, checked against the projection. A goal more than 3% faster than the projection becomes a stretch goal, and the splits are planned at the projection, so the plan never asks for a pace your training doesn't support.
- **Pacing:** a controlled start (the first 1 km of a 5K up to the first 5 km of a marathon, 1–3% slower), then the rest set so the total still matches the target. Splits per km or mile, with a printable pace band. Run-walk options (for example run 4 min / walk 60 s) with the running pace each needs.
- **Fueling:** carbohydrate per hour by race length: none under 60 minutes, 20–30 g up to 90 minutes, 30–60 g up to 2.5 hours, 60–90 g beyond (Thomas 2016; Jeukendrup 2014), in ~25 g servings starting at 30–40 minutes and stopping 15 minutes before the end. Fluid to thirst, about 400–800 ml an hour (600–900 when hot), never enough to gain weight (Sawka 2007). Sodium 300–600 mg an hour from 2 hours or in heat. Carb-loading (8–10 g/kg a day for 36–48 h) only for races of 90 minutes or more. Caffeine up to 3 mg/kg for regular coffee drinkers (Guest 2021), left out with a reason for pregnancy, high blood pressure, AFib, heart disease and POTS. Pre-race meals and race fuels are filtered by your diet and allergies.
- **Weather:** in the last 6 days before the race, the pace is slowed for the forecast heat and humidity (same model as the run briefing).

## Injury risk and shoes (`risk.js`)

None of these predicts an injury; each flags a moment to be careful, says why and what to do.

- **Single-run spike (can be a warning):** a run in the last week more than 10% and at least 1 km past your longest of the previous 30 days. Over 30% is a warning, otherwise a caution. In a cohort of 5,205 runners, single sessions more than 10% past the 30-day longest carried higher overuse-injury rates, while week-to-week changes did not (Frandsen 2025).
- **Cautions only** (weaker or mixed evidence): weekly running distance more than 30% and 5 km above the average of the previous weeks; acute:chronic training load above 1.5 (Gabbett 2016); 8 or more training days in a row; under your sleep need minus 1.25 h a night during a heavy week (Milewski 2014).
- **Pain:** a check-in pain item at 3/10 or more on 3 of the last check-ins is a caution, and a warning when it's rising or reaches 5/10.
- **Shoes:** runs count toward the pair picked when logged, else toward the default pair worn on that date (retired pairs keep their history). Warnings at 85% and 100% of the pair's limit (default 650 km, a rule of thumb from the usual 500–800 km), and when the pair will pass its limit before a race in the next 10 weeks at your current weekly distance.

## Report card and streaks (`weekcard.js`)

- **Grades:** each area that has data gets 0–100 points: training (sessions done vs planned, with a penalty when the long run is missed; weight 0.4), food (days on target for protein, calories and fiber, needs 3 logged days; 0.3), sleep (average against your need and short nights, needs 3 nights; 0.2), logging (food and check-in days; 0.1). The overall grade is the weighted mean, A at 93 and above down to F under 50. It names the best area and, as the focus for next week, the weakest, with one concrete step.
- **Streaks:** food logging and check-ins count days, with one free day allowed in any 7; training counts full weeks with at least 80% of planned sessions done. Planned rest never breaks a streak.

## Reminders (`reminders.js`)

The app writes an iCalendar file (RFC 5545): planned sessions with a description and an alert, registered and A races with alerts the evening before and 3 hours before the start, and repeating events for the daily check-in, a weekly weigh-in and a nightly wind-down. The suggested wind-down time is your usual wake time minus your sleep need minus 30 minutes to fall asleep. Times are floating (no time zone). The badge on the installed app's icon counts today's open sessions plus the check-in.

## Clinician report (`views/report.js`)

Built only from what was logged: active conditions and the movements the plan leaves out, medicines, check-in items (scale items get count, mean, maximum, days at 4/10 or more, and first-half vs second-half means, plus a daily chart), adapted sessions and illness days, weekly training (sessions, minutes, running distance, longest run, average RPE), sleep and recovery averages, weight trend and average intake. It says on the page that the data is self-reported and not a medical record.

## The AI coach and its cost (`ai-team.js`, `ai.js`, `engine/foodmatch.js`)

The coach is a team: a lead coach and five specialists (training planner, nutritionist, logger, recovery and health, race scout). Each specialist sees only the data its job needs and can use only its own tools; every change goes through the same engine functions the app uses, and the app re-checks it (safe week limits, health guardrails). Cost follows the job, not a single model:

- **Routing without a model call.** Plain rules send a message with one clear job to one specialist (a meal to the logger, "move Thursday's run" to the planner, pain to recovery). Mixed or vague messages go to the lead coach on the quick model, which hands jobs on. Pain with a plan change, injuries, race switches and red flags (chest pain, dizziness, fainting) use the deep model.
- **Thinking by job.** A routed single job runs at low reasoning effort; recovery and health keep medium; the deep tier high.
- **Escalation.** A quick-model job that fails without having changed anything (tool errors, no answer, cut off) runs once more on the coaching model. Once something was written, it isn't retried, so nothing is logged twice.
- **Less context.** The nutritionist gets two weeks as daily totals and only the last three days meal by meal; it can read more with a tool.
- **Prompt caching.** Tools, instructions and the data block come first and stay byte-identical between messages, with cache breakpoints after the instructions, after the data and on the conversation. On current Claude models a prefix caches from 512 tokens; every specialist's fixed part is above that (the self-test checks both). Settings shows the share of prompt tokens read from cache this month and what it saved.
- **Batch.** The weekly review can wait: it goes to the provider's batch API (Claude Message Batches, OpenAI Batch, Gemini batch mode) at half price and is collected when the app next opens.
- **No AI when it isn't needed.** The food box first matches each part of a meal to the library: a part counts only when every word that matters is in one food's name and the food's head noun was typed (so "black coffee" is coffee, not black beans, and "paneer tikka wrap" isn't paneer). If every part matches, or the same words were confirmed before, the meal is filled in locally.

`tools/ai-eval.mjs` measures the trade-offs: about 40 scripted requests against a made-up runner, graded on the data each one changed, with the cost and cache hit rate per tier. Use it before changing a model, a prompt or the routing rules.

## Languages (`i18n.js`)

The code writes English. After each render, text nodes and `placeholder`, `title` and `aria-label` attributes are swapped for the chosen language from a dictionary of exact strings, then patterns for text with numbers. Anything missing stays English. Text people type is never translated (`translate="no"`). Dates and times use the language's own formats through `Intl`. When a language other than English is picked, every AI request asks for replies in it.

## References

- Daniels J. *Daniels' Running Formula*, 4th ed. Human Kinetics, 2021.
- Seiler S. What is best practice for training intensity and duration distribution in endurance athletes? *Int J Sports Physiol Perform*. 2010;5(3):276-291.
- Hottenrott K, et al. Does a run/walk strategy decrease cardiovascular drift and reduce fatigue in marathon runners? *J Sci Med Sport*. 2016;19(1):64-68.
- Morton RW, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. *Br J Sports Med*. 2018;52:376-384.
- Jäger R, et al. ISSN position stand: protein and exercise. *J Int Soc Sports Nutr*. 2017;14:20.
- Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. *Am J Clin Nutr*. 1990;51(2):241-247.
- Foster C, et al. A new approach to monitoring exercise training. *J Strength Cond Res*. 2001;15(1):109-115.
- Gabbett TJ. The training-injury prevention paradox: should athletes be training smarter and harder? *Br J Sports Med*. 2016;50:273-280.
- Plews DJ, et al. Training adaptation and heart rate variability in elite endurance athletes. *Sports Med*. 2013;43:773-781.
- Hirshkowitz M, et al. National Sleep Foundation's sleep time duration recommendations. *Sleep Health*. 2015;1(1):40-43.
- Hall KD, et al. Quantification of the effect of energy imbalance on bodyweight. *Lancet*. 2011;378:826-837.
- Bizzini M, Dvorak J. FIFA 11+: an effective programme to prevent football injuries. *Br J Sports Med*. 2015;49:577-579.
- U.S. Department of Agriculture and U.S. Department of Health and Human Services. *Dietary Guidelines for Americans, 2020–2025*.
- Frandsen JSB, et al. How much running is too much? Identifying high-risk running sessions in a 5200-person cohort study. *Br J Sports Med*. 2025.
- Pfitzinger P, Douglas S. *Advanced Marathoning*, 3rd ed. Human Kinetics, 2019.
- Ainsworth BE, et al. 2011 Compendium of Physical Activities. *Med Sci Sports Exerc*. 2011;43(8):1575-1581. Herrmann SD, et al. 2024 Adult Compendium of Physical Activities. *J Sport Health Sci*. 2024;13(1):6-12.
- Bell L, et al. Overreaching and deloading in resistance training. *Sports Med Open*. 2023;9:22.
- Burke LM, et al. Carbohydrates for training and competition. *J Sports Sci*. 2011;29(Suppl 1):S17-S27.
- Schoenfeld BJ, Aragon AA. How much protein can the body use in a single meal for muscle-building? *J Int Soc Sports Nutr*. 2018;15:10.
- Melina V, Craig W, Levin S. Position of the Academy of Nutrition and Dietetics: vegetarian diets. *J Acad Nutr Diet*. 2016;116(12):1970-1980.
- Thomas DT, Erdman KA, Burke LM. American College of Sports Medicine joint position statement: nutrition and athletic performance. *Med Sci Sports Exerc*. 2016;48(3):543-568.
- Jeukendrup A. A step towards personalized sports nutrition: carbohydrate intake during exercise. *Sports Med*. 2014;44(Suppl 1):S25-S33.
- Sawka MN, et al. American College of Sports Medicine position stand: exercise and fluid replacement. *Med Sci Sports Exerc*. 2007;39(2):377-390.
- Guest NS, et al. International Society of Sports Nutrition position stand: caffeine and exercise performance. *J Int Soc Sports Nutr*. 2021;18:1.
- Milewski MD, et al. Chronic lack of sleep is associated with increased sports injuries in adolescent athletes. *J Pediatr Orthop*. 2014;34(2):129-133.
