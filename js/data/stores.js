// Store packs: what a store usually carries, mapped to food-library ids and pack sizes, so the
// shopping list can turn "servings needed this week" into "packs to buy".
// No store publishes live per-warehouse stock, so availability is crowd-of-one: mark items you
// couldn't find and the planner will route around them. servings = food servings per pack.

const I = (id, name, foodId, servings, section, extra = {}) => ({ id, name, foodId, servings, section, ...extra });

export const STORES = {
  costco: {
    label: 'Costco (US)',
    note: 'Costco carries different items in each warehouse and rotates them. Mark anything you can’t find; check same-day delivery in the Costco app for live stock.',
    sections: ['Produce', 'Refrigerated', 'Dairy & eggs', 'Frozen', 'Bakery', 'Pantry', 'Drinks', 'Supplements', 'Meat & fish'],
    items: [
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
    ],
  },
  supermarket: {
    label: 'Any supermarket',
    note: 'Generic pack sizes. Edit items to match your store.',
    sections: ['Produce', 'Dairy & eggs', 'Refrigerated', 'Frozen', 'Bakery', 'Pantry', 'Drinks', 'Meat & fish'],
    items: [], // built on the fly from food ids with 1 serving = 1 unit
  },
};

export function storeItemsFor(storeId) {
  const s = STORES[storeId] || STORES.supermarket;
  return s.items;
}
