// Matching what someone typed ("2 rotis, dal and a cup of curd") to foods in their library, with no
// AI and no network. A part is a confident match only when every word that matters in it is found
// in one food's name (or an alias), and most of that food's name is in what they typed: so "black
// coffee" never becomes black beans and "paneer tikka wrap from the cafe" isn't logged as paneer.
// With an AI key, a meal whose parts all match confidently is logged without a model call; the
// rest goes to the AI. Without a key, weaker (partial) matches are offered for review too.

// Words that don't change which food it is: amounts, containers, sizes, filler.
const STOP = new Set(['a', 'an', 'the', 'of', 'some', 'my', 'from', 'at', 'in', 'on', 'for', 'to', 'just', 'about', 'around', 'ish', 'x', 'little', 'bit',
  'cup', 'cups', 'bowl', 'bowls', 'piece', 'pieces', 'pc', 'pcs', 'serving', 'servings', 'scoop', 'scoops', 'slice', 'slices', 'plate', 'plates', 'glass', 'glasses', 'katori', 'katoris', 'mug', 'mugs', 'portion',
  'small', 'medium', 'large', 'big', 'fresh', 'plain', 'homemade', 'home', 'made', 'regular', 'usual', 'handful', 'handfuls', 'g', 'gram', 'grams', 'ml', 'oz', 'tbsp', 'tsp', 'teaspoon', 'tablespoon']);
const SAME = { yoghurt: 'yogurt', yoghurts: 'yogurt', chapatti: 'chapati', phulka: 'roti', curds: 'curd', garbanzo: 'chickpea', kidney: 'rajma' };

export const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function singular(w) {
  if (w.length <= 3) return w;
  if (/ies$/.test(w)) return `${w.slice(0, -3)}y`;
  if (/(oes|ches|shes|xes)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/(ss|us)$/.test(w)) return w.slice(0, -1);
  return w;
}
export const tokens = (s) => norm(s).split(' ').filter((t) => t && !STOP.has(t) && !/^\d+(\.\d+)?$/.test(t)).map((t) => singular(SAME[t] || t));
const same = (a, b) => a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a)));

// Food names read "Head noun, qualifiers" or "A / B (description)": each alternative is a way to
// say the food, and the last word before a comma is what it is ("Toor dal, cooked" is a dal).
// q = share of the typed words found in that name; noun = its head noun was typed; t = share of the
// head that was typed (the more specific match wins: "moong dal" → Moong dal, not Toor dal).
const alts = (f) => [...String(f.name).replace(/[()]/g, '/').split('/'), ...(f.aliases || [])].map((x) => x.trim()).filter(Boolean);
export function coverage(query, food) {
  const Q = tokens(query);
  let best = { q: 0, t: 0, noun: false };
  if (!Q.length) return best;
  for (const text of alts(food)) {
    const F = tokens(text), H = tokens(text.split(',')[0].split(/\bwith\b/)[0]);
    if (!F.length || !H.length) continue;
    const q = Q.filter((x) => F.some((y) => same(x, y))).length / Q.length;
    const noun = Q.some((x) => same(x, H.at(-1)));
    const t = H.filter((y) => Q.some((x) => same(x, y))).length / H.length;
    if (q * 2 + (noun ? 1 : 0) + t * 0.5 > best.q * 2 + (best.noun ? 1 : 0) + best.t * 0.5) best = { q, t, noun };
  }
  return best;
}

const WORDNUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, half: 0.5, couple: 2, few: 3 };
const QTY_RE = /^(\d+(?:\.\d+)?|\d+\/\d+|½|¼|a|an|one|two|three|four|five|six|half|couple(?: of)?|few)\s*(?:x\s*)?(?:(?:cups?|bowls?|pieces?|pcs|servings?|scoops?|slices?|plates?|glass(?:es)?|katoris?|mugs?)\s+)?(?:of\s+)?(.+)$/i;
// "2 rotis, dal and a cup of curd" → [{ qty: 2, name: 'rotis' }, { qty: 1, name: 'dal' }, { qty: 1, name: 'curd' }]
// side: it came after "with" ("coffee with milk"), where an amount-less part is usually a splash or
// a topping rather than a full serving.
export function splitMeal(text) {
  return String(text).split(/(,|;|\n|\+|\band\b|\bwith\b|&)/i).reduce((out, x, i, all) => {
    if (i % 2) return out;
    const part = x.trim();
    if (!part) return out;
    const side = /^with$/i.test((all[i - 1] || '').trim());
    const m = part.match(QTY_RE);
    if (!m) return [...out, { part, qty: 1, name: part, side, counted: false }];
    const q = m[1].toLowerCase().replace(' of', '');
    const qty = q.includes('/') ? Number(q.split('/')[0]) / Number(q.split('/')[1]) : q === '½' ? 0.5 : q === '¼' ? 0.25 : WORDNUM[q] ?? Number(q);
    return [...out, { part, qty: qty > 0 ? qty : 1, name: m[2], side, counted: true }];
  }, []);
}

// foods: the library list. excluded(food): true for foods their diet or allergies rule out.
// bonus(food): a small nudge for their own, recent and in-the-kitchen foods (breaks ties).
// Returns { items: [{ food, qty, part, confidence }], unmatched: [part], confident } where
// confident = every part matched confidently (safe to log without asking the AI).
export function matchMeal(text, foods, { excluded = () => false, bonus = () => 0, partial = false } = {}) {
  const items = [], unmatched = [];
  let confident = true;
  for (const { part, qty, name, side, counted } of splitMeal(text)) {
    if (!tokens(name).length) { if (tokens(part).length) unmatched.push(part); continue; }
    let best = null;
    for (const f of foods) {
      if (excluded(f)) continue;
      const c = coverage(name, f);
      if (!c.q) continue;
      const score = c.q * 2 + (c.noun ? 1 : 0) + c.t * 0.5 + bonus(f);
      if (!best || score > best.score) best = { f, c, score };
    }
    const sure = best && best.c.q === 1 && best.c.noun && !(side && !counted);
    const close = best && best.c.q >= 0.5 && (best.c.noun || best.c.t >= 0.5);
    if (sure) items.push({ food: best.f, qty, part, confidence: best.f.personal ? 'high' : 'medium' });
    else {
      confident = false;
      if (partial && close) items.push({ food: best.f, qty, part, confidence: 'low' });
      else unmatched.push(part);
    }
  }
  return { items, unmatched, confident: confident && items.length > 0 };
}
