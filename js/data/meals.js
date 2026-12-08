// Meal templates built from the food library. The meal planner picks among the ones that fit the
// user's diet pattern, allergies and cuisines, then scales portions toward daily targets.
// items: [foodId, servings]. prep: minutes. slots: where the meal can go.

const M = (id, title, slots, items, extra = {}) => ({ id, title, slots, items, prep: 10, cuisine: 'any', ...extra });

export const MEALS = [
  // Breakfasts
  M('b-greek-bowl', 'Greek yogurt bowl: berries, oats, chia', ['breakfast', 'snack'], [['greek-yogurt-nf', 1.5], ['berries-frozen', 1], ['oats', 0.5], ['chia', 0.5]], { prep: 3 }),
  M('b-egg-white-dosa', 'Egg-white dosas + Greek yogurt with podi', ['breakfast'], [['egg-white-dosa', 2], ['greek-yogurt-nf', 1], ['spinach', 0.5]], { cuisine: 'indian', prep: 15 }),
  M('b-protein-cereal', 'Protein cereal + milk + banana', ['breakfast'], [['protein-cereal', 1.5], ['milk-lowfat', 1], ['banana', 0.5]], { prep: 2 }),
  M('b-tofu-scramble', 'Tofu scramble, roti, veggies', ['breakfast', 'lunch'], [['tofu-firm', 1.5], ['chapati', 1], ['mixed-veg', 1], ['hummus', 1]], { cuisine: 'indian', prep: 12 }),
  M('b-besan-chilla', 'Besan chilla with paneer + curd', ['breakfast', 'dinner'], [['besan', 1.5], ['paneer-lowfat', 1], ['curd', 0.5], ['spinach', 0.5]], { cuisine: 'indian', prep: 15 }),
  M('b-overnight-oats', 'Overnight oats with protein powder & flax', ['breakfast'], [['oats', 1], ['plant-protein-30', 1], ['milk-lowfat', 1], ['flax', 1], ['banana', 0.5]], { prep: 5 }),
  M('b-egg-toast', 'Eggs + egg whites on whole-grain toast', ['breakfast'], [['egg', 2], ['egg-whites', 1], ['whole-grain-bread', 2], ['spinach', 0.5]], { prep: 10 }),
  M('b-idli-sambar', 'Idli + sambar-style dal + curd', ['breakfast'], [['idli', 4], ['dal-toor', 0.75], ['curd', 0.5]], { cuisine: 'indian', prep: 10 }),
  M('b-poha-yogurt', 'Poha with peanuts + Greek yogurt', ['breakfast'], [['poha', 1], ['greek-yogurt-nf', 1], ['pb-powder', 0.5]], { cuisine: 'indian', prep: 15 }),
  M('b-vegan-smoothie', 'Soy-milk smoothie: plant protein, berries, flax', ['breakfast', 'snack'], [['soy-milk', 1.5], ['plant-protein-30', 1], ['berries-frozen', 1], ['flax', 1]], { prep: 3 }),

  // Lunches
  M('l-plant-burger-roti', 'Plant burger in roti with hummus & veggies', ['lunch', 'dinner'], [['plant-burger', 1], ['chapati', 2], ['hummus', 1], ['salad-veg', 1], ['spinach', 0.5]], { prep: 12 }),
  M('l-chole-rice', 'Chole + brown rice + raita', ['lunch', 'dinner'], [['chole', 1], ['brown-rice', 0.75], ['curd', 0.5], ['salad-veg', 1]], { cuisine: 'indian', prep: 10 }),
  M('l-rajma-rice', 'Rajma + rice + curd', ['lunch', 'dinner'], [['rajma', 1], ['basmati-rice', 0.75], ['curd', 0.5]], { cuisine: 'indian', prep: 10 }),
  M('l-tofu-quinoa', 'Tofu & edamame quinoa bowl', ['lunch', 'dinner'], [['tofu-firm', 1.5], ['edamame', 1], ['quinoa', 1], ['mixed-veg', 1]], { cuisine: 'asian', prep: 15 }),
  M('l-chickpea-salad', 'Chickpea salad with paneer & avocado', ['lunch'], [['chickpeas', 1], ['paneer-lowfat', 1], ['salad-veg', 1.5], ['avocado', 0.5]], { cuisine: 'mediterranean', prep: 8 }),
  M('l-lentil-pasta', 'Lentil pasta with veggies & cheese', ['lunch', 'dinner'], [['pasta-lentil', 1.5], ['mixed-veg', 1], ['quesadilla-cheese', 0.5], ['spinach', 0.5]], { cuisine: 'mediterranean', prep: 15 }),
  M('l-bean-burrito', 'High-fiber burrito: black beans, egg whites, cheese', ['lunch', 'dinner'], [['high-fiber-tortilla', 2], ['black-beans', 1], ['egg-whites', 1], ['quesadilla-cheese', 0.5], ['guacamole-cup', 1]], { cuisine: 'mexican', prep: 10 }),
  M('l-tempeh-bowl', 'Tempeh rice bowl with kimchi', ['lunch', 'dinner'], [['tempeh', 1], ['brown-rice', 1], ['broccoli', 1], ['kimchi', 1]], { cuisine: 'asian', prep: 15 }),
  M('l-chicken-bowl', 'Chicken rice bowl with veggies', ['lunch', 'dinner'], [['chicken-breast', 1.25], ['brown-rice', 1], ['broccoli', 1], ['avocado', 0.5]], { prep: 15 }),
  M('l-tuna-salad', 'Tuna & bean salad with toast', ['lunch'], [['tuna-can', 1], ['chickpeas', 1], ['salad-veg', 1.5], ['whole-grain-bread', 1]], { cuisine: 'mediterranean', prep: 8 }),

  // Dinners
  M('d-dal-roti-paneer', 'Dal + roti + paneer sabzi', ['dinner', 'lunch'], [['dal-moong', 1], ['chapati', 2], ['paneer', 1], ['sabzi', 0.75]], { cuisine: 'indian', prep: 25 }),
  M('d-palak-tofu', 'Palak tofu/paneer + roti + curd', ['dinner'], [['palak', 1], ['tofu-firm', 1.5], ['chapati', 2], ['curd', 0.5]], { cuisine: 'indian', prep: 25 }),
  M('d-egg-bhurji', 'Egg bhurji + roti + salad', ['dinner', 'breakfast'], [['egg', 2], ['egg-whites', 1], ['chapati', 2], ['salad-veg', 1], ['mixed-veg', 0.5]], { cuisine: 'indian', prep: 15 }),
  M('d-lentil-soup', 'Lentil soup, spinach, cottage cheese toast', ['dinner'], [['lentils', 2], ['spinach', 1], ['whole-grain-bread', 1], ['cottage-cheese', 1]], { prep: 25 }),
  M('d-tofu-stirfry', 'Tofu & veg stir-fry with rice', ['dinner'], [['tofu-firm', 2], ['mixed-veg', 1.5], ['basmati-rice', 0.75], ['edamame', 0.5]], { cuisine: 'asian', prep: 20 }),
  M('d-salmon-quinoa', 'Salmon, quinoa, broccoli', ['dinner'], [['salmon', 1], ['quinoa', 1], ['broccoli', 1]], { prep: 20 }),

  // More cuisines and diets, so no one eating pattern is the default.
  M('b-veggie-omelette', 'Veggie omelette + whole-grain toast', ['breakfast'], [['egg', 3], ['spinach', 0.5], ['mixed-veg', 0.5], ['whole-grain-bread', 2]], { prep: 10 }),
  M('b-breakfast-tacos', 'Breakfast tacos: eggs, black beans, salsa', ['breakfast'], [['egg', 2], ['egg-whites', 0.5], ['corn-tortilla', 1], ['black-beans', 1], ['salsa', 1]], { cuisine: 'mexican', prep: 10 }),
  M('b-tofu-toast', 'Tofu scramble on toast with avocado', ['breakfast'], [['tofu-firm', 1.5], ['spinach', 1], ['whole-grain-bread', 2], ['avocado', 0.5]], { prep: 12 }),
  M('b-soy-oats', 'Overnight oats with soy milk, berries & chia', ['breakfast'], [['oats', 1], ['soy-milk', 1], ['berries-frozen', 1], ['chia', 0.5], ['plant-protein-30', 0.5]], { prep: 3 }),
  M('l-chicken-wrap', 'Chicken & hummus wrap with salad', ['lunch'], [['chicken-breast', 1], ['high-fiber-tortilla', 2], ['hummus', 1], ['salad-veg', 1.5]], { cuisine: 'mediterranean', prep: 8 }),
  M('l-burrito-bowl', 'Black bean burrito bowl', ['lunch', 'dinner'], [['black-beans', 2], ['brown-rice', 0.75], ['salsa', 1], ['guacamole-cup', 1], ['mixed-veg', 0.5], ['tempeh', 0.5]], { cuisine: 'mexican', prep: 15 }),
  M('l-shrimp-tacos', 'Shrimp tacos with slaw', ['lunch', 'dinner'], [['shrimp', 1], ['corn-tortilla', 1.5], ['salad-veg', 1], ['guacamole-cup', 0.5], ['salsa', 1]], { cuisine: 'mexican', prep: 15 }),
  M('l-tempeh-quinoa', 'Tempeh & chickpea quinoa salad', ['lunch'], [['tempeh', 1], ['quinoa', 0.75], ['salad-veg', 1.5], ['chickpeas', 0.5], ['olive-oil', 0.5]], { cuisine: 'mediterranean', prep: 15 }),
  M('d-chicken-sweet-potato', 'Chicken, sweet potato, broccoli', ['dinner'], [['chicken-breast', 1.25], ['sweet-potato', 1.5], ['broccoli', 1], ['olive-oil', 0.5]], { prep: 30 }),
  M('d-beef-chili', 'Lean beef & bean chili', ['dinner', 'lunch'], [['lean-beef', 1], ['black-beans', 1], ['marinara', 1], ['mixed-veg', 1], ['cheddar', 0.5]], { cuisine: 'mexican', prep: 30 }),
  M('d-lentil-pasta', 'Lentil pasta with marinara & veg', ['dinner', 'lunch'], [['pasta-lentil', 1.5], ['marinara', 1], ['mixed-veg', 1], ['spinach', 0.5]], { cuisine: 'mediterranean', prep: 15 }),
  M('d-salmon-potato', 'Salmon, baked potato, green salad', ['dinner'], [['salmon', 1], ['potato', 1], ['salad-veg', 1.5], ['olive-oil', 0.5]], { prep: 25 }),
  M('d-turkey-bolognese', 'Turkey bolognese with whole-wheat pasta', ['dinner'], [['turkey-ground', 1], ['pasta-ww', 1.25], ['marinara', 1], ['spinach', 0.5]], { cuisine: 'mediterranean', prep: 25 }),
  M('d-tofu-traybake', 'Tofu, sweet potato & broccoli tray bake', ['dinner'], [['tofu-firm', 2], ['sweet-potato', 1.5], ['broccoli', 1], ['olive-oil', 0.5]], { prep: 35 }),

  // Snacks
  M('s-shake', 'Protein shake with milk (60–90 min from meals)', ['snack'], [['plant-protein-30', 1], ['milk-lowfat', 1]], { prep: 2 }),
  M('s-cottage-fruit', 'Cottage cheese + fruit', ['snack'], [['cottage-cheese', 1], ['blueberries', 0.75]], { prep: 2 }),
  M('s-yogurt-berries', 'Greek yogurt + berries', ['snack'], [['greek-yogurt-nf', 1], ['blueberries', 0.75]], { prep: 2 }),
  M('s-chana-fruit', 'Roasted chana + apple', ['snack'], [['roasted-chana', 1], ['apple', 1]], { prep: 1 }),
  M('s-cheese-nuts', 'Mozzarella stick + almonds', ['snack'], [['mozzarella-stick', 1], ['almonds', 0.5]], { prep: 1 }),
  M('s-edamame', 'Edamame with chili salt', ['snack'], [['edamame', 1.5]], { cuisine: 'asian', prep: 5 }),
  M('s-kefir', 'Kefir + banana', ['snack'], [['kefir', 1], ['banana', 1]], { prep: 1 }),
  M('s-fiber-soda', 'Prebiotic soda + chana', ['snack'], [['prebiotic-soda', 1], ['roasted-chana', 0.5]], { prep: 1 }),
  M('s-rtd-shake', 'Ready-to-drink protein shake', ['snack'], [['protein-shake-rtd', 1]], { prep: 0 }),
  M('s-chaas', 'Masala chaas (buttermilk)', ['snack'], [['buttermilk', 1]], { cuisine: 'indian', prep: 2 }),
  M('s-hummus-veg', 'Hummus with veggies + roasted chickpeas', ['snack'], [['hummus', 2], ['salad-veg', 1], ['roasted-chana', 0.5]], { prep: 3 }),
  M('s-soy-banana', 'Soy milk + banana', ['snack'], [['soy-milk', 1], ['banana', 1]], { prep: 1 }),
  M('s-kimchi-edamame', 'Edamame + kimchi', ['snack'], [['edamame', 1], ['kimchi', 1]], { cuisine: 'asian', prep: 3 }),
];

export const MEAL_BY_ID = Object.fromEntries(MEALS.map((m) => [m.id, m]));
