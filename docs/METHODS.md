# How the advice is made

The rule-based engine does all planning without AI. The AI coach, when you turn it on, uses the same engine through tools and explains or adjusts what it produces. All of it is general guidance for healthy adults: see [DISCLAIMER.md](../DISCLAIMER.md).

## Running plan (`js/engine/plan.js`)

- **Built back from the goal race.** The long run starts from your recent longest run and builds to a peak of about 8 km (5K), 12 km (10K), 18 km (half) or 32 km (marathon), with a cut-back week every 4th week. If the peak can't be reached safely in time, the plan says so.
- **Usual build length:** 6 weeks for 5K, 8 for 10K, 12 for a half, 18 for a marathon, plus a taper (1 week under 20 km, 2 for a half, 3 for a marathon). If the race is closer than that, the plan still builds but shows a **Short build** warning and suggests a later race. A long-run jump over ~2 km a week or a ramp steeper than ~60% across the build shows an **Aggressive ramp** warning.
- **Intensity:** about 80% easy, 20% harder (Seiler's polarized model). Quality sessions (strides, tempo, intervals) come in only after the base phase.
- **Run-walk** for people returning to running (Galloway; Hottenrott et al. 2016 found similar marathon times with less muscle pain and fatigue).
- **Paces** from Jack Daniels' VDOT tables, estimated from your recent runs of 3 km or more or a recent race time. Race predictions use the same model; they assume you complete the training.
- **Life events** (`events.js`): event days replace sessions; a hard session just before a trip becomes lighter; a long run that falls in the event moves to the nearest safe day before it; the days after ease back in.
- **Guardrails** (`data/guardrails.js`): each health constraint blocks movement tags (impact, kneeling, supine on the floor, seated pressure, loaded spinal flexion…) for set phases, then relaxes. Blocked exercises are swapped for alternatives, never just dropped. Templates are conservative defaults, not clinical protocols.

## Strength (`progression.js`, `data/exercises.js`)

Two sessions a week by default. **Double progression:** stay in a rep range; when every set reaches the top, go up one increment next time. Equipment filters (home, dumbbells only, full gym, bands…) and guardrail tags decide which exercises appear. Field-sport players get FIFA 11+ style warm-ups (Nordic hamstring curls, Copenhagen planks, landing drills).

## Nutrition (`targets.js`, `nutrition.js`, `mealplan.js`)

- **Energy:** Mifflin–St Jeor resting energy × an activity factor, then a goal adjustment (lose −450 kcal, recomp −250, gain +250) and a day adjustment (long run +350, training day +120, rest day −150, race day +400). Targets are shown as a range.
- **Protein:** 1.6–2.2 g per kg body weight (Morton et al. 2018 meta-analysis; ISSN position stand), starting at 1.8 when losing fat.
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

## Readiness and reviews (`coach.js`)

- **Readiness** from your morning check-in: sleep, energy, soreness, pain scores and guardrail checks. With device data, resting heart rate 6+ bpm above your 3-week median or HRV below 80% of it turns the day amber. Red flags (pain that changes how you move, wound redness or drainage, chest pain, fainting) say stop and see a clinician.
- **Weekly review:** sessions done vs planned, long run, average calories, protein and fiber vs targets, weight trend. Praise what worked, name what didn't, end with the next concrete step.

## References

- Daniels J. *Daniels' Running Formula*, 4th ed. Human Kinetics, 2021.
- Seiler S. What is best practice for training intensity and duration distribution in endurance athletes? *Int J Sports Physiol Perform*. 2010;5(3):276-291.
- Hottenrott K, et al. Does a run/walk strategy decrease cardiovascular drift and reduce fatigue in marathon runners? *J Sci Med Sport*. 2016;19(1):64-68.
- Morton RW, et al. A systematic review, meta-analysis and meta-regression of the effect of protein supplementation on resistance training-induced gains in muscle mass and strength. *Br J Sports Med*. 2018;52:376-384.
- Jäger R, et al. ISSN position stand: protein and exercise. *J Int Soc Sports Nutr*. 2017;14:20.
- Mifflin MD, St Jeor ST, et al. A new predictive equation for resting energy expenditure in healthy individuals. *Am J Clin Nutr*. 1990;51(2):241-247.
- Bizzini M, Dvorak J. FIFA 11+: an effective programme to prevent football injuries. *Br J Sports Med*. 2015;49:577-579.
- U.S. Department of Agriculture and U.S. Department of Health and Human Services. *Dietary Guidelines for Americans, 2020–2025*.
