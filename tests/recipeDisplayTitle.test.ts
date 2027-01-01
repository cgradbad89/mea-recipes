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
    ['all lowercase meal', 'All Lowercase Meal'],
    ['chicken wild rice', 'Chicken Wild Rice'],
    ['Pulled pork', 'Pulled Pork'],
    ['yogurt Dill sauce', 'Yogurt Dill Sauce'],
    ['Chicken Tacos w/ Pineapple', 'Chicken Tacos w/ Pineapple'],
    ['Bistec a la Yucateca Tacos', 'Bistec a la Yucateca Tacos'],
    ['Bbq chicken', 'BBQ Chicken'],
    ['pollo al ajillo con arroz de coco en salsa y limón', 'Pollo al Ajillo con Arroz de Coco en Salsa y Limón'],
    ['slow-cooked McDonald’s chicken AND rice', 'Slow-Cooked McDonald’s Chicken and Rice'],
    ['BBQ CHICKEN W/ PINEAPPLE', 'BBQ Chicken w/ Pineapple'],
    ['the dish to', 'The Dish To'],
    ['123 - !', '123 - !'],
    ['', ''],
  ])('displays %j as %j', (title, expected) => {
    expect(displayRecipeTitle(title)).toBe(expected)
  })
})
