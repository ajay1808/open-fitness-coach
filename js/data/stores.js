// Regions and grocery stores. Your region sets the pack sizes the shopping list uses (the US in oz,
// lb and counts; everywhere else in g, kg and litres) and which chains you can pick. You can shop at
// several stores: each item on the list goes to the first of your stores that carries it, and
// marking it "not in stock" moves it to the next one.
// No store publishes live per-branch stock, so availability is crowd-of-one. Pack sizes are typical,
// not your store's exact ones. Chain names as of December 2026. servings = food servings per pack.
import { FOODS, FOOD_BY_ID } from './foods.js';

const I = (id, name, foodId, servings, section, extra = {}) => ({ id, name, foodId, servings, section, ...extra });

export const SECTIONS = ['Produce', 'Refrigerated', 'Dairy & eggs', 'Frozen', 'Bakery', 'Pantry', 'Drinks', 'Supplements', 'Meat & fish'];
export const CAT_SECTION = { dairy: 'Dairy & eggs', produce: 'Produce', frozen: 'Frozen', bakery: 'Bakery', pantry: 'Pantry', drinks: 'Drinks', supplements: 'Supplements', meat: 'Meat & fish', meal: 'Pantry' };

// packs: 'us' (oz, lb, counts) or 'metric' (g, kg, L).
export const REGIONS = {
  us: { label: 'United States', packs: 'us' },
  ca: { label: 'Canada', packs: 'metric' },
  uk: { label: 'United Kingdom', packs: 'metric' },
  ie: { label: 'Ireland', packs: 'metric' },
  eu: { label: 'Europe (other countries)', packs: 'metric' },
  in: { label: 'India', packs: 'metric' },
  au: { label: 'Australia', packs: 'metric' },
  nz: { label: 'New Zealand', packs: 'metric' },
  sg: { label: 'Singapore', packs: 'metric' },
  ae: { label: 'United Arab Emirates', packs: 'metric' },
  other: { label: 'Somewhere else', packs: 'metric' },
};

// Specialty grocers carry part of the list; the rest goes to your next store.
const PRODUCE = ['spinach', 'salad-veg', 'banana', 'apple', 'orange', 'avocado', 'blueberries', 'potato', 'sweet-potato'];
const INDIAN = new Set([...PRODUCE, 'paneer', 'paneer-lowfat', 'curd', 'buttermilk', 'milk-lowfat', 'egg', 'lentils', 'chickpeas', 'black-beans', 'besan', 'roasted-chana', 'chapati', 'basmati-rice', 'brown-rice', 'oats', 'almonds', 'walnuts', 'peanut-butter', 'olive-oil', 'mixed-veg', 'indian-sweet', 'dark-chocolate', 'chai', 'tea-plain']);
const ASIAN = new Set([...PRODUCE, 'tofu-firm', 'tempeh', 'edamame', 'kimchi', 'soy-milk', 'egg', 'basmati-rice', 'brown-rice', 'mixed-veg', 'broccoli', 'salmon', 'shrimp', 'kombucha']);
const MARKET = new Set([...PRODUCE, 'egg']);

export const KINDS = {
  supermarket: { label: 'Supermarket', note: 'Typical pack sizes, not your store’s exact ones.' },
  warehouse: { label: 'Warehouse club (bulk packs)', bulk: true, note: 'Bulk packs. Stock varies by warehouse and rotates.' },
  discount: { label: 'Discount grocer', note: 'A smaller range that changes weekly.' },
  natural: { label: 'Natural or specialty grocer', note: 'Typical pack sizes, not your store’s exact ones.' },
  online: { label: 'Online or delivery app', note: 'The app shows live stock and offers substitutes.' },
  indian: { label: 'Indian grocery', only: INDIAN, note: 'Dals, flours, paneer, rice and produce. Other items go to your next store.' },
  asian: { label: 'Asian grocery', only: ASIAN, note: 'Tofu, tempeh, kimchi, rice and produce. Other items go to your next store.' },
  market: { label: 'Farmers market or greengrocer', only: MARKET, note: 'Fruit, vegetables and eggs. Other items go to your next store.' },
};

// [label, servings] for a regular pack in the US and metric countries, then the warehouse (bulk) pack.
// name: what to call it on a shopping list when the food's own name is for the cooked dish.
const K = (us, m, bulkUs, bulkM, name) => ({ us, m, bulkUs: bulkUs || us, bulkM: bulkM || m, name });
const PACKS = {
  'greek-yogurt-nf': K(['32 oz tub', 5.3], ['1 kg tub', 5.9], ['48 oz tub', 8], ['2 × 1 kg', 11.8]),
  'greek-yogurt-2': K(['32 oz tub', 5.3], ['1 kg tub', 5.9], ['48 oz tub', 8], ['2 × 1 kg', 11.8]),
  curd: K(['32 oz tub', 3.7], ['1 kg tub', 4.1], ['2 × 32 oz', 7.4], ['2 × 1 kg', 8.2], 'Curd / dahi, plain'),
  kefir: K(['32 fl oz bottle', 3.9], ['1 L bottle', 4.2], ['2 × 32 fl oz', 7.8], ['2 × 1 L', 8.4]),
  buttermilk: K(['1 qt carton', 3.9], ['1 L', 4.2]),
  'cottage-cheese': K(['24 oz tub', 6], ['500 g tub', 4.4], ['3 lb tub', 12], ['2 × 500 g', 8.8]),
  paneer: K(['14 oz block', 7.9], ['400 g block', 8], ['2 × 14 oz', 15.8], ['1 kg', 20]),
  'paneer-lowfat': K(['14 oz block', 7.9], ['400 g block', 8]),
  'milk-lowfat': K(['½ gallon', 7.9], ['2 L', 8.3], ['3 × ½ gallon', 24], ['3 × 2 L', 25]),
  'milk-ultrafiltered': K(['52 fl oz bottle', 6.4], ['1 L', 4.2], ['6 × 52 fl oz', 38], ['6 × 1 L', 25]),
  'soy-milk': K(['½ gallon', 7.9], ['1 L carton', 4.2], ['6 × 32 fl oz', 23.7], ['6 × 1 L', 25]),
  'mozzarella-stick': K(['12 ct', 12], ['8 sticks', 8], ['48 ct', 48], ['24 sticks', 24], 'Mozzarella / string cheese snacks'),
  cheddar: K(['8 oz block', 8], ['400 g block', 14.3], ['2 lb block', 32], ['1 kg block', 35.7]),
  'quesadilla-cheese': K(['8 oz bag', 8], ['200 g bag', 7.1], ['2.5 lb bag', 40], ['1 kg bag', 35.7], 'Shredded cheese'),
  egg: K(['12 ct', 12], ['12 eggs', 12], ['24 ct', 24], ['30 eggs', 30], 'Eggs'),
  'egg-whites': K(['32 oz carton', 7.6], ['500 g carton', 4.2], ['6 × 16 oz', 22.7], ['2 × 1 kg', 16.7]),
  whey: K(['2 lb tub', 30], ['1 kg tub', 33], ['5 lb tub', 75], ['2.5 kg tub', 83]),
  'plant-protein-30': K(['2 lb tub', 16], ['1 kg tub', 20], ['2 × 2 lb', 32], ['2 kg', 40]),
  'protein-shake-rtd': K(['12-pack', 12], ['12 × 330 ml', 12], ['18-pack', 18], ['24 × 330 ml', 24], 'Ready-to-drink protein shakes'),
  'protein-cereal': K(['9 oz box', 6.4], ['400 g box', 10], ['2 × 14 oz', 20], ['2 × 400 g', 20]),
  'tofu-firm': K(['16 oz block', 4.5], ['400 g block', 4], ['4 × 16 oz', 18], ['4 × 400 g', 16]),
  tempeh: K(['8 oz pack', 2.3], ['200 g pack', 2], ['3 × 8 oz', 6.8], ['3 × 200 g', 6]),
  edamame: K(['12 oz frozen bag', 4.5], ['500 g frozen bag', 6.7], ['4 × 12 oz', 18], ['1 kg frozen bag', 13.3], 'Edamame, shelled'),
  chickpeas: K(['15 oz can', 3.5], ['400 g tin', 2], ['8 × 15 oz cans', 28], ['6 × 400 g tins', 12], 'Chickpeas, canned'),
  'black-beans': K(['15 oz can', 3.5], ['400 g tin', 2], ['8 × 15 oz cans', 28], ['6 × 400 g tins', 12], 'Black or kidney beans, canned'),
  lentils: K(['1 lb bag, dry', 13], ['500 g bag, dry', 14], ['4 lb bag, dry', 52], ['2 kg bag, dry', 56], 'Lentils or dal'),
  hummus: K(['10 oz tub', 9.4], ['200 g tub', 6.7], ['32 oz tub', 30], ['3 × 200 g', 20]),
  'roasted-chana': K(['14 oz bag', 13], ['500 g bag', 16.7]),
  besan: K(['2 lb bag', 30], ['1 kg bag', 33], ['4 lb bag', 60], ['2 kg bag', 66]),
  'plant-burger': K(['4-pack', 4], ['2-pack', 2], ['8-pack', 8], ['8-pack', 8], 'Plant-based burger patties'),
  chapati: K(['10 ct pack', 10], ['10 rotis', 10], ['36 ct', 36], ['30 rotis', 30], 'Whole-wheat rotis / chapatis'),
  'ciabatta-roll': K(['6 ct', 6], ['4 rolls', 4], ['12 ct', 12], ['12 rolls', 12], 'Ciabatta rolls'),
  'whole-grain-bread': K(['1 loaf', 20], ['800 g loaf', 20], ['2 loaves', 40], ['2 × 800 g', 40]),
  'high-fiber-tortilla': K(['8 ct', 8], ['8 wraps', 8], ['24 ct', 24], ['2 × 8 wraps', 16], 'High-fiber whole-wheat tortillas'),
  oats: K(['42 oz canister', 30], ['1 kg bag', 25], ['10 lb bag', 113], ['2.5 kg bag', 62]),
  quinoa: K(['12 oz bag, dry', 5.7], ['500 g bag, dry', 8.3], ['4.5 lb bag, dry', 34], ['2 kg bag, dry', 33], 'Quinoa'),
  'brown-rice': K(['2 lb bag, dry', 14], ['1 kg bag, dry', 15], ['6 lb bag, dry', 42], ['5 kg bag, dry', 77], 'Brown rice'),
  'basmati-rice': K(['2 lb bag, dry', 14.6], ['1 kg bag, dry', 16], ['10 lb bag, dry', 73], ['5 kg bag, dry', 80], 'Basmati rice'),
  'pasta-lentil': K(['8 oz box', 4], ['250 g pack', 4.5], ['6 × 8 oz', 24], ['4 × 250 g', 18], 'Lentil or chickpea pasta'),
  'pasta-ww': K(['1 lb box', 8], ['500 g pack', 9], ['6 × 1 lb', 48], ['6 × 500 g', 54], 'Whole-wheat pasta'),
  'corn-tortilla': K(['30 ct pack', 15], ['12 ct pack', 6]),
  'mixed-veg': K(['1 lb frozen bag', 3.4], ['1 kg frozen bag', 7.4], ['5.5 lb frozen bag', 18.5], ['2.5 kg frozen bag', 18.5], 'Mixed vegetables'),
  spinach: K(['5 oz box', 2.4], ['200 g bag', 3.3], ['1 lb box', 7.5], ['500 g bag', 8.3], 'Baby spinach'),
  broccoli: K(['12 oz frozen bag', 2.2], ['1 kg frozen bag', 6.4], ['4 lb frozen bag', 11.6], ['2.5 kg frozen bag', 16], 'Broccoli florets'),
  'salad-veg': K(['about 1 lb', 3.8], ['about 500 g', 4.2], ['about 3 lb', 11], ['about 1.5 kg', 12.5], 'Salad vegetables (cucumber, peppers, tomatoes)'),
  banana: K(['bunch of ~6', 6], ['bunch of ~6', 6], ['3 lb bag', 7], ['1.5 kg', 9], 'Bananas'),
  blueberries: K(['1 pint (11 oz)', 2.1], ['250 g box', 1.7], ['18 oz box', 3.5], ['500 g box', 3.4]),
  'berries-frozen': K(['16 oz bag', 3.2], ['500 g bag', 3.6], ['4 lb bag', 13], ['2 kg bag', 14], 'Mixed berries (frozen)'),
  apple: K(['3 lb bag (~6)', 6], ['1 kg bag (~6)', 6], ['5 lb bag', 10], ['2 kg bag', 12], 'Apples'),
  orange: K(['3 lb bag (~8)', 8], ['1 kg bag (~7)', 7], ['5 lb bag', 15], ['3 kg bag', 20], 'Oranges or mandarins'),
  avocado: K(['bag of 4', 8], ['4 avocados', 8], ['bag of 5–6', 11], ['bag of 6', 12], 'Avocados'),
  'guacamole-cup': K(['6 mini cups', 6], ['200 g tub', 3.5], ['16 mini cups', 16], ['2 × 200 g', 7], 'Guacamole'),
  potato: K(['5 lb bag', 13], ['2 kg bag', 11.6], ['10 lb bag', 26], ['5 kg bag', 29], 'Potatoes'),
  'sweet-potato': K(['3 lb bag', 12], ['1 kg bag', 8.8], ['6 lb bag', 24], ['2 kg bag', 17.5], 'Sweet potatoes'),
  chia: K(['12 oz bag', 14], ['500 g bag', 20.8], ['2 lb bag', 37.8], ['1 kg bag', 41.7], 'Chia seeds'),
  flax: K(['16 oz bag', 32], ['500 g bag', 35.7], ['2 lb bag', 65], ['1 kg bag', 71], 'Ground flaxseed'),
  almonds: K(['16 oz bag', 16], ['400 g bag', 14.3], ['3 lb bag', 48], ['1 kg bag', 35.7]),
  walnuts: K(['16 oz bag', 16], ['400 g bag', 14.3], ['3 lb bag', 48], ['1 kg bag', 35.7]),
  'peanut-butter': K(['16 oz jar', 14], ['340 g jar', 10.6], ['2 × 28 oz', 50], ['1 kg jar', 31]),
  'pb-powder': K(['6.5 oz jar', 15], ['180 g jar', 15], ['30 oz tub', 71], ['500 g', 41]),
  'olive-oil': K(['500 ml bottle', 33], ['500 ml bottle', 33], ['2 L bottle', 135], ['2 L bottle', 135], 'Olive oil or ghee'),
  kimchi: K(['16 oz jar', 12], ['400 g jar', 10.5], ['2 × 16 oz', 24], ['2 × 400 g', 21], 'Kimchi or sauerkraut (refrigerated)'),
  kombucha: K(['16 fl oz bottle', 2], ['4 × 330 ml', 5.5], ['12 × 12 fl oz', 18], ['12 × 330 ml', 16.5]),
  'coffee-black': K(['12 oz bag', 34], ['250 g bag', 25], ['2.5 lb bag', 113], ['1 kg bag', 100], 'Coffee (ground or beans)'),
  'tea-plain': K(['20 tea bags', 20], ['80 tea bags', 80], ['100 tea bags', 100], ['240 tea bags', 240], 'Tea bags'),
  chai: K(['20 chai tea bags', 20], ['40 chai tea bags', 40], ['100 chai tea bags', 100], ['100 chai tea bags', 100], 'Chai tea bags (plus milk and sugar)'),
  'prebiotic-soda': K(['12-pack', 12], ['6 cans', 6], ['12-pack', 12], ['12 cans', 12], 'Prebiotic soda'),
  'dark-chocolate': K(['3.5 oz bar', 10], ['100 g bar', 10], ['4 bars', 40], ['4 × 100 g', 40]),
  'chicken-breast': K(['1.5 lb pack, raw', 4.5], ['1 kg pack, raw', 6.7], ['~6 lb pack, raw', 18], ['2 kg pack, raw', 13], 'Chicken breast'),
  'turkey-ground': K(['1 lb pack', 3], ['500 g pack', 3.3], ['3 lb pack', 9], ['1.5 kg pack', 10], 'Ground turkey'),
  salmon: K(['1 lb fillet', 3.2], ['500 g fillet', 3.6], ['3 lb fillet', 9.7], ['1.5 kg fillet', 10.7], 'Salmon fillet'),
  'tuna-can': K(['5 oz can', 1], ['160 g tin', 1], ['8 cans', 8], ['6 tins', 6], 'Tuna in water'),
  shrimp: K(['1 lb frozen bag', 4], ['400 g frozen bag', 3.5], ['2 lb frozen bag', 8], ['1 kg frozen bag', 8.8], 'Shrimp / prawns'),
  'lean-beef': K(['1 lb pack', 3], ['500 g pack', 3.3], ['3 lb pack', 9], ['1.5 kg pack', 10], 'Lean ground beef'),
  marinara: K(['24 oz jar', 5.4], ['500 g jar', 4], ['2 × 32 oz', 14.5], ['2 × 680 g', 10.9], 'Marinara / tomato pasta sauce'),
  salsa: K(['16 oz jar', 7], ['300 g jar', 4.6], ['38 oz jar', 16.5], ['2 × 300 g', 9.2]),
};

// What a region buys differently. India: rotis are made at home from atta; paneer and curd come in
// smaller packs; milk in 500 ml and 1 L pouches.
const REGION_PACKS = {
  in: {
    chapati: K(null, ['5 kg bag, makes ~160 rotis', 160], null, ['10 kg bag, makes ~320 rotis', 320], 'Whole-wheat atta'),
    paneer: K(null, ['200 g pack', 4], null, ['1 kg pack', 20]),
    'paneer-lowfat': K(null, ['200 g pack', 4], null, ['1 kg pack', 20]),
    curd: K(null, ['400 g cup', 1.6], null, ['1 kg tub', 4.1]),
    'milk-lowfat': K(null, ['1 L pouch', 4.2], null, ['6 × 1 L', 25], 'Toned / low-fat milk'),
    'tofu-firm': K(null, ['200 g pack', 2], null, ['4 × 200 g', 8]),
    egg: K(null, ['6 eggs', 6], null, ['30 eggs (tray)', 30], 'Eggs'),
  },
  uk: { 'black-beans': K(null, ['400 g tin', 2], null, ['6 × 400 g tins', 12], 'Kidney or black beans, tinned'), chickpeas: K(null, ['400 g tin', 2], null, ['6 × 400 g tins', 12], 'Chickpeas, tinned'), egg: K(null, ['12 eggs', 12], null, ['30 eggs', 30], 'Eggs') },
};

const COSTCO_US = [
  I('c-greek-yogurt', 'Kirkland Signature nonfat Greek yogurt (48 oz)', 'greek-yogurt-nf', 8, 'Dairy & eggs'),
  I('c-cottage', 'Cottage cheese, 2% (3 lb tub)', 'cottage-cheese', 12, 'Dairy & eggs'),
  I('c-kefir', 'Lifeway low-fat kefir (2 × 32 oz)', 'kefir', 8, 'Dairy & eggs'),
  I('c-eggs', 'Organic eggs (24 ct)', 'egg', 24, 'Dairy & eggs'),
  I('c-egg-whites', 'Kirkland liquid egg whites (6 × 16 oz)', 'egg-whites', 24, 'Dairy & eggs'),
  I('c-milk', 'Organic 1% milk (3 × ½ gal)', 'milk-lowfat', 24, 'Dairy & eggs'),
  I('c-uf-milk', 'Ultra-filtered milk (case)', 'milk-ultrafiltered', 12, 'Dairy & eggs'),
  I('c-soymilk', 'Organic unsweetened soy milk (case)', 'soy-milk', 12, 'Dairy & eggs'),
  I('c-mozz-snack', 'Mozzarella snack cheese (multi-pack)', 'mozzarella-stick', 24, 'Dairy & eggs'),
  I('c-shred-cheese', 'Shredded Mexican-blend cheese (2.5 lb)', 'quesadilla-cheese', 40, 'Dairy & eggs'),
  I('c-paneer', 'Paneer (where carried)', 'paneer', 8, 'Refrigerated'),
  I('c-tofu', 'Organic extra-firm tofu (4-pack)', 'tofu-firm', 16, 'Refrigerated'),
  I('c-hummus', 'Organic hummus (large tub)', 'hummus', 28, 'Refrigerated'),
  I('c-guac', 'Guacamole mini cups (multi-pack)', 'guacamole-cup', 16, 'Refrigerated'),
  I('c-kimchi', 'Kimchi or sauerkraut (refrigerated jar)', 'kimchi', 20, 'Refrigerated'),
  I('c-chapati', 'Fresh whole-wheat chapatis (36 ct)', 'chapati', 36, 'Refrigerated'),
  I('c-plant-burger', 'Plant-based burger patties (8 ct)', 'plant-burger', 8, 'Frozen'),
  I('c-mixed-veg', 'Frozen mixed vegetables (5.5 lb)', 'mixed-veg', 20, 'Frozen'),
  I('c-broccoli', 'Frozen broccoli florets (4 lb)', 'broccoli', 14, 'Frozen'),
  I('c-edamame', 'Organic shelled edamame (frozen bags)', 'edamame', 20, 'Frozen'),
  I('c-berries', 'Frozen triple berry blend (4 lb)', 'berries-frozen', 16, 'Frozen'),
  I('c-blueberries', 'Fresh blueberries (18 oz)', 'blueberries', 3.5, 'Produce'),
  I('c-bananas', 'Bananas (3 lb bunch)', 'banana', 7, 'Produce'),
  I('c-apples', 'Apples (bag)', 'apple', 10, 'Produce'),
  I('c-oranges', 'Mandarins/oranges (bag)', 'orange', 15, 'Produce'),
  I('c-avocado', 'Avocados (bag of 5–6)', 'avocado', 11, 'Produce'),
  I('c-spinach', 'Organic baby spinach (1 lb)', 'spinach', 7.5, 'Produce'),
  I('c-salad-veg', 'Mini sweet peppers + Persian cucumbers', 'salad-veg', 10, 'Produce'),
  I('c-ciabatta', 'Ciabatta rolls (12 ct)', 'ciabatta-roll', 12, 'Bakery'),
  I('c-bread', 'Whole-grain bread (2 loaves)', 'whole-grain-bread', 40, 'Bakery'),
  I('c-tortilla', 'High-fiber whole-wheat tortillas', 'high-fiber-tortilla', 24, 'Bakery'),
  I('c-oats', 'Organic old-fashioned rolled oats (10 lb)', 'oats', 113, 'Pantry'),
  I('c-quinoa', 'Organic quinoa (4.5 lb)', 'quinoa', 40, 'Pantry'),
  I('c-brown-rice', 'Organic brown rice', 'brown-rice', 40, 'Pantry'),
  I('c-basmati', 'Basmati rice (10 lb)', 'basmati-rice', 100, 'Pantry'),
  I('c-chickpeas', 'Organic garbanzo beans (8 cans)', 'chickpeas', 28, 'Pantry'),
  I('c-black-beans', 'Organic black beans (8 cans)', 'black-beans', 28, 'Pantry'),
  I('c-lentils', 'Lentils (dry, large bag)', 'lentils', 50, 'Pantry'),
  I('c-chia', 'Organic chia seeds', 'chia', 40, 'Pantry'),
  I('c-flax', 'Organic ground flaxseed', 'flax', 40, 'Pantry'),
  I('c-almonds', 'Almonds (3 lb)', 'almonds', 48, 'Pantry'),
  I('c-walnuts', 'Walnuts (3 lb)', 'walnuts', 48, 'Pantry'),
  I('c-pb-powder', 'Powdered peanut butter', 'pb-powder', 30, 'Pantry'),
  I('c-lentil-pasta', 'Lentil / chickpea pasta (multi-pack)', 'pasta-lentil', 16, 'Pantry'),
  I('c-protein-cereal', 'High-protein cereal (box)', 'protein-cereal', 18, 'Pantry'),
  I('c-plant-protein', 'Plant protein powder (tub)', 'plant-protein-30', 20, 'Supplements'),
  I('c-whey', 'Whey protein powder (tub)', 'whey', 75, 'Supplements'),
  I('c-rtd-shake', 'Ready-to-drink protein shakes (18 ct)', 'protein-shake-rtd', 18, 'Supplements'),
  I('c-prebiotic-soda', 'Prebiotic soda (variety pack)', 'prebiotic-soda', 12, 'Drinks'),
  I('c-kombucha', 'Kombucha (multi-pack)', 'kombucha', 12, 'Drinks'),
  I('c-chicken', 'Chicken breast (fresh, ~6 lb)', 'chicken-breast', 24, 'Meat & fish'),
  I('c-salmon', 'Salmon fillet (~3 lb)', 'salmon', 12, 'Meat & fish'),
  I('c-tuna', 'Canned tuna (8 cans)', 'tuna-can', 8, 'Pantry'),
];

// regions: where a chain operates ('*' = anywhere). items: a hand-made list for one region (Costco US).
const S = (id, label, kind, regions, extra = {}) => ({ id, label, kind, regions, ...extra });
export const STORE_LIST = [
  S('supermarket', 'Local supermarket', 'supermarket', ['*'], { pop: true }),
  S('costco', 'Costco', 'warehouse', ['us', 'ca', 'uk', 'eu', 'au', 'nz'], { pop: true, items: COSTCO_US, itemsRegion: 'us',
    note: 'Costco carries different items in each warehouse and rotates them. Mark anything you can’t find; check same-day delivery in the Costco app for live stock.' }),
  // United States: national chains first, then regional chains (area in brackets helps search).
  S('walmart', 'Walmart', 'supermarket', ['us', 'ca'], { pop: true }),
  S('target', 'Target', 'supermarket', ['us'], { pop: true }),
  S('kroger', 'Kroger', 'supermarket', ['us'], { pop: true }),
  S('safeway', 'Safeway', 'supermarket', ['us'], { pop: true, area: 'West, Mid-Atlantic' }),
  S('albertsons', 'Albertsons', 'supermarket', ['us'], { area: 'West, South' }),
  S('heb', 'H-E-B', 'supermarket', ['us'], { pop: true, area: 'Texas' }),
  S('publix', 'Publix', 'supermarket', ['us'], { pop: true, area: 'Southeast' }),
  S('trader-joes', 'Trader Joe’s', 'natural', ['us'], { pop: true }),
  S('whole-foods', 'Whole Foods Market', 'natural', ['us'], { pop: true }),
  S('aldi', 'Aldi', 'discount', ['us', 'uk', 'ie', 'eu', 'au'], { pop: true }),
  S('sams-club', 'Sam’s Club', 'warehouse', ['us'], { pop: true }),
  S('bjs', 'BJ’s Wholesale Club', 'warehouse', ['us'], { area: 'East' }),
  S('amazon-fresh', 'Amazon Fresh', 'online', ['us', 'uk', 'in'], { pop: true }),
  S('instacart', 'Instacart', 'online', ['us', 'ca'], { pop: true }),
  S('lidl', 'Lidl', 'discount', ['us', 'uk', 'ie', 'eu'], { area: 'East Coast' }),
  S('sprouts', 'Sprouts Farmers Market', 'natural', ['us'], { pop: true }),
  S('meijer', 'Meijer', 'supermarket', ['us'], { area: 'Midwest' }),
  S('wegmans', 'Wegmans', 'supermarket', ['us'], { area: 'Northeast, Mid-Atlantic' }),
  S('shoprite', 'ShopRite', 'supermarket', ['us'], { area: 'Northeast' }),
  S('stop-and-shop', 'Stop & Shop', 'supermarket', ['us'], { area: 'Northeast' }),
  S('giant-food', 'Giant Food', 'supermarket', ['us'], { area: 'DC, Maryland, Virginia' }),
  S('giant-company', 'Giant (The Giant Company)', 'supermarket', ['us'], { area: 'Pennsylvania' }),
  S('food-lion', 'Food Lion', 'supermarket', ['us'], { area: 'Southeast' }),
  S('harris-teeter', 'Harris Teeter', 'supermarket', ['us'], { area: 'Southeast, Mid-Atlantic' }),
  S('hy-vee', 'Hy-Vee', 'supermarket', ['us'], { area: 'Midwest' }),
  S('ralphs', 'Ralphs', 'supermarket', ['us'], { area: 'Southern California' }),
  S('fred-meyer', 'Fred Meyer', 'supermarket', ['us'], { area: 'Pacific Northwest' }),
  S('king-soopers', 'King Soopers', 'supermarket', ['us'], { area: 'Colorado' }),
  S('frys', 'Fry’s Food', 'supermarket', ['us'], { area: 'Arizona' }),
  S('smiths', 'Smith’s', 'supermarket', ['us'], { area: 'Utah, Nevada' }),
  S('qfc', 'QFC', 'supermarket', ['us'], { area: 'Seattle area' }),
  S('marianos', 'Mariano’s', 'supermarket', ['us'], { area: 'Chicago area' }),
  S('dillons', 'Dillons', 'supermarket', ['us'], { area: 'Kansas' }),
  S('vons', 'Vons', 'supermarket', ['us'], { area: 'Southern California' }),
  S('jewel-osco', 'Jewel-Osco', 'supermarket', ['us'], { area: 'Chicago area' }),
  S('acme', 'Acme Markets', 'supermarket', ['us'], { area: 'Philadelphia, New Jersey' }),
  S('shaws', 'Shaw’s', 'supermarket', ['us'], { area: 'New England' }),
  S('tom-thumb', 'Tom Thumb', 'supermarket', ['us'], { area: 'Dallas area, Texas' }),
  S('randalls', 'Randalls', 'supermarket', ['us'], { area: 'Houston, Austin, Texas' }),
  S('central-market', 'Central Market', 'natural', ['us'], { area: 'Texas' }),
  S('winn-dixie', 'Winn-Dixie', 'supermarket', ['us'], { area: 'Southeast' }),
  S('hannaford', 'Hannaford', 'supermarket', ['us'], { area: 'Northeast' }),
  S('price-chopper', 'Price Chopper / Market 32', 'supermarket', ['us'], { area: 'Northeast' }),
  S('market-basket', 'Market Basket', 'supermarket', ['us'], { area: 'New England' }),
  S('big-y', 'Big Y', 'supermarket', ['us'], { area: 'New England' }),
  S('tops', 'Tops Markets', 'supermarket', ['us'], { area: 'New York, Pennsylvania' }),
  S('giant-eagle', 'Giant Eagle', 'supermarket', ['us'], { area: 'Pennsylvania, Ohio' }),
  S('weis', 'Weis Markets', 'supermarket', ['us'], { area: 'Mid-Atlantic' }),
  S('ingles', 'Ingles', 'supermarket', ['us'], { area: 'Southeast' }),
  S('lowes-foods', 'Lowes Foods', 'supermarket', ['us'], { area: 'Carolinas' }),
  S('food-city', 'Food City', 'supermarket', ['us'], { area: 'Tennessee, Virginia, Kentucky' }),
  S('piggly-wiggly', 'Piggly Wiggly', 'supermarket', ['us'], { area: 'South' }),
  S('schnucks', 'Schnucks', 'supermarket', ['us'], { area: 'St. Louis area' }),
  S('festival-foods', 'Festival Foods', 'supermarket', ['us'], { area: 'Wisconsin' }),
  S('woodmans', 'Woodman’s', 'supermarket', ['us'], { area: 'Wisconsin, Illinois' }),
  S('fareway', 'Fareway', 'supermarket', ['us'], { area: 'Iowa' }),
  S('brookshires', 'Brookshire’s', 'supermarket', ['us'], { area: 'Texas, Louisiana' }),
  S('bashas', 'Bashas’', 'supermarket', ['us'], { area: 'Arizona' }),
  S('raleys', 'Raley’s', 'supermarket', ['us'], { area: 'Northern California, Nevada' }),
  S('stater-bros', 'Stater Bros.', 'supermarket', ['us'], { area: 'Southern California' }),
  S('smart-final', 'Smart & Final', 'warehouse', ['us'], { area: 'West' }),
  S('winco', 'WinCo Foods', 'discount', ['us'], { area: 'West' }),
  S('food-4-less', 'Food 4 Less', 'discount', ['us'], { area: 'California, Midwest' }),
  S('grocery-outlet', 'Grocery Outlet', 'discount', ['us'], { area: 'West, Mid-Atlantic' }),
  S('save-a-lot', 'Save A Lot', 'discount', ['us']),
  S('dollar-general', 'Dollar General', 'discount', ['us']),
  S('key-food', 'Key Food', 'supermarket', ['us'], { area: 'New York City' }),
  S('fairway', 'Fairway Market', 'supermarket', ['us'], { area: 'New York City' }),
  S('fiesta', 'Fiesta Mart', 'supermarket', ['us'], { area: 'Texas' }),
  S('vallarta', 'Vallarta Supermarkets', 'supermarket', ['us'], { area: 'California' }),
  S('northgate', 'Northgate Market', 'supermarket', ['us'], { area: 'Southern California' }),
  S('cardenas', 'Cardenas Markets', 'supermarket', ['us'], { area: 'West' }),
  S('natural-grocers', 'Natural Grocers', 'natural', ['us'], { area: 'West, Midwest' }),
  S('fresh-thyme', 'Fresh Thyme Market', 'natural', ['us'], { area: 'Midwest' }),
  S('the-fresh-market', 'The Fresh Market', 'natural', ['us'], { area: 'East, South' }),
  S('erewhon', 'Erewhon', 'natural', ['us'], { area: 'Los Angeles' }),
  S('patel-brothers', 'Patel Brothers', 'indian', ['us']),
  S('h-mart', 'H Mart', 'asian', ['us', 'ca', 'uk']),
  S('99-ranch', '99 Ranch Market', 'asian', ['us']),
  S('freshdirect', 'FreshDirect', 'online', ['us'], { area: 'New York, New Jersey, Philadelphia' }),
  S('thrive-market', 'Thrive Market', 'online', ['us']),
  S('misfits-market', 'Misfits Market', 'online', ['us']),
  S('gopuff', 'Gopuff', 'online', ['us']),
  S('delivery-apps', 'DoorDash, Uber Eats or Shipt', 'online', ['us', 'ca', 'au', 'nz']),
  S('loblaw', 'Loblaws, No Frills or Superstore', 'supermarket', ['ca'], { pop: true }),
  S('sobeys', 'Sobeys, Safeway or FreshCo', 'supermarket', ['ca'], { pop: true }),
  S('metro-ca', 'Metro or Food Basics', 'supermarket', ['ca']),
  S('tesco', 'Tesco', 'supermarket', ['uk', 'ie'], { pop: true }),
  S('sainsburys', 'Sainsbury’s', 'supermarket', ['uk'], { pop: true }),
  S('asda', 'Asda', 'supermarket', ['uk'], { pop: true }),
  S('morrisons', 'Morrisons', 'supermarket', ['uk']),
  S('waitrose', 'Waitrose', 'supermarket', ['uk']),
  S('ms-food', 'M&S Food', 'natural', ['uk']),
  S('ocado', 'Ocado', 'online', ['uk']),
  S('dunnes', 'Dunnes Stores', 'supermarket', ['ie'], { pop: true }),
  S('supervalu', 'SuperValu', 'supermarket', ['ie']),
  S('carrefour', 'Carrefour', 'supermarket', ['eu', 'ae'], { pop: true }),
  S('rewe', 'Rewe', 'supermarket', ['eu'], { pop: true }),
  S('edeka', 'Edeka', 'supermarket', ['eu']),
  S('kaufland', 'Kaufland', 'supermarket', ['eu']),
  S('albert-heijn', 'Albert Heijn', 'supermarket', ['eu']),
  S('mercadona', 'Mercadona', 'supermarket', ['eu']),
  S('bigbasket', 'BigBasket', 'online', ['in'], { pop: true }),
  S('blinkit', 'Blinkit', 'online', ['in'], { pop: true }),
  S('zepto', 'Zepto', 'online', ['in'], { pop: true }),
  S('instamart', 'Swiggy Instamart', 'online', ['in']),
  S('dmart', 'DMart', 'supermarket', ['in'], { pop: true }),
  S('reliance', 'Reliance Smart or JioMart', 'supermarket', ['in']),
  S('natures-basket', 'Nature’s Basket', 'natural', ['in']),
  S('kirana', 'Local kirana store', 'supermarket', ['in']),
  S('lulu', 'Lulu Hypermarket', 'supermarket', ['ae', 'in'], { pop: true }),
  S('woolworths', 'Woolworths', 'supermarket', ['au', 'nz'], { pop: true }),
  S('coles', 'Coles', 'supermarket', ['au'], { pop: true }),
  S('iga', 'IGA', 'supermarket', ['au']),
  S('new-world', 'New World', 'supermarket', ['nz'], { pop: true }),
  S('paknsave', 'PAK’nSAVE', 'discount', ['nz']),
  S('fairprice', 'FairPrice', 'supermarket', ['sg'], { pop: true }),
  S('cold-storage', 'Cold Storage', 'supermarket', ['sg']),
  S('sheng-siong', 'Sheng Siong', 'supermarket', ['sg']),
  S('redmart', 'RedMart', 'online', ['sg']),
  S('spinneys', 'Spinneys', 'supermarket', ['ae'], { pop: true }),
  S('union-coop', 'Union Coop', 'supermarket', ['ae']),
  S('choithrams', 'Choithrams', 'supermarket', ['ae']),
  S('indian-grocery', 'Indian grocery', 'indian', ['*'], { pop: true }),
  S('asian-grocery', 'Asian grocery', 'asian', ['*'], { pop: true }),
  S('market', 'Farmers market or greengrocer', 'market', ['*'], { pop: true }),
  S('warehouse', 'Another warehouse club', 'warehouse', ['*']),
  S('online', 'Another online grocer or delivery app', 'online', ['*']),
];
export const STORES = Object.fromEntries(STORE_LIST.map((s) => [s.id, s]));

export const storesIn = (region) => STORE_LIST.filter((s) => s.regions.includes('*') || s.regions.includes(region));
// Store search: name, area or kind ("indian", "warehouse", "texas").
const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’'.&]/g, '').replace(/\s+/g, ' ');
export function searchStores(q, region, extra = []) {
  const all = [...storesIn(region), ...extra];
  const t = fold(q).trim();
  if (!t) return all.filter((s) => s.pop || s.custom);
  const words = t.split(' ');
  return all.filter((s) => { const hay = fold(`${s.label} ${s.area || ''} ${KINDS[s.kind]?.label || ''}`); return words.every((w) => hay.includes(w)); });
}

// Your region: the profile's, else a guess from the old single-store setting, the browser language
// and the time zone (nothing leaves the device).
const EU = /^(AT|BE|BG|CH|CY|CZ|DE|DK|EE|ES|FI|FR|GR|HR|HU|IS|IT|LI|LT|LU|LV|MT|NL|NO|PL|PT|RO|SE|SI|SK)$/;
const US_TZ = /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Juneau|Adak|Nome|Sitka|Yakutat|Metlakatla|Menominee|Indiana|Kentucky|North_Dakota)|Pacific\/Honolulu)/;
const CA_TZ = /^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|Regina|St_Johns|Moncton|Montreal|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Dawson_Creek|Swift_Current)/;
export function guessRegion(lang = globalThis.navigator?.language || '', tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })()) {
  const cc = (String(lang).split(/[-_]/)[1] || '').toUpperCase();
  const byCc = { US: 'us', CA: 'ca', GB: 'uk', UK: 'uk', IE: 'ie', IN: 'in', AU: 'au', NZ: 'nz', SG: 'sg', AE: 'ae' };
  if (byCc[cc]) return byCc[cc];
  if (EU.test(cc)) return 'eu';
  if (US_TZ.test(tz)) return 'us';
  if (CA_TZ.test(tz)) return 'ca';
  if (/^Europe\/London/.test(tz)) return 'uk';
  if (/^Europe\/Dublin/.test(tz)) return 'ie';
  if (/^Europe\//.test(tz)) return 'eu';
  if (/^Asia\/(Kolkata|Calcutta)/.test(tz)) return 'in';
  if (/^Australia\//.test(tz)) return 'au';
  if (/^Pacific\/Auckland/.test(tz)) return 'nz';
  if (/^Asia\/Singapore/.test(tz)) return 'sg';
  if (/^Asia\/Dubai/.test(tz)) return 'ae';
  return 'other';
}
export const regionOf = (p = {}) => (REGIONS[p.region] ? p.region : p.store === 'costco' ? 'us' : guessRegion());

// The stores you picked, main store first. Old profiles have one `store`.
export function myStores(p = {}) {
  const custom = Object.fromEntries((p.customStores || []).map((s) => [s.id, { ...s, regions: ['*'], custom: true }]));
  const ids = p.stores?.length ? p.stores : [p.store || 'supermarket'];
  const list = ids.map((id) => custom[id] || STORES[id]).filter(Boolean);
  return list.length ? list : [STORES.supermarket];
}

// After a region change: keep the stores that are there (and your own), else a local supermarket.
export function keepStoresFor(ids = [], region, customStores = []) {
  const mine = new Set(customStores.map((s) => s.id));
  const keep = ids.filter((id) => mine.has(id) || (STORES[id] && (STORES[id].regions.includes('*') || STORES[id].regions.includes(region))));
  return keep.length ? keep : ['supermarket'];
}

export function packFor(foodId, { region = 'us', bulk = false } = {}) {
  const sys = REGIONS[region]?.packs || 'metric';
  const k = REGION_PACKS[region]?.[foodId] || PACKS[foodId];
  if (!k) return null;
  const pick = sys === 'us' ? (bulk ? k.bulkUs : k.us) : (bulk ? k.bulkM : k.m);
  const base = PACKS[foodId];
  const fallback = sys === 'us' ? (bulk ? base?.bulkUs : base?.us) : (bulk ? base?.bulkM : base?.m);
  const [label, servings] = pick || fallback || [];
  return label ? { label, servings, name: k.name || base?.name || null } : null;
}

// What a store carries, as shopping-list items: the hand-made list where there is one for your
// region, otherwise typical packs for every food the store's kind sells.
const cache = new Map();
export function storeItems(store, region = 'us') {
  if (!store) return [];
  if (store.items && (!store.itemsRegion || store.itemsRegion === region)) return store.items;
  const key = `${store.id}|${store.kind}|${region}`;
  if (cache.has(key)) return cache.get(key);
  const kind = KINDS[store.kind] || KINDS.supermarket;
  const out = [];
  for (const f of FOODS) {
    if (f.cat === 'meal' || (f.tags || []).includes('alcohol')) continue;
    if (kind.only && !kind.only.has(f.id)) continue;
    const pk = packFor(f.id, { region, bulk: !!kind.bulk });
    out.push(I(`${store.id}:${f.id}`, pk ? `${pk.name || f.name} · ${pk.label}` : f.name, f.id, pk?.servings || null, CAT_SECTION[f.cat] || 'Pantry'));
  }
  cache.set(key, out);
  return out;
}

export const storeNote = (s, region) => (s.items && s.itemsRegion === region && s.note) || KINDS[s.kind]?.note || '';
export const foodName = (id) => FOOD_BY_ID[id]?.name || id;

// Old API: the items of one built-in store.
export function storeItemsFor(storeId, region = 'us') {
  return storeItems(STORES[storeId] || STORES.supermarket, region);
}
