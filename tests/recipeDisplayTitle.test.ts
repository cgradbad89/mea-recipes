import { describe, expect, it } from 'vitest'
import { displayRecipeTitle } from '@/lib/utils'

describe('displayRecipeTitle', () => {
  it.each([
    ['GARLIC BUTTER HERB STEAK BITES WITH POTATOES', 'Garlic Butter Herb Steak Bites with Potatoes'],
    ['THE BEST BBQ AND BLT IN THE NYT', 'The Best BBQ and BLT in the NYT'],
    ['ON A ROLL WITH', 'On a Roll With'],
    ['MOM’S SLOW-COOKED CHICKEN', 'Mom’s Slow-Cooked Chicken'],
    ["O'BRIEN'S POTATOES", "O'Brien's Potatoes"],
    ['STATE-OF-THE-ART BBQ', 'State-of-the-Art BBQ'],
    ['  CRÈME BRÛLÉE  ', '  Crème Brûlée  '],
    ['Grilled CHICKEN with Rice', 'Grilled CHICKEN with Rice'],
    ['all lowercase meal', 'all lowercase meal'],
    ['123 - !', '123 - !'],
    ['', ''],
  ])('displays %j as %j', (title, expected) => {
    expect(displayRecipeTitle(title)).toBe(expected)
  })
})
