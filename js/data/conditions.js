// More health conditions, searchable in Settings → Health. Same shape as the guardrail templates in
// guardrails.js: phases block movement tags for a while after the start date, `always` blocks them
// while the condition is ticked, `caution` flags them. care: practical tips. food: eating tips.
// redFlags: when to stop and get help. addAvoid: food flags to add to "foods to avoid" (diet).
// These are conservative, general defaults drawn from public guidance (ACSM, ACOG, NHS, CDC and
// specialty societies). They are not medical advice: the person's own clinician always comes first.
// Contributions welcome: keep entries short, cite a public source in the pull request, and prefer
// "caution" over "avoid" unless the guidance is clear.

const C = (id, label, group, aliases, rest = {}) => ({ id, label, group, aliases, phases: [], always: [], care: [], ...rest });

const CHEST = 'Chest pain or pressure, fainting, or unusual breathlessness: stop and call emergency services';

export const CONDITIONS = [
  // ----- Joints, muscles and tendons -----
  C('it-band', 'IT band pain (outer knee)', 'Joints & injuries', ['itbs', 'iliotibial', 'outside of knee', 'lateral knee'], {
    phases: [{ weeks: 3, avoid: ['sprint'], caution: ['running'] }],
    care: ['Shorter runs on flat ground; skip long downhills and sloped roads for now', 'Side-lying leg raises and band walks for the hips', 'Run on alternating sides of the road or track'] }),
  C('shin-splints', 'Shin splints (shin pain when running)', 'Joints & injuries', ['mtss', 'medial tibial stress', 'shin pain'], {
    phases: [{ weeks: 3, avoid: ['impact', 'sprint'], caution: ['running'] }],
    care: ['Cut running volume by a third and run on softer surfaces', 'Calf raises and tibialis raises most days', 'Check your shoes: replace after roughly 500–800 km'],
    redFlags: ['Pain in one small spot on the bone, at rest or at night: see a clinician (possible stress fracture)'] }),
  C('stress-fracture', 'Stress fracture (healing)', 'Joints & injuries', ['stress reaction', 'bone stress', 'fracture'], {
    phases: [{ weeks: 6, avoid: ['running', 'impact', 'sprint', 'contact'] }, { weeks: 6, avoid: ['impact', 'sprint'], caution: ['running'] }],
    care: ['Follow your clinician’s return-to-run plan; cross-train (bike, pool, elliptical) meanwhile', 'Return with walk-run, every other day, on flat ground'],
    food: ['Eat enough overall: low energy intake is a common cause of bone stress', 'Calcium-rich foods daily (dairy, fortified soy, tofu set with calcium) and vitamin D as advised'],
    redFlags: ['Pain while walking or at rest after returning: stop running and check in with your clinician'] }),
  C('hamstring-strain', 'Hamstring strain', 'Joints & injuries', ['pulled hamstring', 'back of thigh'], {
    phases: [{ weeks: 3, avoid: ['sprint'], caution: ['running'] }],
    care: ['No stretching into pain in the first week', 'Bridges and slow hinges early; Nordic curls once walking and jogging are pain-free', 'Build back to sprints over 3–6 weeks'] }),
  C('groin-strain', 'Groin (adductor) strain', 'Joints & injuries', ['adductor', 'inner thigh', 'groin pull'], {
    phases: [{ weeks: 3, avoid: ['sprint', 'contact'], caution: ['running'] }],
    care: ['Short-lever Copenhagen planks when pain allows', 'Avoid kicking and quick side-to-side moves until pain-free'] }),
  C('calf-strain', 'Calf strain', 'Joints & injuries', ['pulled calf', 'gastrocnemius', 'soleus strain'], {
    phases: [{ weeks: 3, avoid: ['sprint', 'impact'], caution: ['running'] }],
    care: ['Calf raises (straight and bent knee) as soon as they’re comfortable', 'Return with flat, easy running; hills and speed last'] }),
  C('meniscus', 'Meniscus tear (not operated)', 'Joints & injuries', ['torn cartilage', 'knee cartilage', 'meniscal'], {
    phases: [{ weeks: 6, avoid: ['deep-knee-flexion', 'impact', 'sprint', 'contact'], caution: ['running'] }],
    caution: ['deep-knee-flexion'],
    care: ['Strength work in a comfortable range: box squats, step-ups, wall sits', 'Avoid twisting on a planted foot'],
    redFlags: ['Knee locking, catching or giving way: see your clinician'] }),
  C('acl', 'ACL reconstruction (rehab)', 'After surgery', ['acl', 'cruciate', 'knee ligament surgery'], {
    phases: [{ weeks: 12, avoid: ['running', 'impact', 'sprint', 'contact', 'deep-knee-flexion'] }, { weeks: 14, avoid: ['sprint', 'contact'], caution: ['impact', 'running'] }],
    care: ['Your physio’s milestones come first: running usually returns around 3–4 months, sport around 9+ months', 'Quad strength is the key measure: keep doing your rehab exercises'] }),
  C('knee-replacement', 'Knee replacement', 'After surgery', ['tkr', 'total knee', 'knee arthroplasty'], {
    phases: [{ weeks: 12, avoid: ['running', 'kneeling', 'deep-knee-flexion', 'impact', 'sprint', 'contact'] }],
    always: ['contact', 'sprint'], caution: ['impact', 'running', 'kneeling'],
    care: ['Walking, cycling, swimming and strength work are the usual long-term activities', 'Ask your surgeon before any running or jumping'] }),
  C('hip-replacement', 'Hip replacement', 'After surgery', ['thr', 'total hip', 'hip arthroplasty'], {
    phases: [{ weeks: 12, avoid: ['running', 'impact', 'sprint', 'deep-hip-flexion-loaded', 'contact'] }],
    always: ['contact'], caution: ['impact', 'running', 'deep-hip-flexion-loaded'],
    care: ['Follow the hip precautions your surgeon gave you (some limit deep bending or crossing legs)', 'Walking, cycling, swimming and strength work are the usual long-term activities'] }),
  C('knee-oa', 'Knee osteoarthritis', 'Joints & injuries', ['arthritis knee', 'oa', 'wear and tear', 'degenerative knee'], {
    caution: ['impact', 'deep-knee-flexion', 'running'],
    care: ['Exercise is a first-line treatment: strengthen thighs and hips 2–3 times a week', 'Pain that settles by the next morning is fine; pain that builds day to day means ease off', 'Losing a little weight, if needed, takes load off the knee'] }),
  C('hip-oa', 'Hip osteoarthritis', 'Joints & injuries', ['arthritis hip', 'degenerative hip'], {
    caution: ['impact', 'deep-hip-flexion-loaded', 'running'],
    care: ['Strength and walking help; cycling and swimming are gentle options', 'Pain that settles by the next morning is fine'] }),
  C('rheumatoid', 'Rheumatoid or inflammatory arthritis', 'Joints & injuries', ['ra', 'psoriatic arthritis', 'ankylosing spondylitis', 'axial spondyloarthritis', 'lupus'], {
    caution: ['impact', 'wrist-load'],
    care: ['During a flare, keep moving gently and drop intensity', 'Longer warm-ups help morning stiffness', 'Regular exercise helps fatigue and joint function'] }),
  C('gout', 'Gout', 'Joints & injuries', ['uric acid', 'hyperuricemia'], {
    care: ['Rest the affected joint during a flare; keep the rest of you moving'],
    food: ['Drink plenty of water', 'Limit alcohol (especially beer) and sugary drinks', 'Plant foods with purines (beans, lentils, spinach) are fine; limit organ meats and some seafood'],
    redFlags: ['A hot, swollen joint with fever: get seen the same day'] }),
  C('wrist', 'Wrist pain or carpal tunnel', 'Joints & injuries', ['carpal tunnel', 'wrist', 'tendonitis wrist', 'de quervain'], {
    phases: [{ weeks: 4, avoid: ['wrist-load'] }], caution: ['wrist-load'],
    care: ['Push-ups on dumbbell handles or fists keep wrists straight', 'Forearm planks instead of hand planks'] }),
  C('elbow', 'Tennis or golfer’s elbow', 'Joints & injuries', ['lateral epicondylitis', 'medial epicondylitis', 'elbow tendon'], {
    caution: ['wrist-load'],
    care: ['Slow wrist-extension holds and eccentrics help tendons', 'Ease off heavy gripping (rows, carries) while it’s irritable'] }),
  C('rotator-cuff', 'Rotator cuff pain or tear', 'Joints & injuries', ['shoulder impingement', 'subacromial', 'shoulder tendon', 'bursitis shoulder'], {
    phases: [{ weeks: 6, avoid: ['overhead'] }], caution: ['overhead'],
    care: ['Band external rotations and rows most days', 'Press and lift below shoulder height until overhead is comfortable'] }),
  C('frozen-shoulder', 'Frozen shoulder', 'Joints & injuries', ['adhesive capsulitis', 'stiff shoulder'], {
    always: ['overhead'],
    care: ['Gentle range-of-motion work daily, within comfort', 'It usually improves over months: keep the rest of training going'] }),
  C('shoulder-dislocation', 'Shoulder dislocation (recent)', 'Joints & injuries', ['shoulder instability', 'subluxation', 'labrum', 'labral'], {
    phases: [{ weeks: 12, avoid: ['overhead', 'contact'] }],
    care: ['Rotator cuff and shoulder-blade strength first', 'Return to contact sport only after your clinician clears it'] }),
  C('hypermobility', 'Hypermobility (HSD or EDS)', 'Joints & injuries', ['ehlers danlos', 'eds', 'double jointed', 'loose joints'], {
    caution: ['deep-knee-flexion', 'overhead', 'impact'],
    care: ['Strength and control beat stretching: stop short of end range', 'Progress slowly; flare-ups are common after big jumps in load'] }),

  // ----- Back and neck -----
  C('sciatica', 'Sciatica or herniated disc', 'Back & neck', ['slipped disc', 'disc bulge', 'disc herniation', 'pinched nerve', 'radiculopathy', 'leg pain from back'], {
    phases: [{ weeks: 6, avoid: ['spinal-flexion-loaded', 'heavy-strain', 'impact'], caution: ['running', 'seated', 'lumbar-extension-loaded'] }],
    care: ['Walking is usually the best start; short, frequent bouts', 'Break up sitting every 30–45 minutes'],
    redFlags: ['Numbness around the groin or buttocks, new bladder or bowel trouble, or worsening leg weakness: emergency care now'] }),
  C('stenosis', 'Spinal stenosis', 'Back & neck', ['lumbar stenosis', 'narrowing of spine', 'neurogenic claudication'], {
    caution: ['lumbar-extension-loaded', 'running'],
    care: ['Bent-forward positions often feel better: cycling, incline walking', 'Strengthen hips and core'] }),
  C('spondylolisthesis', 'Spondylolysis or spondylolisthesis', 'Back & neck', ['pars fracture', 'spondy', 'slipped vertebra'], {
    always: ['lumbar-extension-loaded'], caution: ['impact'],
    care: ['Avoid repeated or loaded back-arching', 'Core strength in a neutral spine'] }),
  C('neck-pain', 'Neck pain', 'Back & neck', ['cervical', 'stiff neck', 'whiplash'], {
    caution: ['overhead'],
    care: ['Break up screen time; set screens at eye level', 'Chin tucks and shoulder-blade squeezes during the day'],
    redFlags: ['Arm numbness or weakness, or neck pain after a fall or crash: get checked'] }),
  C('scoliosis', 'Scoliosis', 'Back & neck', ['curved spine'], {
    care: ['Most exercise is safe; balanced strength on both sides helps', 'Ask your clinician about any limits after spinal fusion'] }),

  // ----- Bones -----
  C('osteoporosis', 'Osteoporosis', 'Bones', ['low bone density', 'brittle bones', 'bone loss'], {
    always: ['spinal-flexion-loaded'], caution: ['impact', 'single-leg-balance'],
    care: ['Strength training at least twice a week and daily balance work', 'Avoid loaded forward bending and twisting of the spine (sit-ups, toe touches with weight)', 'Hinge at the hips when lifting things'],
    food: ['Protein at every meal, calcium-rich foods daily, and vitamin D as advised'],
    redFlags: ['Sudden back pain after a minor strain: see your clinician'] }),
  C('osteopenia', 'Osteopenia', 'Bones', ['low bone mass'], {
    caution: ['spinal-flexion-loaded'],
    care: ['Lifting and impact (hops, skipping) build bone when built up gradually', 'Hinge at the hips when lifting things'],
    food: ['Calcium-rich foods daily and vitamin D as advised'] }),

  // ----- After surgery -----
  C('abdominal-surgery', 'Recent abdominal surgery (incl. hernia repair, appendix, keyhole)', 'After surgery', ['laparoscopy', 'appendectomy', 'gallbladder', 'hernia repair', 'bowel surgery', 'abdominal operation'], {
    phases: [{ weeks: 6, avoid: ['heavy-strain', 'spinal-flexion-loaded', 'impact', 'running', 'sprint', 'contact'] }, { weeks: 6, caution: ['heavy-strain', 'spinal-flexion-loaded', 'impact'] }],
    care: ['Walk daily from the start, as your surgeon advised', 'No heavy lifting until your surgeon says so; breathe out on effort'],
    redFlags: ['Fever, a red or leaking wound, or worsening pain: contact your surgeon'] }),
  C('recent-surgery', 'Recent surgery (other)', 'After surgery', ['operation', 'post-op', 'post operative'], {
    phases: [{ weeks: 4, avoid: ['heavy-strain', 'impact', 'running', 'sprint', 'contact'] }],
    care: ['Your surgeon’s restrictions come first; edit the dates to match them'],
    redFlags: ['Fever, wound redness, warmth or drainage, or calf pain and swelling: contact your surgeon'] }),
  C('hernia', 'Hernia (not repaired)', 'After surgery', ['inguinal hernia', 'umbilical hernia', 'hiatal hernia', 'bulge'], {
    always: ['heavy-strain'], caution: ['spinal-flexion-loaded'],
    care: ['Breathe out on effort; avoid holding your breath while lifting', 'Moderate loads, more reps'],
    redFlags: ['A painful bulge that won’t go back in, with sickness or vomiting: emergency care'] }),
  C('concussion', 'Concussion (getting back to activity)', 'Nerves & head', ['head injury', 'tbi', 'post-concussion'], {
    phases: [{ weeks: 2, avoid: ['sprint', 'impact', 'contact', 'heavy-strain'], caution: ['running'] }, { weeks: 2, avoid: ['contact'], caution: ['sprint', 'heavy-strain'] }],
    care: ['Light walking or cycling is fine if symptoms don’t get worse', 'No contact or heading until a clinician clears you'],
    redFlags: ['Worsening headache, repeated vomiting, confusion, slurred speech or a seizure: emergency care now'] }),

  // ----- Heart, blood and circulation -----
  C('hypertension', 'High blood pressure', 'Heart & blood pressure', ['hypertension', 'high bp'], {
    always: ['heavy-strain'], caution: ['sprint'],
    care: ['Moderate cardio most days lowers blood pressure', 'Breathe out on effort; avoid breath-holding under heavy loads'],
    food: ['Less salt and more vegetables, fruit, beans and low-fat dairy (DASH-style)', 'Keep alcohol low'],
    redFlags: [CHEST, 'Severe headache with vision changes: emergency care'] }),
  C('heart-disease', 'Heart disease (stable, cleared for exercise)', 'Heart & blood pressure', ['coronary', 'cad', 'heart attack', 'stent', 'bypass', 'heart failure', 'cardiomyopathy', 'valve'], {
    always: ['heavy-strain', 'sprint'], caution: ['running'],
    care: ['Get clearance first; cardiac rehab is the safest start', 'Use the talk test or effort (RPE), not heart-rate zones, if your medicines slow your heart'],
    redFlags: [CHEST, 'Palpitations with dizziness: stop and get checked'] }),
  C('afib', 'Atrial fibrillation (AFib)', 'Heart & blood pressure', ['afib', 'irregular heartbeat', 'arrhythmia', 'atrial flutter'], {
    caution: ['sprint', 'heavy-strain'],
    care: ['Use effort (RPE) or the talk test: heart-rate zones may not fit', 'If you take blood thinners, avoid contact and fall-prone activities'],
    redFlags: [CHEST, 'A fast irregular heartbeat with dizziness or breathlessness: stop and get help'] }),
  C('pots', 'POTS or dizziness on standing', 'Heart & blood pressure', ['postural tachycardia', 'orthostatic', 'lightheaded'], {
    caution: ['sprint'],
    care: ['Start with seated or lying cardio (bike, rower, swimming) and build up', 'Stand up slowly; fluids and salt as your doctor advises', 'Compression garments help some people'] }),
  C('anemia', 'Anemia or low iron', 'Heart & blood pressure', ['iron deficiency', 'low ferritin', 'low hemoglobin'], {
    caution: ['sprint'],
    care: ['Hard sessions will feel harder until it’s treated: keep most running easy'],
    food: ['Iron-rich foods: lentils, beans, tofu, spinach, fortified cereal', 'Pair them with vitamin C (citrus, peppers); keep tea and coffee an hour away from meals'] }),
  C('high-cholesterol', 'High cholesterol', 'Heart & blood pressure', ['hyperlipidemia', 'ldl', 'lipids'], {
    care: ['Regular cardio and strength help'],
    food: ['More soluble fiber (oats, beans, lentils, barley)', 'Less saturated fat; nuts and olive oil instead of butter'] }),
  C('blood-clot', 'Blood clot history (DVT or PE)', 'Heart & blood pressure', ['dvt', 'pulmonary embolism', 'thrombosis', 'blood thinners', 'anticoagulant'], {
    always: ['contact'],
    care: ['Move often on long trips; follow your anticoagulation plan', 'Avoid contact sports while on blood thinners'],
    redFlags: ['New calf pain and swelling, or sudden breathlessness or chest pain: emergency care'] }),
  C('bleeding-disorder', 'Bleeding disorder (e.g. hemophilia)', 'Heart & blood pressure', ['hemophilia', 'von willebrand', 'bruise easily'], {
    always: ['contact'], caution: ['impact'],
    care: ['Strength around joints protects them; plan activity with your treatment centre'] }),
  C('stroke', 'After a stroke', 'Nerves & head', ['cva', 'tia', 'mini stroke'], {
    always: ['heavy-strain'], caution: ['single-leg-balance', 'sprint'],
    care: ['Regular aerobic and strength exercise lowers the risk of another stroke', 'Balance work near a wall or rail'],
    redFlags: ['Face drooping, arm weakness or speech trouble: call emergency services immediately'] }),

  // ----- Breathing -----
  C('asthma', 'Asthma or exercise-induced asthma', 'Breathing', ['eib', 'exercise induced bronchoconstriction', 'wheeze', 'inhaler'], {
    care: ['A long, gradual warm-up reduces symptoms', 'Use your reliever as prescribed before exercise', 'In cold, dry air, cover your mouth or run on the treadmill'],
    redFlags: ['Breathlessness your reliever doesn’t fix: stop and get help'] }),
  C('copd', 'COPD or chronic lung disease', 'Breathing', ['emphysema', 'chronic bronchitis', 'lung disease'], {
    caution: ['sprint', 'heavy-strain'],
    care: ['Pulmonary rehab is the best start', 'Interval walking and pursed-lip breathing help'],
    redFlags: ['Breathlessness much worse than usual, or blue lips: emergency care'] }),
  C('long-covid', 'Long COVID or ME/CFS (crashes after exertion)', 'Breathing', ['me cfs', 'chronic fatigue', 'post exertional malaise', 'pem', 'post viral'], {
    always: ['sprint', 'heavy-strain'], caution: ['running', 'impact'],
    care: ['Pace: stay well inside your energy limits, even on good days', 'If symptoms get worse 12–48 hours after activity, cut back: don’t push through', 'Short bouts with rest between beat one long session'] }),
  C('sleep-apnea', 'Sleep apnea', 'Breathing', ['osa', 'snoring', 'cpap'], {
    care: ['Using your CPAP or device nightly improves recovery and energy', 'Regular exercise and, if needed, weight loss help'] }),

  // ----- Metabolic and hormones -----
  C('type1-diabetes', 'Type 1 diabetes', 'Metabolic & hormones', ['t1d', 'insulin dependent', 'type one'], {
    care: ['Check glucose before, during (long sessions) and after exercise', 'Carry fast carbs; lows can happen hours later, including overnight', 'Plan insulin and carbs around training with your diabetes team'],
    food: ['Carbs around long runs need planning with your diabetes team'],
    redFlags: ['Shaking, sweating or confusion: treat a low right away and stop exercising'] }),
  C('type2-diabetes', 'Type 2 diabetes', 'Metabolic & hormones', ['t2d', 'diabetes', 'type two', 'high blood sugar'], {
    care: ['A 10–15 minute walk after meals lowers blood sugar', 'Strength training twice a week improves insulin sensitivity', 'On insulin or sulfonylureas, watch for lows around exercise'],
    food: ['Protein and fiber at each meal; fewer refined carbs and sugary drinks'] }),
  C('prediabetes', 'Prediabetes or insulin resistance', 'Metabolic & hormones', ['insulin resistance', 'borderline diabetes', 'metabolic syndrome'], {
    care: ['150+ minutes of activity a week plus strength work', 'Walk after your biggest meal'],
    food: ['Protein and fiber at each meal; fewer refined carbs and sugary drinks'] }),
  C('hypothyroid', 'Underactive thyroid (hypothyroidism)', 'Metabolic & hormones', ['hashimoto', 'low thyroid'], {
    care: ['Energy and weight can shift until your dose is right'],
    food: ['Take thyroid medicine as directed, usually away from calcium, iron supplements and coffee'] }),
  C('hyperthyroid', 'Overactive thyroid (hyperthyroidism)', 'Metabolic & hormones', ['graves', 'high thyroid'], {
    caution: ['sprint', 'heavy-strain'],
    care: ['Keep intensity moderate until it’s controlled: heart rate runs high'] }),
  C('pcos', 'PCOS', 'Women’s health', ['polycystic ovary'], {
    care: ['Strength training plus cardio improves insulin sensitivity'],
    food: ['Protein and fiber at each meal; fewer refined carbs'] }),
  C('higher-weight', 'Higher body weight: a joint-friendly start', 'Metabolic & hormones', ['obesity', 'overweight', 'heavy', 'bmi'], {
    phases: [{ weeks: 4, avoid: ['impact', 'sprint'], caution: ['running'] }], caution: ['impact'],
    care: ['Walking, cycling, swimming and strength work are great starts', 'Run-walk intervals when you’re ready to run'] }),
  C('kidney-disease', 'Chronic kidney disease', 'Metabolic & hormones', ['ckd', 'kidney', 'renal'], {
    care: ['Regular moderate exercise is recommended', 'Avoid anti-inflammatory painkillers (like ibuprofen) unless your doctor says they’re OK'],
    food: ['Protein needs are individual: set your protein target in Settings → Food as your kidney team advises', 'Ask before using protein powders or sports drinks'] }),
  C('kidney-stones', 'Kidney stones', 'Metabolic & hormones', ['renal stones', 'nephrolithiasis'], {
    food: ['Drink enough to pass pale urine (often 2.5–3 L a day)', 'Less salt; keep normal calcium from food'] }),

  // ----- Digestion and food -----
  C('celiac', 'Celiac disease', 'Digestion & food', ['coeliac', 'gluten', 'gluten intolerance'], {
    addAvoid: ['gluten'],
    food: ['Strictly gluten-free: the app now avoids gluten in meal ideas', 'Oats only if labelled gluten-free'] }),
  C('lactose', 'Lactose intolerance', 'Digestion & food', ['lactose', 'dairy intolerance'], {
    food: ['Lactose-free milk, Greek yogurt and hard cheese are often fine', 'Soy milk is a good protein swap'] }),
  C('ibs', 'IBS (irritable bowel)', 'Digestion & food', ['irritable bowel', 'runner’s trots', 'sensitive stomach'], {
    care: ['Plan routes with bathrooms; run before eating or 2–3 hours after'],
    food: ['Keep high-fiber and fatty foods away from the hours before runs', 'A dietitian-led low-FODMAP trial helps many people'] }),
  C('ibd', 'Crohn’s or ulcerative colitis', 'Digestion & food', ['ibd', 'crohns', 'colitis', 'inflammatory bowel'], {
    caution: ['sprint'],
    care: ['Ease off during flares; keep gentle movement'],
    food: ['During flares, follow your GI team on fiber', 'Watch hydration with diarrhea'] }),
  C('gerd', 'Reflux (GERD)', 'Digestion & food', ['acid reflux', 'heartburn', 'gord'], {
    care: ['Avoid lying flat or crunches soon after eating'],
    food: ['Smaller meals; finish eating 2–3 hours before runs and bed', 'Notice your own triggers (coffee, spicy, fatty, alcohol)'] }),

  // ----- Women's health -----
  C('pregnancy', 'Pregnancy', 'Women’s health', ['pregnant', 'expecting', 'prenatal'], {
    always: ['contact', 'heavy-strain'], caution: ['supine', 'impact', 'sprint', 'single-leg-balance'],
    care: ['With an uncomplicated pregnancy and your clinician’s OK, about 150 minutes a week of moderate activity is recommended', 'Use the talk test; avoid overheating and hot environments', 'After about 20 weeks, avoid long periods lying flat on your back'],
    food: ['No alcohol; ask your clinician about extra calories in later trimesters'],
    redFlags: ['Bleeding, fluid leaking, regular painful contractions, chest pain, dizziness, headache, or calf pain and swelling: stop and call your clinician'] }),
  C('postpartum', 'After giving birth (first months)', 'Women’s health', ['postnatal', 'postpartum', 'c-section', 'caesarean', 'cesarean', 'after baby'], {
    phases: [{ weeks: 6, avoid: ['running', 'impact', 'sprint', 'heavy-strain', 'spinal-flexion-loaded', 'contact'] }, { weeks: 6, avoid: ['impact', 'sprint'], caution: ['running', 'heavy-strain'] }],
    care: ['Walking and pelvic floor exercises first', 'Return to running usually from about 12 weeks, ideally after a pelvic floor check', 'Leaking, heaviness or pain are signs to slow down'],
    redFlags: ['Heavy bleeding, fever or a red, painful wound: contact your clinician'] }),
  C('diastasis', 'Abdominal separation (diastasis recti)', 'Women’s health', ['diastasis recti', 'ab separation', 'mummy tummy'], {
    always: ['spinal-flexion-loaded'], caution: ['heavy-strain'],
    care: ['Deep core work with breathing; build load gradually', 'Watch for doming along the midline and scale back if you see it'] }),
  C('pelvic-floor', 'Pelvic floor problems (leaking, heaviness)', 'Women’s health', ['incontinence', 'prolapse', 'leaking', 'bladder leaks'], {
    caution: ['impact', 'heavy-strain', 'running'],
    care: ['A pelvic floor physio can help a lot', 'Breathe out on effort; build impact slowly'] }),
  C('endometriosis', 'Endometriosis or painful periods', 'Women’s health', ['endo', 'dysmenorrhea', 'period pain'], {
    care: ['Gentle movement often helps cramps; swap hard sessions on painful days'] }),
  C('menopause', 'Perimenopause or menopause', 'Women’s health', ['menopausal', 'hot flashes'], {
    care: ['Strength and some impact protect bone and muscle', 'Train somewhere cool if hot flashes bother you'],
    food: ['Protein at every meal and calcium-rich foods daily'] }),
  C('red-s', 'Low energy or missed periods from training (RED-S)', 'Women’s health', ['relative energy deficiency', 'amenorrhea', 'female athlete triad', 'missed periods'], {
    caution: ['sprint'],
    care: ['Pause any calorie deficit: set your goal to Maintain', 'See a clinician and a sports dietitian; bone health is at stake'],
    food: ['Eat enough to fuel training, with carbs around sessions'] }),

  // ----- Nerves, head and mind -----
  C('migraine', 'Migraine', 'Nerves & head', ['headaches', 'migraines'], {
    care: ['Regular sleep, meals and hydration help prevent attacks', 'Warm up gradually; very hard efforts can trigger some people'] }),
  C('epilepsy', 'Epilepsy', 'Nerves & head', ['seizures', 'seizure'], {
    care: ['Never swim alone; tell a training partner what to do', 'Regular sleep matters: missed sleep is a common trigger'] }),
  C('ms', 'Multiple sclerosis', 'Nerves & head', ['ms'], {
    caution: ['single-leg-balance'],
    care: ['Heat can bring symptoms on: train cool, use cooling vests or cold drinks', 'Split sessions and rest between sets'] }),
  C('parkinsons', 'Parkinson’s disease', 'Nerves & head', ['parkinson'], {
    caution: ['single-leg-balance'],
    care: ['Regular aerobic and strength exercise helps symptoms', 'Balance work near a wall or rail'] }),
  C('neuropathy', 'Numb feet (peripheral neuropathy)', 'Nerves & head', ['neuropathy', 'diabetic feet', 'numbness feet'], {
    caution: ['impact', 'running', 'single-leg-balance'],
    care: ['Check your feet daily for blisters or cuts', 'Well-fitted, cushioned shoes; balance work near support'] }),
  C('vertigo', 'Vertigo or balance problems', 'Nerves & head', ['dizziness', 'bppv', 'labyrinthitis', 'balance'], {
    caution: ['single-leg-balance', 'overhead'],
    care: ['Balance work near a wall or rail', 'Change positions slowly'] }),
  C('mental-health', 'Depression or anxiety', 'Nerves & head', ['depression', 'anxiety', 'stress', 'low mood', 'panic'], {
    care: ['Exercise helps mood: small, regular sessions count', 'Outdoor morning activity helps sleep and mood'],
    redFlags: ['Thoughts of harming yourself: call or text 988 in the US, or your local crisis line'] }),

  // ----- Other -----
  C('fibromyalgia', 'Fibromyalgia', 'Other', ['fibro', 'widespread pain'], {
    caution: ['sprint', 'heavy-strain'],
    care: ['Start low and build slowly; consistency beats intensity', 'Walking, water exercise and gentle strength help most people'] }),
  C('cancer', 'During or after cancer treatment', 'Other', ['chemotherapy', 'radiation', 'chemo', 'oncology', 'lymphedema'], {
    caution: ['sprint', 'heavy-strain', 'contact'],
    care: ['Moving helps fatigue and fitness; adjust to how you feel each day', 'With low blood counts, avoid crowded gyms and pools', 'Lymphedema: progressive strength training is safe; wear your sleeve if prescribed'],
    redFlags: ['Fever during treatment: call your oncology team right away'] }),
  C('sickle-cell-trait', 'Sickle cell trait', 'Other', ['sickle trait', 'hbas'], {
    care: ['Build up gradually; rest between hard efforts', 'Extra care in heat and at altitude; stay hydrated'],
    redFlags: ['Cramping, weakness or collapse during exercise: stop and get help'] }),
  C('raynauds', 'Raynaud’s (cold fingers and toes)', 'Other', ['raynaud', 'cold hands'], {
    care: ['Gloves and warm layers; warm up indoors in cold weather'] }),
  C('heat-illness', 'Heat illness in the past', 'Other', ['heat stroke', 'heat exhaustion', 'heat intolerance'], {
    care: ['Acclimatise over 10–14 days; train early or indoors when hot', 'Drink to thirst plus electrolytes on long, hot sessions'] }),
  C('exercise-anaphylaxis', 'Exercise-related allergic reactions', 'Other', ['exercise induced anaphylaxis', 'food dependent', 'hives exercise'], {
    care: ['Carry your epinephrine; train with someone who knows', 'Avoid known trigger foods for 4–6 hours before exercise'] }),
];
