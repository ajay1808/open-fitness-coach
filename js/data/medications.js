// Medication precautions for exercise and food. These are well-known, general cautions taken from
// drug labeling and sports-medicine guidance (e.g. FDA labels, ACSM). They are reminders to
// raise with a prescriber or pharmacist. They are not medical advice, not a complete list of
// interactions, and never a reason to start, stop or change a medicine.
//
// The user types a medicine name; we match it to a class by generic or brand name. Classes with
// `avoid` / `caution` tags feed the training plan the same way health guardrails do.

const M = (id, label, names, o) => ({ id, label, names, training: [], food: [], avoid: [], caution: [], ...o });

export const MED_CLASSES = [
  M('beta-blocker', 'Beta-blocker', ['metoprolol', 'atenolol', 'propranolol', 'bisoprolol', 'carvedilol', 'nebivolol', 'labetalol', 'nadolol', 'lopressor', 'toprol', 'tenormin', 'inderal', 'coreg', 'bystolic'], {
    training: ['Heart rate stays lower than usual: train by effort (RPE, talk test), not heart-rate zones', 'Hard efforts may feel tougher and heat is harder to tolerate'] }),
  M('diuretic', 'Diuretic ("water pill")', ['hydrochlorothiazide', 'hctz', 'chlorthalidone', 'furosemide', 'lasix', 'bumetanide', 'torsemide', 'spironolactone', 'aldactone', 'indapamide', 'triamterene', 'eplerenone'], {
    training: ['Higher risk of dehydration, cramps and dizziness: drink to thirst and add electrolytes on long or hot runs', 'Stand up slowly after floor exercises'],
    food: ['Potassium-sparing types (spironolactone, eplerenone, triamterene): ask before using potassium salt substitutes or supplements'] }),
  M('ace-arb', 'ACE inhibitor / ARB (blood pressure)', ['lisinopril', 'enalapril', 'ramipril', 'benazepril', 'quinapril', 'perindopril', 'losartan', 'valsartan', 'olmesartan', 'irbesartan', 'telmisartan', 'candesartan', 'zestril', 'prinivil', 'cozaar', 'diovan', 'benicar'], {
    training: ['Cool down gradually: stopping abruptly can make you light-headed'],
    food: ['Avoid potassium salt substitutes and potassium supplements unless your prescriber says otherwise'] }),
  M('ccb', 'Calcium-channel blocker (blood pressure)', ['amlodipine', 'nifedipine', 'felodipine', 'diltiazem', 'verapamil', 'norvasc', 'procardia', 'cardizem'], {
    training: ['Cool down gradually; ankle swelling is a known side effect, not a training injury'],
    food: ['Felodipine, nifedipine and verapamil interact with grapefruit: ask before having grapefruit or its juice'] }),
  M('insulin', 'Insulin or sulfonylurea (diabetes)', ['insulin', 'glipizide', 'glyburide', 'glimepiride', 'lantus', 'humalog', 'novolog', 'tresiba', 'levemir', 'basaglar', 'glucotrol', 'amaryl'], {
    training: ['Low blood sugar can happen during and up to 24 h after exercise: check glucose before long or hard sessions', 'Carry 15–30 g fast carbs (gel, juice, glucose tabs) on every run', 'Agree a plan for dose and carb changes on training days with your diabetes team'],
    food: ['Do not train fasted or cut carbs sharply without your clinician’s plan'], severity: 'high' }),
  M('sglt2', 'SGLT2 inhibitor (diabetes, heart, kidney)', ['empagliflozin', 'jardiance', 'dapagliflozin', 'farxiga', 'canagliflozin', 'invokana', 'ertugliflozin', 'steglatro'], {
    training: ['Higher dehydration risk: hydrate well around long runs and in heat'],
    food: ['Very low-carb diets, fasting or skipping meals around long exercise raise the risk of ketoacidosis: keep carbs in the plan'], severity: 'high' }),
  M('glp1', 'GLP-1 / GIP medicine (semaglutide, tirzepatide…)', ['semaglutide', 'ozempic', 'wegovy', 'rybelsus', 'tirzepatide', 'mounjaro', 'zepbound', 'liraglutide', 'saxenda', 'victoza', 'dulaglutide', 'trulicity'], {
    training: ['Appetite suppression makes under-fuelling easy: eat something with carbs before runs over 45 min', 'Keep 2 strength sessions a week: they protect muscle while weight drops', 'Nausea can worsen with hard efforts soon after eating'],
    food: ['Protein first at every meal; smaller, more frequent meals', 'Stay hydrated; add fiber gradually'] }),
  M('metformin', 'Metformin', ['metformin', 'glucophage', 'glumetza', 'fortamet'], {
    training: ['Low blood sugar is uncommon on metformin alone; stomach upset is more likely on hard runs'],
    food: ['Take with meals', 'Long-term use can lower vitamin B12: worth checking yearly, especially on a vegetarian diet'] }),
  M('anticoagulant', 'Blood thinner / antiplatelet', ['warfarin', 'coumadin', 'jantoven', 'apixaban', 'eliquis', 'rivaroxaban', 'xarelto', 'dabigatran', 'pradaxa', 'edoxaban', 'savaysa', 'clopidogrel', 'plavix', 'ticagrelor', 'brilinta', 'prasugrel'], {
    training: ['Bleeding and bruising risk: avoid contact, slide tackles and fall-prone surfaces (ice, trails)', 'Any head knock or unusual bleeding: get checked the same day'],
    food: ['Warfarin: keep vitamin K foods (spinach, kale, broccoli, methi) consistent from week to week rather than cutting them out', 'Avoid NSAID painkillers (ibuprofen, naproxen) unless your prescriber approves'],
    avoid: ['contact'], severity: 'high' }),
  M('statin', 'Statin (cholesterol)', ['atorvastatin', 'lipitor', 'simvastatin', 'zocor', 'rosuvastatin', 'crestor', 'pravastatin', 'lovastatin', 'pitavastatin', 'fluvastatin'], {
    training: ['Report unexplained muscle pain, weakness or dark urine promptly, especially after a jump in training'],
    food: ['Simvastatin, lovastatin and atorvastatin interact with grapefruit juice'] }),
  M('fluoroquinolone', 'Fluoroquinolone antibiotic', ['ciprofloxacin', 'cipro', 'levofloxacin', 'levaquin', 'moxifloxacin', 'avelox', 'ofloxacin', 'delafloxacin'], {
    training: ['Tendon injury risk (especially the Achilles) during the course and for weeks after: no sprints, jumps or hard running', 'Stop and call your prescriber at the first tendon pain or swelling'],
    food: ['Take 2 h before or 6 h after dairy (milk, yogurt, paneer), calcium, iron, zinc or antacids'],
    avoid: ['sprint', 'impact'], caution: ['running'], afterWeeks: 4, severity: 'high' }),
  M('tetracycline', 'Tetracycline antibiotic', ['doxycycline', 'minocycline', 'tetracycline', 'vibramycin'], {
    training: ['Sun sensitivity: sunscreen and a cap for daytime runs'],
    food: ['Separate from dairy, calcium, iron and antacids by 2–3 h', 'Take with a full glass of water and stay upright for 30 min'] }),
  M('antibiotic', 'Other antibiotic', ['amoxicillin', 'augmentin', 'azithromycin', 'zithromax', 'cephalexin', 'keflex', 'clindamycin', 'nitrofurantoin', 'metronidazole', 'flagyl', 'penicillin', 'antibiotic'], {
    training: ['If you have a fever or feel unwell below the neck, rest until it settles'],
    food: ['Keep eating yogurt/kefir, but take probiotic foods or supplements at least 2 h away from each dose', 'Metronidazole: no alcohol during the course and for 3 days after'] }),
  M('levothyroxine', 'Thyroid hormone', ['levothyroxine', 'synthroid', 'levoxyl', 'euthyrox', 'unithroid', 'tirosint', 'liothyronine', 'cytomel', 'armour thyroid'], {
    food: ['Take on an empty stomach 30–60 min before breakfast and coffee', 'Keep calcium, iron, soy and fiber supplements at least 4 h away from the dose'] }),
  M('ssri-snri', 'Antidepressant (SSRI/SNRI)', ['sertraline', 'zoloft', 'fluoxetine', 'prozac', 'escitalopram', 'lexapro', 'citalopram', 'celexa', 'paroxetine', 'paxil', 'venlafaxine', 'effexor', 'duloxetine', 'cymbalta', 'desvenlafaxine', 'pristiq', 'vortioxetine'], {
    training: ['Can lower blood sodium: on long runs use electrolytes and drink to thirst rather than forcing water', 'Heat tolerance may be lower'],
    food: ['Limit alcohol'] }),
  M('maoi', 'MAO inhibitor', ['phenelzine', 'nardil', 'tranylcypromine', 'parnate', 'isocarboxazid', 'marplan', 'selegiline', 'emsam', 'linezolid'], {
    food: ['Tyramine-rich foods can cause a dangerous blood-pressure spike: aged cheeses, kimchi, sauerkraut, soy sauce, miso, tap beer. Clear every fermented "probiotic" suggestion in this app with your prescriber first', 'Fresh yogurt and fresh paneer are usually lower in tyramine: confirm with your pharmacist'],
    severity: 'high' }),
  M('stimulant', 'Stimulant (ADHD)', ['methylphenidate', 'ritalin', 'concerta', 'amphetamine', 'adderall', 'lisdexamfetamine', 'vyvanse', 'dexmethylphenidate', 'focalin', 'dextroamphetamine'], {
    training: ['Raises heart rate and body temperature: take extra care in heat and hydrate well'],
    food: ['Appetite is often low while it works: plan a protein-rich breakfast before the dose and a solid dinner'] }),
  M('nsaid', 'NSAID painkiller (regular use)', ['ibuprofen', 'advil', 'motrin', 'naproxen', 'aleve', 'diclofenac', 'voltaren', 'celecoxib', 'celebrex', 'meloxicam', 'mobic', 'indomethacin', 'ketorolac'], {
    training: ['Don’t take before or during long runs and races: with dehydration they raise the risk of kidney injury', 'Painkillers can mask an injury: if you need them to train, get it checked'],
    food: ['Take with food'] }),
  M('corticosteroid', 'Oral steroid', ['prednisone', 'prednisolone', 'methylprednisolone', 'medrol', 'dexamethasone', 'hydrocortisone'], {
    training: ['Long courses weaken tendons and bones: build training gradually and report tendon pain early'],
    food: ['Raises appetite and blood sugar: favor protein, fiber and fewer sweets', 'Calcium and vitamin D matter on long courses'] }),
  M('sedating-antihistamine', 'Sedating antihistamine', ['diphenhydramine', 'benadryl', 'hydroxyzine', 'chlorpheniramine', 'promethazine', 'doxylamine', 'unisom', 'dimenhydrinate'], {
    training: ['Reduces sweating and alertness: avoid hot-weather and roadside runs while drowsy'] }),
  M('isotretinoin', 'Isotretinoin', ['isotretinoin', 'accutane', 'absorica', 'claravis'], {
    training: ['Muscle and joint aches are common: hold training steady rather than ramping', 'Sun sensitivity: sunscreen'],
    food: ['No vitamin A supplements', 'Limit alcohol'] }),
  M('inhaler', 'Asthma inhaler', ['albuterol', 'salbutamol', 'ventolin', 'proair', 'levalbuterol', 'budesonide', 'symbicort', 'fluticasone', 'advair', 'breo', 'montelukast', 'singulair'], {
    training: ['Carry your rescue inhaler on every run', 'Warm up 10–15 min; cover your mouth with a buff in cold, dry air', 'Use pre-exercise puffs only as prescribed'] }),
  M('lithium', 'Lithium', ['lithium', 'lithobid'], {
    training: ['Heavy sweating and dehydration change lithium levels: hydrate consistently, take extra care in heat, and tell your prescriber before big training increases'],
    food: ['Keep salt and fluid intake steady day to day'], severity: 'high' }),
  M('ppi', 'Acid reducer (PPI)', ['omeprazole', 'prilosec', 'pantoprazole', 'protonix', 'esomeprazole', 'nexium', 'lansoprazole', 'prevacid', 'rabeprazole', 'famotidine', 'pepcid'], {
    food: ['Long-term use can lower B12, iron and magnesium absorption: worth checking, especially on a vegetarian diet'] }),
  M('iron', 'Iron supplement', ['iron', 'ferrous sulfate', 'ferrous gluconate', 'ferrous fumarate', 'feosol'], {
    food: ['Take 2 h apart from dairy, calcium, coffee and tea', 'Vitamin C (citrus, amla, peppers) with it improves absorption'] }),
  M('calcium-antacid', 'Calcium / antacid', ['calcium carbonate', 'calcium citrate', 'tums', 'rolaids', 'maalox', 'mylanta', 'antacid'], {
    food: ['Binds some medicines (thyroid hormone, some antibiotics, iron): check timing with your pharmacist'] }),
];

export const MED_CLASS_BY_ID = Object.fromEntries(MED_CLASSES.map((c) => [c.id, c]));

export const GENERAL_MED_NOTE = 'Ask your pharmacist two questions about any medicine you take: does it change how I handle heat, hydration or hard exercise, and does it need to be timed around food, coffee, dairy or supplements?';

// Match a typed name ("Lipitor 20mg") to a class.
export function matchMedication(name) {
  const n = String(name || '').toLowerCase();
  if (!n.trim()) return null;
  let best = null;
  for (const c of MED_CLASSES) {
    for (const k of c.names) {
      if (n.includes(k) && (!best || k.length > best.k.length)) best = { c, k };
    }
  }
  return best?.c || null;
}

export const medClassOf = (m) => (m.classId && MED_CLASS_BY_ID[m.classId]) || matchMedication(m.name);

const addDaysYmd = (s, n) => { const [y, mo, d] = s.split('-').map(Number); const dt = new Date(y, mo - 1, d + n); return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; };

// Medicines that block or flag load types, as guardrail-shaped objects for the plan engine.
export function medicationGuardrails(meds = []) {
  const out = [];
  for (const m of meds) {
    if (m.active === false) continue;
    const c = medClassOf(m);
    if (!c || (!c.avoid.length && !c.caution.length)) continue;
    out.push({
      templateId: `med-${c.id}`, label: `${m.name} (${c.label})`, from: m.start || null,
      until: m.end ? addDaysYmd(m.end, (c.afterWeeks || 0) * 7) : null,
      phases: [], always: c.avoid, caution: c.caution, care: [],
    });
  }
  return out;
}

// Precautions to show for the user's current medicines.
export function medicationNotes(meds = [], date = null) {
  return meds.filter((m) => m.active !== false && (!date || !m.end || addDaysYmd(m.end, (medClassOf(m)?.afterWeeks || 0) * 7) >= date))
    .map((m) => ({ med: m, cls: medClassOf(m) }))
    .map(({ med, cls }) => ({ med, cls, training: cls?.training || [], food: cls?.food || [], severity: cls?.severity || 'normal' }));
}
