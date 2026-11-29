import { describe, expect, it } from 'vitest'
import {
  COOKING_METHODS, COOKING_METHOD_LABELS, COMPACT_COOKING_METHOD_LABELS,
  matchesCookingMethods, readCookingMethods, resolveCookingMethods,
  suggestCookingMethods, validateCookingMethods,
  type CookingMethod,
} from '@/lib/cookingMethods'

const recipe = (instruction: string, cookingMethods?: CookingMethod[]) => ({
  content: `INGREDIENTS\n1 cup beans\n\nINSTRUCTIONS\n${instruction}`,
  cookingMethods,
})

describe('canonical cooking method contract', () => {
  it('publishes one ordered vocabulary and its display labels', () => {
    expect(COOKING_METHODS).toEqual(['pressure_cooker', 'slow_cooker', 'air_fryer', 'grill'])
    expect(Object.values(COOKING_METHOD_LABELS)).toEqual(['Instant Pot / Pressure Cooker', 'Slow Cooker', 'Air Fryer', 'Grill'])
    expect(COMPACT_COOKING_METHOD_LABELS.pressure_cooker).toBe('Pressure Cooker')
  })

  it.each([
    [undefined], [null], ['grill'], [42], [{}], [['Grill']], [['grill', 'oven']], [[null]], [new Array(1)],
  ])('leaves malformed input unresolved and rejects it for writing (%j)', value => {
    expect(readCookingMethods(value)).toBeUndefined()
    expect(() => validateCookingMethods(value)).toThrow('Choose valid cooking methods')
  })

  it('preserves an explicit empty array', () => {
    expect(readCookingMethods([])).toEqual([])
    expect(validateCookingMethods([])).toEqual([])
  })

  it('deduplicates and orders a copy without mutating the input', () => {
    const value = ['grill', 'air_fryer', 'grill', 'slow_cooker', 'pressure_cooker']
    expect(validateCookingMethods(value)).toEqual(COOKING_METHODS)
    expect(value).toEqual(['grill', 'air_fryer', 'grill', 'slow_cooker', 'pressure_cooker'])
  })
})

describe('instruction-based cooking method suggestions', () => {
  it.each([
    ['Tinga tacos', ['Add the sauce and place the chicken on top.', 'Pressure cook 8 minutes.'], 'pressure_cooker', 1],
    ['red beans and rice', ['Brown the sausage in the Instant Pot.', 'Set to high pressure for 30 minutes.'], 'pressure_cooker', 1],
    ['wild rice salad', ['Set aside the dressing.', 'Cook the rice in the Instant Pot on high pressure for 22 minutes.'], 'pressure_cooker', 1],
    ['stovetop pressure cooker', ['Cook the vegetables under pressure for 12 minutes.'], 'pressure_cooker', 0],
    ['explicit pressure cooker alternative', ['If using a pressure cooker, cook the meat for 35 minutes.'], 'pressure_cooker', 0],
    ['low pressure', ['Pressure cook at low pressure for 6 minutes.'], 'pressure_cooker', 0],
    ['carnitas', ['Transfer the pork to a slow cooker.', 'Cover and cook on low for 8 hours.'], 'slow_cooker', 1],
    ['crockpot', ['Cook the beans in the Crock-Pot for 6 hours.'], 'slow_cooker', 0],
    ['slow-cooker alternate', ['Another option is cooking it in a crockpot for 6 hours on the low setting.'], 'slow_cooker', 0],
    ['falafel', ['Preheat the air fryer.', 'Arrange the falafel in the basket. Cook until golden and crisp.'], 'air_fryer', 1],
    ['air-fry command', ['Air-fry for 15 minutes, shaking halfway through.'], 'air_fryer', 0],
    ['outdoor grill', ['Preheat an outdoor grill.', 'Grill the fish over direct heat until cooked through.'], 'grill', 1],
    ['grill or grill pan', ['Preheat a grill or grill pan.', 'Grill for 4 minutes per side.'], 'grill', 1],
    ['outdoor grill cook', ['Place the chicken on the grill and cook for 5 minutes per side.'], 'grill', 0],
  ] as const)('finds evidence in %s', (_name, instructions, method, stepIndex) => {
    expect(suggestCookingMethods(instructions)).toEqual([{ method, stepIndex }])
  })

  it.each([
    ['Heat a grill pan and cook the chicken for 8 minutes.'],
    ['Cook the salmon under an oven broiler until browned.'],
    ['Sauté the onion in the Instant Pot for 5 minutes.'],
    ['Top the salad with grilled chicken.'],
    ['Serve the pork with BBQ sauce.'],
    ['This could be adapted for a pressure cooker.'],
    ['Cover and cook on high for 4 hours.'],
    ['Equipment: air fryer.'],
    ['If desired, reheat the leftovers in the air fryer for 3 minutes.'],
    ['Warm the tortillas on the grill. Serve alongside the stew.'],
    ['Preheat a grill for 10 minutes.'],
    ['The slow cooker works for other recipes. Cook the meat in a skillet until tender.'],
    ['Do not use an Instant Pot. Simmer in a saucepan for 10 minutes.'],
    ['Serve with a side of already grilled vegetables.'],
    ['Transfer the pork to a plate and serve.'],
  ])('abstains from %s', instruction => {
    expect(suggestCookingMethods([instruction])).toEqual([])
  })

  it('returns unique methods in taxonomy order with their first supporting step', () => {
    expect(suggestCookingMethods([
      'Grill the vegetables until charred.',
      'If using an air fryer, air fry for 10 minutes.',
      'Cook the meat in a slow cooker for 5 hours.',
      'Alternatively, pressure cook the meat for 30 minutes.',
      'Pressure cook the beans for 10 minutes.',
    ])).toEqual([
      { method: 'pressure_cooker', stepIndex: 3 },
      { method: 'slow_cooker', stepIndex: 2 },
      { method: 'air_fryer', stepIndex: 1 },
      { method: 'grill', stepIndex: 0 },
    ])
  })

  it('keeps a bare follow-up grill verb scoped to its named grill pan', () => {
    expect(suggestCookingMethods(['Heat a grill pan over medium heat.', 'Grill the chicken for 5 minutes.'])).toEqual([])
  })
})

describe('effective cooking method precedence', () => {
  const shared = recipe('Grill the beans for 4 minutes.', ['grill'])
  const personal = recipe('Pressure cook the beans for 15 minutes.').content

  it('inherits the shared methods without private instructions', () => {
    expect(resolveCookingMethods(shared)).toEqual(['grill'])
  })

  it('inherits when only ingredients differ', () => {
    expect(resolveCookingMethods(shared, { content: shared.content.replace('1 cup', '2 cups') })).toEqual(['grill'])
  })

  it('inherits when instruction whitespace differs', () => {
    expect(resolveCookingMethods(shared, { content: shared.content.replace('Grill the', 'Grill   the') })).toEqual(['grill'])
  })

  it('never infers a method from an unclassified shared recipe', () => {
    expect(resolveCookingMethods(recipe('Pressure cook for 10 minutes.'))).toBeUndefined()
  })

  it('resolves supported materially different personal instructions', () => {
    expect(resolveCookingMethods(shared, { content: personal })).toEqual(['pressure_cooker'])
  })

  it('abstains when changed private instructions supply no method evidence', () => {
    expect(resolveCookingMethods(shared, { content: recipe('Serve chilled.').content })).toBeUndefined()
  })

  it('keeps an explicitly empty personal set over shared and derived methods', () => {
    expect(resolveCookingMethods(shared, { content: personal, cookingMethods: [] })).toEqual([])
    expect(resolveCookingMethods(shared, { cookingMethods: [] })).toEqual([])
  })

  it('keeps explicit manual corrections after a private instruction change', () => {
    expect(resolveCookingMethods(shared, { content: personal, cookingMethods: ['air_fryer'] })).toEqual(['air_fryer'])
  })

  it('inherits again when a personal set is absent or malformed', () => {
    expect(resolveCookingMethods(shared, { cookingMethods: undefined })).toEqual(['grill'])
    expect(resolveCookingMethods(shared, { cookingMethods: ['oven' as CookingMethod] })).toEqual(['grill'])
  })

  it('matches any selected method and includes unclassified recipes only with no selection', () => {
    expect(matchesCookingMethods(['grill'], ['pressure_cooker', 'grill'])).toBe(true)
    expect(matchesCookingMethods(['air_fryer'], ['pressure_cooker', 'grill'])).toBe(false)
    expect(matchesCookingMethods(undefined, ['grill'])).toBe(false)
    expect(matchesCookingMethods(undefined, [])).toBe(true)
    expect(matchesCookingMethods([], [])).toBe(true)
  })
})
