// Starter food library. Values are per listed serving, rounded, from USDA FoodData Central
// or typical US labels. They are reference values, not your exact product: scan the barcode or
// enter the label once and the app will use your exact numbers from then on.
// contains: dairy, egg, meat, fish, shellfish, gluten, soy, nuts, peanut, sesame, alcohol
// cat = shopping section. probiotic = live cultures. fermented = fermented but usually cooked/pasteurized.

const F = (id, name, serving, kcal, protein, carbs, fat, fiber, contains = [], extra = {}) =>
  ({ id, name, serving, kcal, protein, carbs, fat, fiber, contains, source: 'reference', ...extra });

export const FOODS = [
  // Dairy & eggs
  F('greek-yogurt-nf', 'Greek yogurt, plain nonfat', '¾ cup (170 g)', 100, 18, 6, 0, 0, ['dairy'], { probiotic: true, cat: 'dairy' }),
  F('greek-yogurt-2', 'Greek yogurt, plain 2%', '¾ cup (170 g)', 130, 17, 6, 4, 0, ['dairy'], { probiotic: true, cat: 'dairy' }),
  F('curd', 'Curd / dahi (whole milk yogurt)', '1 cup (245 g)', 150, 8.5, 11.4, 8, 0, ['dairy'], { probiotic: true, cat: 'dairy' }),
  F('kefir', 'Kefir, low-fat plain', '1 cup (240 ml)', 110, 10, 12, 2, 0, ['dairy'], { probiotic: true, cat: 'dairy' }),
  F('buttermilk', 'Buttermilk / chaas, cultured', '1 cup (240 ml)', 100, 8, 12, 2, 0, ['dairy'], { probiotic: true, cat: 'dairy' }),
  F('cottage-cheese', 'Cottage cheese, 2%', '½ cup (113 g)', 90, 12, 5, 2.5, 0, ['dairy'], { probiotic: true, cat: 'dairy', note: 'Probiotic only if label says live cultures' }),
  F('paneer', 'Paneer', '50 g', 150, 9, 1.5, 12, 0, ['dairy'], { cat: 'dairy' }),
  F('paneer-lowfat', 'Paneer, low-fat', '50 g', 100, 10, 2, 5.5, 0, ['dairy'], { cat: 'dairy' }),
  F('milk-lowfat', 'Milk, 1% low-fat', '1 cup (240 ml)', 102, 8, 12, 2.4, 0, ['dairy'], { cat: 'dairy' }),
  F('milk-ultrafiltered', 'Ultra-filtered milk, 2%', '1 cup (240 ml)', 120, 13, 6, 4.5, 0, ['dairy'], { cat: 'dairy' }),
  F('soy-milk', 'Soy milk, unsweetened', '1 cup (240 ml)', 80, 7, 4, 4, 1, ['soy'], { cat: 'dairy' }),
  F('mozzarella-stick', 'Mozzarella snack / string cheese', '1 piece (28 g)', 70, 6, 1, 5, 0, ['dairy'], { cat: 'dairy' }),
  F('cheddar', 'Cheddar / aged cheese', '1 oz (28 g)', 115, 7, 0.4, 9.5, 0, ['dairy'], { fermented: true, cat: 'dairy' }),
  F('quesadilla-cheese', 'Shredded cheese (quesadilla/Mexican blend)', '¼ cup (28 g)', 110, 6.5, 1, 9, 0, ['dairy'], { cat: 'dairy' }),
  F('egg', 'Egg, large', '1 egg', 72, 6.3, 0.4, 4.8, 0, ['egg'], { cat: 'dairy' }),
  F('egg-whites', 'Liquid egg whites', '½ cup (120 g)', 60, 12, 1, 0, 0, ['egg'], { cat: 'dairy' }),
  F('whey', 'Whey protein powder', '1 scoop (30 g)', 120, 24, 3, 1.5, 0, ['dairy'], { cat: 'supplements' }),
  F('plant-protein-30', 'Plant protein powder (30 g protein serving)', '2 scoops', 170, 30, 7, 4, 2, ['soy'], { cat: 'supplements', aliases: ['protein shake', 'vegan protein', 'pea protein', 'orgain'] }),
  F('protein-shake-rtd', 'Ready-to-drink protein shake (30 g)', '1 bottle (325 ml)', 160, 30, 5, 3, 1, ['dairy'], { cat: 'supplements' }),
  F('protein-cereal', 'High-protein cereal', '1 serving (40 g)', 160, 20, 13, 5, 2, ['dairy', 'nuts'], { cat: 'pantry' }),

  // Legumes & soy
  F('tofu-firm', 'Tofu, extra-firm', '100 g', 120, 13, 2.5, 7, 1, ['soy'], { cat: 'produce' }),
  F('tempeh', 'Tempeh', '100 g', 190, 20, 8, 11, 6, ['soy'], { fermented: true, cat: 'produce' }),
  F('edamame', 'Edamame, shelled (frozen)', '½ cup (75 g)', 95, 9, 7, 4, 4, ['soy'], { cat: 'frozen' }),
  F('chickpeas', 'Chickpeas, canned, drained', '½ cup (120 g)', 105, 6, 17, 2, 5, [], { cat: 'pantry' }),
  F('chole', 'Chole (chickpea curry)', '1 cup', 270, 12, 38, 8, 11, [], { cat: 'meal', cuisine: 'indian' }),
  F('rajma', 'Rajma (kidney bean curry)', '1 cup', 240, 13, 36, 5, 12, [], { cat: 'meal', cuisine: 'indian' }),
  F('dal-toor', 'Toor dal, cooked', '1 cup', 200, 12, 34, 2.5, 8, [], { cat: 'meal', cuisine: 'indian' }),
  F('dal-moong', 'Moong dal, cooked', '1 cup', 210, 14, 38, 1, 12, [], { cat: 'meal', cuisine: 'indian' }),
  F('lentils', 'Lentils, cooked', '½ cup', 115, 9, 20, 0.4, 8, [], { cat: 'pantry' }),
  F('black-beans', 'Black beans, canned, drained', '½ cup', 110, 7, 20, 0.5, 8, [], { cat: 'pantry' }),
  F('hummus', 'Hummus', '2 tbsp (30 g)', 70, 2, 4, 5, 1.5, ['sesame'], { cat: 'dairy' }),
  F('roasted-chana', 'Roasted chana', '¼ cup (30 g)', 120, 6, 18, 2, 5, [], { cat: 'pantry' }),
  F('besan', 'Besan (chickpea flour)', '¼ cup (30 g)', 110, 6, 17, 2, 3, [], { cat: 'pantry' }),
  F('plant-burger', 'Plant-based burger patty', '1 patty (113 g)', 240, 19, 9, 14, 5, ['soy'], { cat: 'frozen' }),

  // Grains & breads
  F('chapati', 'Whole-wheat roti / chapati', '1 roti (~40 g)', 110, 3.5, 19, 2.5, 3, ['gluten'], { cat: 'bakery', cuisine: 'indian' }),
  F('ciabatta-roll', 'Ciabatta roll', '1 roll (85 g)', 230, 8, 45, 2, 2, ['gluten'], { cat: 'bakery' }),
  F('whole-grain-bread', 'Whole-grain bread', '1 slice', 110, 5, 22, 1.5, 5, ['gluten'], { cat: 'bakery' }),
  F('high-fiber-tortilla', 'High-fiber whole-wheat tortilla', '1 tortilla', 70, 5, 19, 2.5, 15, ['gluten'], { cat: 'bakery' }),
  F('oats', 'Rolled oats, dry', '½ cup (40 g)', 150, 5, 27, 3, 4, [], { cat: 'pantry' }),
  F('quinoa', 'Quinoa, cooked', '1 cup', 222, 8, 39, 3.6, 5, [], { cat: 'pantry' }),
  F('brown-rice', 'Brown rice, cooked', '1 cup', 218, 5, 46, 1.6, 3.5, [], { cat: 'pantry' }),
  F('basmati-rice', 'Basmati rice, cooked', '1 cup', 205, 4.3, 45, 0.4, 0.6, [], { cat: 'pantry', cuisine: 'indian' }),
  F('idli', 'Idli', '1 idli (40 g)', 58, 2, 12, 0.4, 0.6, [], { fermented: true, cat: 'meal', cuisine: 'indian' }),
  F('dosa', 'Dosa, plain', '1 medium', 135, 3, 22, 3.7, 1, [], { fermented: true, cat: 'meal', cuisine: 'indian' }),
  F('egg-white-dosa', 'Egg-white dosa', '1 dosa', 180, 12, 24, 4, 1.5, ['egg'], { fermented: true, cat: 'meal', cuisine: 'indian' }),
  F('poha', 'Poha', '1 cup', 250, 5, 45, 6, 2, [], { cat: 'meal', cuisine: 'indian' }),
  F('pasta-lentil', 'Lentil / chickpea pasta, dry', '2 oz (56 g)', 190, 13, 32, 1.5, 6, [], { cat: 'pantry' }),

  // Vegetables & fruit
  F('mixed-veg', 'Frozen mixed vegetables', '1 cup', 80, 4, 16, 0.5, 5, [], { cat: 'frozen' }),
  F('spinach', 'Spinach, raw', '2 cups (60 g)', 14, 1.7, 2.2, 0.2, 1.3, [], { cat: 'produce' }),
  F('broccoli', 'Broccoli, cooked', '1 cup', 55, 3.7, 11, 0.6, 5, [], { cat: 'frozen' }),
  F('salad-veg', 'Cucumber, peppers, tomato salad', '1 cup', 30, 1, 6, 0.2, 2, [], { cat: 'produce' }),
  F('sabzi', 'Mixed vegetable sabzi', '1 cup', 150, 4, 16, 8, 5, [], { cat: 'meal', cuisine: 'indian' }),
  F('palak', 'Palak (spinach gravy)', '1 cup', 120, 5, 10, 7, 5, [], { cat: 'meal', cuisine: 'indian' }),
  F('banana', 'Banana', '1 medium', 105, 1.3, 27, 0.4, 3.1, [], { cat: 'produce' }),
  F('blueberries', 'Blueberries', '1 cup', 84, 1, 21, 0.5, 3.6, [], { cat: 'produce' }),
  F('berries-frozen', 'Mixed berries, frozen', '1 cup', 70, 1, 17, 0.5, 5, [], { cat: 'frozen' }),
  F('apple', 'Apple', '1 medium', 95, 0.5, 25, 0.3, 4.4, [], { cat: 'produce' }),
  F('orange', 'Orange', '1 medium', 62, 1.2, 15, 0.2, 3.1, [], { cat: 'produce' }),
  F('avocado', 'Avocado', '½ fruit', 120, 1.5, 6, 11, 5, [], { cat: 'produce' }),
  F('guacamole-cup', 'Guacamole mini cup', '1 cup (57 g)', 100, 1, 5, 9, 3.5, [], { cat: 'dairy' }),

  // Nuts, seeds, fats
  F('chia', 'Chia seeds', '2 tbsp (24 g)', 120, 4, 10, 8, 10, [], { cat: 'pantry' }),
  F('flax', 'Ground flaxseed', '2 tbsp (14 g)', 75, 2.6, 4, 6, 3.8, [], { cat: 'pantry' }),
  F('almonds', 'Almonds', '1 oz (28 g)', 164, 6, 6, 14, 3.5, ['nuts'], { cat: 'pantry' }),
  F('walnuts', 'Walnuts', '1 oz (28 g)', 185, 4.3, 3.9, 18.5, 1.9, ['nuts'], { cat: 'pantry' }),
  F('peanut-butter', 'Peanut butter', '2 tbsp', 190, 7, 7, 16, 2.5, ['peanut'], { cat: 'pantry' }),
  F('pb-powder', 'Powdered peanut butter', '2 tbsp', 60, 6, 5, 1.5, 1, ['peanut'], { cat: 'pantry' }),
  F('olive-oil', 'Olive oil / ghee', '1 tbsp', 120, 0, 0, 14, 0, [], { cat: 'pantry' }),

  // Fermented extras & drinks
  F('kimchi', 'Kimchi / sauerkraut (raw, refrigerated)', '¼ cup', 10, 0.5, 2, 0, 1, [], { probiotic: true, cat: 'produce' }),
  F('kombucha', 'Kombucha', '8 oz', 30, 0, 7, 0, 0, [], { probiotic: true, cat: 'drinks' }),
  F('prebiotic-soda', 'Prebiotic soda (9 g fiber)', '1 can', 45, 0, 15, 0, 9, [], { cat: 'drinks' }),
  F('coffee-black', 'Coffee, black', '1 cup (240 ml)', 2, 0.3, 0, 0, 0, [], { cat: 'drinks', aliases: ['americano', 'espresso', 'drip coffee', 'cold brew'] }),
  F('tea-plain', 'Tea, plain (no milk or sugar)', '1 cup (240 ml)', 2, 0, 0.5, 0, 0, [], { cat: 'drinks', aliases: ['green tea', 'black tea', 'herbal tea'] }),
  F('chai', 'Masala chai with milk and sugar', '1 cup (240 ml)', 110, 3.5, 16, 3.5, 0, ['dairy'], { cat: 'drinks', aliases: ['chai', 'milk tea', 'chai latte'] }),
  F('beer', 'Beer, light', '12 oz', 105, 1, 6, 0, 0, ['alcohol', 'gluten'], { cat: 'drinks', tags: ['alcohol'] }),
  F('beer-regular', 'Beer, regular', '12 oz', 155, 1.6, 13, 0, 0, ['alcohol', 'gluten'], { cat: 'drinks', tags: ['alcohol'] }),
  F('dark-chocolate', 'Dark chocolate', '1 square (10 g)', 55, 0.8, 4.5, 4, 1, ['dairy'], { cat: 'pantry', tags: ['sweet'] }),
  F('indian-sweet', 'Indian sweet (mysore pak / barfi)', '1 piece (40 g)', 200, 2, 21, 12, 0.7, ['dairy'], { cat: 'meal', tags: ['sweet'], cuisine: 'indian' }),

  // Omnivore / pescatarian options (so the framework works for everyone)
  F('chicken-breast', 'Chicken breast, cooked', '4 oz (113 g)', 185, 35, 0, 4, 0, ['meat'], { cat: 'meat' }),
  F('turkey-ground', 'Ground turkey 93%, cooked', '4 oz', 200, 25, 0, 11, 0, ['meat'], { cat: 'meat' }),
  F('salmon', 'Salmon, cooked', '4 oz', 235, 25, 0, 14, 0, ['fish'], { cat: 'meat' }),
  F('tuna-can', 'Tuna, canned in water', '1 can (113 g drained)', 120, 26, 0, 1, 0, ['fish'], { cat: 'pantry' }),
  F('shrimp', 'Shrimp, cooked', '4 oz', 112, 27, 0, 0.3, 0, ['shellfish'], { cat: 'meat' }),
  F('lean-beef', 'Lean beef 93%, cooked', '4 oz', 200, 28, 0, 9, 0, ['meat'], { cat: 'meat' }),
  // Everyday staples across cuisines (USDA FoodData Central / typical labels)
  F('potato', 'Potato, baked with skin', '1 medium (173 g)', 161, 4.3, 37, 0.2, 3.8, [], { cat: 'produce' }),
  F('sweet-potato', 'Sweet potato, baked', '1 medium (114 g)', 103, 2.3, 24, 0.2, 3.8, [], { cat: 'produce' }),
  F('pasta-ww', 'Whole-wheat pasta, dry', '2 oz (56 g)', 180, 8, 39, 1.5, 6, ['gluten'], { cat: 'pantry' }),
  F('marinara', 'Marinara sauce', '½ cup (125 g)', 70, 2, 10, 2.5, 2, [], { cat: 'pantry' }),
  F('corn-tortilla', 'Corn tortillas', '2 tortillas (52 g)', 110, 3, 23, 1.4, 3, [], { cat: 'bakery' }),
  F('salsa', 'Salsa', '¼ cup (65 g)', 20, 1, 4, 0, 1, [], { cat: 'pantry' }),
];

export const FOOD_BY_ID = Object.fromEntries(FOODS.map((f) => [f.id, f]));

// Diet patterns: which "contains" flags each pattern excludes.
export const DIET_PATTERNS = {
  omnivore: { label: 'Omnivore', excludes: [] },
  pescatarian: { label: 'Pescatarian (fish, no meat)', excludes: ['meat'] },
  'lacto-ovo': { label: 'Vegetarian with eggs & dairy', excludes: ['meat', 'fish', 'shellfish'] },
  lacto: { label: 'Vegetarian, dairy but no eggs', excludes: ['meat', 'fish', 'shellfish', 'egg'] },
  ovo: { label: 'Vegetarian, eggs but no dairy', excludes: ['meat', 'fish', 'shellfish', 'dairy'] },
  vegan: { label: 'Vegan', excludes: ['meat', 'fish', 'shellfish', 'dairy', 'egg'] },
};

export function foodAllowed(food, diet) {
  if (!diet) return true;
  const ex = new Set([...(DIET_PATTERNS[diet.pattern]?.excludes || []), ...(diet.allergies || [])]);
  if (diet.noAlcohol) ex.add('alcohol');
  return !(food.contains || []).some((c) => ex.has(c));
}
