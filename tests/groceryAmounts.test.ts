import { describe, expect, it } from 'vitest'
import { formatGroceryAmount } from '@/lib/groceryAmounts'
import { prepareRecipeGroceryItems } from '@/lib/groceryItemPreparation'
import { mergeQuantities, parseIngredient, parseQuantityNumber, stepGroceryQuantity } from '@/lib/ingredientParser'

describe('display-only grocery unit agreement', () => {
  it.each([
    ['2', 'cup', '2 cups'], ['1', 'cups', '1 cup'], ['1/2', 'cup', '1/2 cup'],
    ['1 1/2', 'cup', '1 1/2 cups'], ['2', 'bunch', '2 bunches'], ['2', 'leaf', '2 leaves'],
    ['1', 'sprigs', '1 sprig'], ['2', 'stem', '2 stems'], ['2', 'piece', '2 pieces'],
    ['2', 'handful', '2 handfuls'], ['0', 'pieces', '0 piece'], ['½', 'leaves', '½ leaf'],
    ['4 sprig + 1 teaspoon', '', '4 sprigs + 1 teaspoon'],
    ['1 1/2 cup + 1 bunches + 2 leaf', '', '1 1/2 cups + 1 bunch + 2 leaves'],
    ['2 1/8', 'cup', '2 cups + 2 tbsp'],
  ])('shows %s %s as %s', (quantity, unit, expected) => {
    expect(formatGroceryAmount(Object.freeze({ quantity, unit }))).toBe(expected)
  })

  it('keeps the stored unit after adding two cups of almond milk', () => {
    const [item] = prepareRecipeGroceryItems(['1 cup almond milk', '1 cup almond milk'])
    expect(formatGroceryAmount(item) + ' ' + item.name).toBe('2 cups almond milk')
    expect(item).toMatchObject({ quantity: '2', unit: 'cup' })
  })
})

describe('exact grocery measurements', () => {
  it.each([
    ['0.33 cup milk', '0.33', '0.33 cup'],
    ['1.2 pounds beef', '1.2', '1.2 pounds'],
    ['0.1 tsp cayenne', '0.1', '0.1 tsp'],
    ['1.75 cups flour', '1 3/4', '1 3/4 cups'],
    ['1/3 lb beef', '1/3', '1/3 lb'],
    ['1/5 cup oil', '0.2', '0.2 cup'],
    ['1.005 cup milk', '1.005', '1.01 cups'],
    ['1 cup + 2 tbsp oil', '1 1/8', '1 cup + 2 tbsp'],
    ['1/7 cup + 1 tbsp oil', '23/112', '0.21 cup'],
  ])('stores and displays %s separately', (raw, stored, shown) => {
    const [item] = prepareRecipeGroceryItems([raw])
    expect(item.quantity).toBe(stored)
    expect(formatGroceryAmount(item)).toBe(shown)
  })

  it('adds to an existing decimal without inferring a nearby kitchen fraction', () => {
    const total = mergeQuantities({ quantity: '1.13', unit: 'cup' }, { quantity: '1', unit: 'cup' })
    expect(total.quantity).toBe('2.13')
    expect(formatGroceryAmount(total)).toBe('2.13 cups')
  })

  it('sums three 0.33 cup amounts exactly', () => {
    const [total] = prepareRecipeGroceryItems(Array(3).fill('0.33 cup milk'))
    expect(total.quantity).toBe('0.99')
    expect(formatGroceryAmount(total)).toBe('0.99 cup')
  })

  it('uses the exact recurring subtotal after display', () => {
    const [subtotal] = prepareRecipeGroceryItems(['1/7 cup oil', '1 tbsp oil'])
    expect(formatGroceryAmount(subtotal)).toBe('0.21 cup')
    expect(mergeQuantities(subtotal, { quantity: '6/7', unit: 'cup' }).quantity).toBe('1 1/16')
    expect(stepGroceryQuantity('33/100', 'cup', 1)).toBe('1.33')
  })

  it.each([
    ['1 cup', '2 tbsp', '1 1/8', 'cup', '1 cup + 2 tbsp'],
    ['1/3 cup', '1 tbsp', '19/48', 'cup', '1/3 cup + 1 tbsp'],
    ['1/4 cup', '1 tbsp', '5/16', 'cup', '1/4 cup + 1 tbsp'],
    ['1/4 cup', '2 tbsp', '3/8', 'cup', '1/4 cup + 2 tbsp'],
    ['2 tbsp', '1/4 tsp', '2 1/12', 'tbsp', '2 tbsp + 1/4 tsp'],
    ['1 cup', '1 tsp', '1 1/48', 'cup', '1 cup + 1 tsp'],
    ['1 lb', '6 oz', '1 3/8', 'lb', '1 lb + 6 oz'],
    ['1/2 cup', '1/2 cup', '1', 'cup', '1 cup'],
    ['1 gallon', '1 tsp', '1 1/768', 'gallon', '1 gal + 1 tsp'],
    ['1 pint', '1 cup', '1 1/2', 'pint', '1 pt + 1 cup'],
    ['1 quart', '1 pint', '1 1/2', 'quart', '1 qt + 1 pt'],
    ['1 kg', '1 mg', '1.000001', 'kg', '1.000001 kg'],
    ['1 g', '2 mg', '1.002', 'g', '1.002 g'],
    ['1 l', '1 ml', '1.001', 'l', '1.001 l'],
    ['0.0001 ml', '0.0002 ml', '0.0003', 'ml', '0.0003 ml'],
    ['1½ tbsp', '½ tbsp', '2', 'tbsp', '2 tbsp'],
    ['1/3 tsp', '⅔ tsp', '1', 'tsp', '1 tsp'],
    ['1/8 tsp', '1/4 tsp', '3/8', 'tsp', '3/8 tsp'],
    ['⅗ cup', '0.4 cup', '1', 'cup', '1 cup'],
  ])('%s and %s in either order', (first, second, quantity, unit, shown) => {
    for (const pair of [[first, second], [second, first]]) {
      const [item] = prepareRecipeGroceryItems(pair.map(amount => amount + ' oil'))
      expect(item).toMatchObject({ quantity, unit })
      expect(parseQuantityNumber(item.quantity)).not.toBeNull()
      expect(formatGroceryAmount(item)).toBe(shown)
    }
  })

  it.each([
    ['1.13', 'cup', '1.13 cups'], ['0.5', 'cup', '1/2 cup'], ['1.33', 'cup', '1.33 cups'],
    ['33/100', 'cup', '0.33 cup'], ['1/7', 'cups', '0.14 cup'], ['0.5', 'tablespoons', '1/2 tablespoons'],
    ['1.50', 'ml', '1.50 ml'], ['½', 'lb', '1/2 lb'], ['1/3', 'teaspoon', '1/3 teaspoon'],
    ['1-2', 'cups', '1-2 cups'], ['1 cup + 200 g', '', '1 cup + 200 g'],
  ])('renders %s %s without mutating storage', (quantity, unit, shown) => {
    expect(formatGroceryAmount(Object.freeze({ quantity, unit }))).toBe(shown)
  })

  it('never accumulates a rounded subtotal', () => {
    for (const third of ['1/3', '⅓']) {
      const item = { quantity: third, unit: 'cup' }
      const subtotal = mergeQuantities(item, item)
      expect(subtotal).toEqual({ quantity: '2/3', unit: 'cup' })
      expect(formatGroceryAmount(mergeQuantities(subtotal, item))).toBe('1 cup')
    }
    const cup = { quantity: '1', unit: 'cup' }
    let total = cup
    for (let i = 0; i < 48; i++) total = mergeQuantities(total, { quantity: '1', unit: 'tsp' })
    expect(total).toEqual({ quantity: '2', unit: 'cup' })
  })

  it('normalizes new US decimals only at the grocery boundary', () => {
    expect(parseIngredient('0.5 cup oil')).toEqual({ quantity: '0.5', unit: 'cup', name: 'oil', confidence: 'high' })
    expect(prepareRecipeGroceryItems(['0.5 cup oil'])).toMatchObject([{ quantity: '1/2', unit: 'cup' }])
    expect(parseQuantityNumber('⅓')).toBe(1 / 3)
    expect(parseQuantityNumber('1 1/8')).toBe(1.125)
    expect(parseQuantityNumber('1 cup + 2 tbsp')).toBeNull()
    expect(stepGroceryQuantity('1 19/48', 'cup', -1)).toBe('19/48')
    expect(stepGroceryQuantity('0.005', 'g', 1)).toBe('1.005')
  })

  it('keeps the original herb evidence independent of the chosen total unit', () => {
    for (const lines of [['1 tsp parsley', '1 tbsp dried parsley'], ['1 tbsp dried parsley', '1 tsp parsley']]) {
      expect(prepareRecipeGroceryItems([...lines, '1 cup parsley'])).toMatchObject([
        { name: 'dried parsley', quantity: '1 1/3', unit: 'tbsp', category: 'Spices & Seasonings' },
        { name: 'fresh parsley', quantity: '1', unit: 'cup', category: 'Produce' },
      ])
    }
  })
})

describe('two leading grocery measurements', () => {
  it.each([
    ['1/2 cup plus 1 tablespoon extra-virgin olive oil', 'extra-virgin olive oil', '1/2 cup + 1 tbsp'],
    ['1 tablespoon plus 1 teaspoon soy sauce', 'soy sauce', '1 tbsp + 1 tsp'],
    ['2 tablespoons plus 1 large egg', 'plus 1 large egg', '2 tablespoons'],
    ['1 cup flour, plus 2 tbsp for dusting', 'flour, plus 2 tbsp for dusting', '1 cup'],
    ['1/3 cup olive oil plus 2 tablespoons', 'olive oil plus 2 tablespoons', '1/3 cup'],
    ['1 tbsp + 1 tsp seasoning, divided', 'seasoning', '1 tbsp + 1 tsp'],
    ['1 ½ teaspoons + 2 tablespoons oil', 'oil', '2 1/2 tablespoons'],
    ['¼ cup + 2 tbsp cheese, divided', 'cheese', '1/4 cup + 2 tbsp'],
    ['4 cups + 3 cups broth', 'broth', '7 cups'],
    ['1 Tbsp. plus 1 1/2 tsp. seasoning', 'seasoning', '1 1/2 tbsp'],
    ['- 2 tablespoons plus 1 teaspoon soy sauce, plus more to taste', 'soy sauce', '2 tbsp + 1 tsp'],
    ['¾ cup plus 2 tablespoons oil', 'oil', '3/4 cup + 2 tbsp'],
    ['1 tsp+1 tbsp oil', 'oil', '1 tbsp + 1 tsp'],
    ['1 lb + 6 oz beef', 'beef', '1 lb + 6 oz'],
    ['5 ml PLUS 1 l stock', 'stock', '1.005 l'],
    ['1 kg + 1 g rice', 'rice', '1.001 kg'],
    ['1 cup + 1 oz rice', '+ 1 oz rice', '1 cup'],
    ['1 cup plus 100 ml milk', 'plus 100 ml milk', '1 cup'],
    ['1-2 cups + 1 tsp oil', '+ 1 tsp oil', '1-2 cups'],
    ['1 can + 1 can beans', '+ 1 can beans', '1 can'],
    ['1 tsp plus 1 tbsp parsley', 'fresh parsley', '1 tbsp + 1 tsp'],
    ['1 tbsp plus 1 tsp parsley', 'fresh parsley', '1 tbsp + 1 tsp'],
  ])('prepares %s', (line, name, shown) => {
    const [purchase] = prepareRecipeGroceryItems([line])
    expect(purchase.name).toBe(name)
    expect(formatGroceryAmount(purchase)).toBe(shown)
  })

  it.each([
    ['1/2 cup plus 1 tablespoon extra-virgin olive oil', '1/2', 'cup', 'plus 1 tablespoon extra-virgin olive oil'],
    ['1 tablespoon plus 1 teaspoon soy sauce', '1', 'tablespoon', 'plus 1 teaspoon soy sauce'],
    ['2 tablespoons plus 1 large egg', '2', 'tablespoons', 'plus 1 large egg'],
    ['1 cup flour, plus 2 tbsp for dusting', '1', 'cup', 'flour, plus 2 tbsp for dusting'],
    ['1 tbsp + 1 tsp oil', '1', 'tbsp', '+ 1 tsp oil'],
  ])('preserves the shared recipe parse of %s', (line, quantity, unit, name) => {
    expect(parseIngredient(line)).toEqual({ quantity, unit, name, confidence: 'high' })
  })
})
