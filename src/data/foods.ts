// Built-in reference foods for instant offline estimates.
// Values per 100 g (or 100 ml) are typical figures from public composition
// tables (UK CoFID / USDA FoodData Central, which is public domain), rounded.
// They're estimates — label values entered by the user always take priority.

export interface RefFood {
  name: string;
  aliases: string[];
  kcal: number;
  p: number;
  c: number;
  f: number;
  fib: number;
  /** Typical single serving in grams. */
  serving: number;
  /** Optional countable unit, e.g. one egg = 50 g. */
  unit?: [string, number];
}

const F = (name: string, aliases: string[], kcal: number, p: number, c: number, f: number, fib: number, serving: number, unit?: [string, number]): RefFood => ({
  name, aliases, kcal, p, c, f, fib, serving, unit,
});

export const FOODS: RefFood[] = [
  // Protein
  F('Chicken breast (cooked)', ['chicken breast', 'chicken', 'grilled chicken', 'roast chicken'], 165, 31, 0, 3.6, 0, 150),
  F('Chicken thigh (cooked)', ['chicken thigh', 'chicken thighs'], 210, 26, 0, 11, 0, 150),
  F('Turkey mince (cooked)', ['turkey mince', 'turkey'], 190, 27, 0, 9, 0, 150),
  F('Beef mince 5% (cooked)', ['lean mince', 'beef mince', 'mince', 'bolognese'], 175, 26, 0, 7.5, 0, 150),
  F('Steak (cooked)', ['steak', 'sirloin', 'rump steak', 'fillet steak'], 220, 29, 0, 11, 0, 200),
  F('Burger patty (beef)', ['burger', 'beef burger', 'hamburger'], 250, 20, 1, 18, 0, 115, ['burger', 115]),
  F('Pork loin (cooked)', ['pork', 'pork chop', 'pork loin'], 210, 29, 0, 10, 0, 150),
  F('Bacon (grilled)', ['bacon', 'rashers', 'rasher'], 290, 25, 0, 21, 0, 50, ['rasher', 25]),
  F('Ham', ['ham', 'sliced ham'], 110, 18, 1.5, 3.5, 0, 50, ['slice', 15]),
  F('Sausage (pork)', ['sausage', 'sausages', 'banger'], 290, 14, 9, 22, 0.8, 110, ['sausage', 55]),
  F('Salmon (cooked)', ['salmon', 'salmon fillet'], 210, 23, 0, 13, 0, 130, ['fillet', 130]),
  F('Tuna (tinned in water)', ['tuna', 'tin of tuna', 'tinned tuna'], 110, 25, 0, 1, 0, 112, ['tin', 112]),
  F('White fish (cod, cooked)', ['cod', 'white fish', 'haddock', 'fish'], 100, 22, 0, 1, 0, 150),
  F('Prawns (cooked)', ['prawns', 'shrimp'], 90, 20, 0, 1, 0, 100),
  F('Egg', ['eggs', 'egg', 'boiled egg', 'fried egg', 'scrambled eggs', 'poached egg', 'omelette'], 145, 12.5, 0.7, 10, 0, 50, ['egg', 50]),
  F('Egg whites', ['egg whites', 'egg white'], 52, 11, 0.7, 0.2, 0, 100),
  F('Tofu (firm)', ['tofu'], 145, 16, 2, 8.5, 1, 150),
  F('Lentils (cooked)', ['lentils', 'dal', 'dhal'], 115, 9, 20, 0.4, 8, 150),
  F('Chickpeas (cooked)', ['chickpeas'], 165, 9, 27, 2.6, 7.6, 120),
  F('Baked beans', ['baked beans', 'beans'], 80, 4.8, 13, 0.5, 3.8, 200, ['tin', 415]),
  F('Black beans (cooked)', ['black beans', 'kidney beans'], 130, 8.7, 23, 0.5, 7, 120),
  F('Whey protein', ['protein shake', 'whey', 'protein powder', 'shake'], 390, 78, 7, 6, 0, 30, ['scoop', 30]),

  // Dairy
  F('Greek yoghurt (0%)', ['greek yoghurt', 'greek yogurt', 'fat free yoghurt', 'skyr', 'yoghurt', 'yogurt'], 57, 10, 4, 0.2, 0, 170, ['pot', 170]),
  F('Greek yoghurt (full fat)', ['full fat greek yoghurt', 'full fat yoghurt'], 130, 6, 4, 10, 0, 150),
  F('Cottage cheese', ['cottage cheese'], 98, 11, 3.4, 4.3, 0, 150),
  F('Milk (semi-skimmed)', ['milk', 'semi skimmed milk', 'semi-skimmed milk'], 47, 3.5, 4.8, 1.7, 0, 250, ['glass', 250]),
  F('Milk (skimmed)', ['skimmed milk', 'skim milk'], 35, 3.5, 5, 0.1, 0, 250, ['glass', 250]),
  F('Milk (whole)', ['whole milk'], 64, 3.3, 4.7, 3.6, 0, 250, ['glass', 250]),
  F('Oat milk', ['oat milk'], 45, 0.5, 6.5, 1.5, 0.8, 250),
  F('Cheddar cheese', ['cheddar', 'cheese', 'grated cheese'], 415, 25, 0.1, 34, 0, 30, ['slice', 20]),
  F('Mozzarella', ['mozzarella'], 250, 18, 2, 19, 0, 60),
  F('Feta', ['feta'], 265, 14, 4, 21, 0, 30),
  F('Butter', ['butter'], 740, 0.6, 0.6, 82, 0, 10, ['knob', 10]),

  // Carbs
  F('White rice (cooked)', ['rice', 'white rice', 'basmati', 'basmati rice', 'jasmine rice'], 130, 2.7, 28, 0.3, 0.4, 180),
  F('Brown rice (cooked)', ['brown rice'], 123, 2.7, 26, 1, 1.6, 180),
  F('Pasta (cooked)', ['pasta', 'spaghetti', 'penne', 'fusilli', 'noodles'], 158, 5.8, 31, 0.9, 1.8, 220),
  F('Potatoes (boiled)', ['potato', 'potatoes', 'new potatoes', 'boiled potatoes', 'mash', 'mashed potato'], 85, 1.9, 19, 0.1, 1.8, 200),
  F('Sweet potato (baked)', ['sweet potato', 'sweet potatoes'], 90, 2, 21, 0.2, 3.3, 200),
  F('Chips / fries', ['chips', 'fries', 'french fries', 'wedges'], 280, 3.4, 37, 13, 3.5, 150),
  F('Oats (dry)', ['oats', 'porridge oats', 'rolled oats'], 375, 13, 60, 7.5, 10, 50),
  F('Porridge (made with milk)', ['porridge', 'oatmeal'], 110, 5, 15, 3, 1.5, 250, ['bowl', 250]),
  F('Granola', ['granola', 'muesli'], 450, 9, 62, 17, 6, 50, ['bowl', 50]),
  F('Weetabix', ['weetabix', 'wheat biscuits'], 360, 12, 69, 2, 10, 38, ['biscuit', 19]),
  F('Cornflakes / cereal', ['cereal', 'cornflakes', 'bran flakes'], 375, 7, 84, 1, 3, 40, ['bowl', 40]),
  F('Bread (wholemeal)', ['wholemeal bread', 'brown bread', 'toast', 'bread', 'slice of toast'], 240, 10, 41, 2.6, 7, 80, ['slice', 40]),
  F('Bread (white)', ['white bread'], 250, 8.5, 48, 2, 2.5, 80, ['slice', 40]),
  F('Sourdough', ['sourdough'], 260, 9, 50, 1.5, 2.5, 100, ['slice', 50]),
  F('Bagel', ['bagel'], 260, 10, 50, 1.5, 2.5, 85, ['bagel', 85]),
  F('Wrap / tortilla', ['wrap', 'tortilla', 'wraps'], 300, 8.5, 50, 7, 3, 62, ['wrap', 62]),
  F('Crumpet', ['crumpet', 'crumpets'], 190, 6, 38, 1, 2, 55, ['crumpet', 55]),
  F('Couscous (cooked)', ['couscous'], 112, 3.8, 23, 0.2, 1.4, 180),
  F('Quinoa (cooked)', ['quinoa'], 120, 4.4, 21, 1.9, 2.8, 180),
  F('Rice cakes', ['rice cake', 'rice cakes'], 385, 8, 80, 3, 3, 9, ['cake', 9]),
  F('Pizza', ['pizza'], 265, 11, 33, 10, 2.3, 300, ['slice', 100]),

  // Fruit & veg
  F('Banana', ['banana', 'bananas'], 89, 1.1, 23, 0.3, 2.6, 120, ['banana', 120]),
  F('Apple', ['apple', 'apples'], 52, 0.3, 14, 0.2, 2.4, 180, ['apple', 180]),
  F('Orange', ['orange', 'satsuma', 'clementine'], 47, 0.9, 12, 0.1, 2.4, 130, ['orange', 130]),
  F('Berries', ['berries', 'blueberries', 'strawberries', 'raspberries'], 50, 0.8, 11, 0.4, 3, 100),
  F('Grapes', ['grapes'], 69, 0.7, 18, 0.2, 0.9, 100),
  F('Dried fruit', ['raisins', 'dates', 'dried fruit'], 300, 2.5, 75, 0.5, 6, 30),
  F('Avocado', ['avocado'], 160, 2, 8.5, 15, 6.7, 80, ['avocado', 150]),
  F('Mixed vegetables', ['vegetables', 'veg', 'veggies', 'mixed veg', 'stir fry veg'], 40, 2, 7, 0.3, 3, 150),
  F('Broccoli', ['broccoli', 'tenderstem'], 35, 2.8, 7, 0.4, 2.6, 100),
  F('Salad leaves', ['salad', 'lettuce', 'spinach', 'rocket', 'leaves'], 20, 1.5, 3, 0.3, 1.5, 60),
  F('Tomatoes', ['tomato', 'tomatoes', 'cherry tomatoes'], 18, 0.9, 3.9, 0.2, 1.2, 80),
  F('Peppers', ['pepper', 'peppers'], 30, 1, 6, 0.3, 2, 80),
  F('Carrots', ['carrot', 'carrots'], 41, 0.9, 10, 0.2, 2.8, 80),
  F('Peas', ['peas'], 80, 5.4, 14, 0.4, 5, 80),
  F('Sweetcorn', ['sweetcorn', 'corn'], 86, 3.3, 19, 1.4, 2, 80),
  F('Mushrooms', ['mushrooms', 'mushroom'], 22, 3, 3, 0.3, 1, 80),
  F('Onion', ['onion', 'onions'], 40, 1.1, 9, 0.1, 1.7, 60),
  F('Hummus', ['hummus', 'houmous'], 300, 7, 10, 25, 5, 50),

  // Fats, nuts, extras
  F('Peanut butter', ['peanut butter', 'pb', 'almond butter', 'nut butter'], 600, 25, 15, 50, 6, 20, ['tbsp', 16]),
  F('Nuts (mixed)', ['nuts', 'almonds', 'cashews', 'peanuts', 'walnuts'], 600, 20, 15, 52, 7, 30, ['handful', 30]),
  F('Olive oil', ['olive oil', 'oil'], 884, 0, 0, 100, 0, 10, ['tbsp', 14]),
  F('Honey / jam', ['honey', 'jam', 'maple syrup'], 300, 0.3, 80, 0, 0.5, 15, ['tsp', 7]),
  F('Mayonnaise', ['mayo', 'mayonnaise'], 680, 1, 1, 75, 0, 15, ['tbsp', 15]),
  F('Ketchup / sauce', ['ketchup', 'sauce', 'bbq sauce'], 110, 1.2, 25, 0.2, 0.5, 15, ['tbsp', 15]),
  F('Pesto', ['pesto'], 450, 5, 5, 45, 2, 30),
  F('Dark chocolate', ['dark chocolate'], 550, 7, 46, 36, 10, 25, ['square', 10]),
  F('Chocolate (milk)', ['chocolate', 'chocolate bar', 'milk chocolate'], 535, 7.5, 58, 30, 2, 45, ['bar', 45]),
  F('Crisps', ['crisps', 'chips packet'], 530, 6, 52, 33, 4, 30, ['bag', 30]),
  F('Biscuit', ['biscuit', 'biscuits', 'cookie', 'cookies'], 480, 6, 66, 21, 2, 30, ['biscuit', 15]),
  F('Cake / pastry', ['cake', 'croissant', 'muffin', 'pastry', 'brownie'], 410, 6, 48, 21, 1.5, 70, ['piece', 70]),
  F('Protein bar', ['protein bar'], 360, 33, 38, 12, 6, 60, ['bar', 60]),
  F('Cereal bar', ['cereal bar', 'flapjack', 'granola bar'], 430, 6, 62, 17, 4, 40, ['bar', 40]),

  // Drinks
  F('Coffee with milk', ['latte', 'flat white', 'cappuccino', 'coffee'], 50, 3.2, 4.7, 2, 0, 250, ['cup', 250]),
  F('Orange juice', ['orange juice', 'juice', 'oj'], 45, 0.7, 10, 0.2, 0.2, 250, ['glass', 250]),
  F('Beer', ['beer', 'lager', 'pint'], 43, 0.5, 3.6, 0, 0, 568, ['pint', 568]),
  F('Wine', ['wine', 'red wine', 'white wine', 'glass of wine'], 83, 0.1, 2.6, 0, 0, 175, ['glass', 175]),
  F('Soft drink', ['coke', 'cola', 'lemonade', 'fizzy drink', 'soft drink'], 42, 0, 10.6, 0, 0, 330, ['can', 330]),
  F('Smoothie', ['smoothie'], 60, 1, 13, 0.3, 1.5, 250, ['bottle', 250]),

  // Composite meals (typical portions)
  F('Sandwich', ['sandwich', 'sarnie', 'baguette'], 230, 11, 28, 8, 2.5, 200, ['sandwich', 200]),
  F('Burrito', ['burrito'], 190, 9, 23, 7, 3, 400, ['burrito', 400]),
  F('Curry with rice', ['curry', 'chicken curry', 'tikka masala'], 150, 8, 15, 6, 1.5, 450, ['plate', 450]),
  F('Stir fry', ['stir fry', 'stir-fry'], 120, 9, 12, 4, 2, 400, ['plate', 400]),
  F('Sushi', ['sushi', 'maki', 'nigiri'], 150, 6, 27, 2, 1, 250, ['pack', 250]),
  F('Soup', ['soup'], 50, 2.5, 7, 1.5, 1.5, 400, ['bowl', 400]),
  F('Fish and chips', ['fish and chips', 'fish & chips'], 220, 9, 21, 11, 1.5, 500, ['portion', 500]),
  F('Poke / grain bowl', ['poke', 'poke bowl', 'grain bowl', 'buddha bowl'], 140, 8, 16, 5, 2, 450, ['bowl', 450]),
];
