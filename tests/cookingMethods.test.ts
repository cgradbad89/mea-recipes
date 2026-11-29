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

describe('cooking method remediation regression cases', () => {
  it.each([
    ['prepares a sauce and adds it over the roast before slow cooking',
      [
        'Set some sliced leek aside.',
        'Blot the meat and season it.',
        'Set the meat on the leek in a slow cooker.',
        'Mix a little stock with mustard and pour it over.',
        'Arrange turnip pieces around the meat.',
        'Cover and cook on low for 8 hours until tender.',
      ],
      [{ method: 'slow_cooker', stepIndex: 5 }]],
    ['loads browned cutlets over grain in the slow cooker',
      [
        'Stir the grain mixture.',
        'Briefly brown the cutlets in a skillet.',
        'Oil the slow cooker and add the grain mixture.',
        'Place the cutlets atop the grain.',
        'Cover and cook on high for 3.5 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 4 }]],
    ['stirs in water before the defining slow cook',
      [
        'Add the stew ingredients to the slow cooker.',
        'Pour in a cup of stock.',
        'Stir until evenly distributed.',
        'Cover and cook on low for 7 hours or high for 4 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 3 }]],
    ['adds raw meat to the loaded vessel before the slow cook',
      [
        'Put the soup base in a slow cooker.',
        'Push the raw meat just below the surface.',
        'Cover and cook on low for 5 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 2 }]],
    ['continues adding ingredients to the cooker before timing starts',
      [
        'Dice the pears and put them in the slow cooker.',
        'Add spice and a little water to the pot.',
        'Stir to combine.',
        'Cover and cook on high for 4 hours or on low for 7 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 3 }]],
    ['layers ingredients in the cooker before the defining cook',
      [
        'Put the trimmed meat into the slow cooker.',
        'Lay sliced vegetables over the meat.',
        'Spoon the seasoned tomato mixture on top.',
        'Cook on high for 4 hours with the lid on.',
      ],
      [{ method: 'slow_cooker', stepIndex: 3 }]],
    ['carries an explicit low setting to the next timed cook',
      [
        'Combine the grain and milk in a slow cooker and set it to low heat.',
        'Cover and cook for 8 to 9 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 1 }]],
    ['sets a loaded slow cooker to low after searing',
      [
        'Mix the spice rub.',
        'Sear the meat in a skillet. Transfer it to a slow cooker. Add the stock and set the slow cooker to low for 7 hours, until the meat shreds easily.',
      ],
      [{ method: 'slow_cooker', stepIndex: 1 }]],
    ['accepts a timed instruction ending in on low',
      [
        'Combine the meat and sauce in a slow-cooker. Stir. Cook for at least 3 hours and up to 5 hours on low. Switch to warm if needed.',
        'Shred and serve.',
      ],
      [{ method: 'slow_cooker', stepIndex: 0 }]],
    ['accepts the timed grill branch after skewer preparation',
      [
        'Preheat the grill or oven.',
        'Thread the marinated food onto skewers.',
        'If grilling, cook for 12 minutes, turning until evenly browned.',
        'If using the oven, bake until done.',
      ],
      [{ method: 'grill', stepIndex: 2 }]],
    ['selects the first defining slow cook before the later finish',
      [
        'Put uncooked meat in a slow cooker.',
        'Add grain and broth.',
        'Cover and cook on low for 8 hours.',
        'Shred the meat and return it to the slow cooker.',
        'Add cream, cover and cook on high for 15 minutes.',
      ],
      [{ method: 'slow_cooker', stepIndex: 2 }]],
    ['preserves pressure',
      ['Pressure cook the beans at high pressure for 15 minutes.'],
      [{ method: 'pressure_cooker', stepIndex: 0 }]],
    ['accepts a duration range followed by a named low setting',
      ['Add the uncooked grain to the Crock-Pot.', 'Cover and cook for 6–8 hours on the low setting.'],
      [{ method: 'slow_cooker', stepIndex: 1 }]],
    ['preserves air',
      ['Air fry the potato wedges for 14 minutes, until crisp.'],
      [{ method: 'air_fryer', stepIndex: 0 }]],
    ['preserves grill',
      [
        'Heat the outdoor grill.',
        'Grill the vegetable steaks for 5 minutes per side.',
      ],
      [{ method: 'grill', stepIndex: 1 }]],
    ['preserves queso dual alternative',
      [
        'Put the poultry and sauce in a slow cooker or Instant Pot. Cover and cook on low for 7 hours (or in the Instant Pot for 18 minutes on high pressure).',
      ],
      [{ method: 'pressure_cooker', stepIndex: 0 }, { method: 'slow_cooker', stepIndex: 0 }]],
    ['preserves suadero dual alternative',
      [
        'Simmer the meat in a plain pot until tender.',
        'If you have a pressure cooker, cooking the meat takes 30 minutes. Another option is cooking it in a Crockpot for 5 hours on low.',
      ],
      [{ method: 'pressure_cooker', stepIndex: 1 }, { method: 'slow_cooker', stepIndex: 1 }]],
    ['rejects generic low',
      ['Cook on low for 3 hours.'],
      []],
    ['rejects distant appliance note',
      [
        'A slow cooker is available for another recipe.',
        'Peel the potatoes.',
        'Put the vegetables in the pot.',
        'Cook on low for 4 hours.',
      ],
      []],
    ['rejects an adjacent but unrelated appliance mention',
      [
        'A slow cooker is available for another recipe.',
        'Cook on low for 4 hours.',
      ],
      []],
    ['rejects explicit skillet after slow cooker',
      [
        'Put stock in the slow cooker.',
        'Transfer the meat to a skillet, then cook in the skillet on low for 20 minutes.',
      ],
      []],
    ['drops slow-cooker context at a Dutch oven transfer',
      [
        'Put stock in the slow cooker.',
        'Transfer to a Dutch oven, then cook in the Dutch oven on low for 40 minutes.',
      ],
      []],
    ['rejects separate component',
      [
        'Keep the finished filling warm in the slow cooker.',
        'Cook the topping in the saucepan on low for 25 minutes.',
      ],
      []],
    ['rejects setting only',
      [
        'Set the empty slow cooker to low heat.',
        'Chop the garnishes.',
      ],
      []],
    ['rejects setup timer',
      ['Preheat the empty slow cooker on low for 10 minutes.'],
      []],
    ['rejects warm hold',
      ['Hold the cooked dish in the slow cooker on warm for 4 hours.'],
      []],
    ['rejects reheat',
      ['Reheat the beans in the slow cooker and cook on low for 20 minutes.'],
      []],
    ['rejects grilling as an explicitly optional side',
      [
        'Bake the main dish in the oven.',
        'Serve with an optional side. Grill the bread for 2 minutes.',
      ],
      []],
    ['rejects grill pan',
      [
        'Warm a grill pan.',
        'Grill the mushrooms for 6 minutes.',
      ],
      []],
    ['rejects conditional grill pan',
      [
        'Heat a grill pan or skillet.',
        'If grilling, cook for 6 minutes.',
      ],
      []],
    ['rejects bbq sauce',
      ['Bake the tofu in the oven and brush with barbecue sauce.'],
      []],
    ['rejects previously grilled',
      ['Toss already grilled vegetables with greens and dressing.'],
      []],
    ['rejects negation',
      ['Do not grill the pieces. Bake them in the oven until crisp.'],
      []],
    ['rejects instant pot saute',
      ['Use the sauté setting on the Instant Pot to brown the onion for 5 minutes.'],
      []],
    ['rejects Instant Pot sauté phrased with a cook verb',
      ['Cook the onion on sauté in the Instant Pot for 4 minutes.'],
      []],
    ['classifies explicit Instant Pot slow-cooker mode only as Slow Cooker',
      ['Set the Instant Pot to slow-cooker mode and cook on low for 6 hours.'],
      [{ method: 'slow_cooker', stepIndex: 0 }]],
    ['rejects pressure mention',
      ['A pressure cooker is listed among the tools. Simmer the soup in the saucepan.'],
      []],
    ['rejects pressure release',
      ['Release the pressure in the Instant Pot after 10 minutes.'],
      []],
    ['abstains from theoretical adaptation',
      [
        'The stew could be adapted for a slow cooker.',
        'You might try a pressure cooker version someday.',
      ],
      []],
    ['abstains from unreferenced conditional grill',
      ['If grilling, cook until done.'],
      []],
    ['drops context when food is transferred to the oven',
      [
        'Put the beans and broth in a slow cooker.',
        'Transfer the beans to the oven, then cook on low for 2 hours.',
      ],
      []],
    ['drops context when the loaded ingredients are explicitly removed',
      ['Put the stew in the slow cooker.', 'Take the stew out, then cook on low for 5 hours.'],
      []],
    ['drops context when food is transferred to a pressure cooker without a pressure direction',
      [
        'Put the beans and broth in a slow cooker.',
        'Transfer the beans to a pressure cooker, then cook on low for 2 hours.',
      ],
      []],
    ['ignores timing that belongs to separate preparation',
      [
        'Place the stew ingredients in the slow cooker.',
        'Set the slow cooker to low while the rice boils for 20 minutes.',
      ],
      []],
    ['skips a grill direction scoped to a separate optional-side heading',
      [
        'Bake the main dish for 25 minutes.',
        'Optional side:',
        'Grill the bread for 2 minutes.',
      ],
      []],
    ['allows a timed setting referring back to the loaded cooker',
      [
        'Put beans and broth in the slow cooker.',
        'Set it to low heat for 6 hours.',
      ],
      [{ method: 'slow_cooker', stepIndex: 1 }]],
    ['preserves explicit pressure cooking following sauté',
      [
        'Cook the onion on sauté in the Instant Pot for 4 minutes.',
        'Pressure cook the beans on high for 15 minutes.',
      ],
      [{ method: 'pressure_cooker', stepIndex: 1 }]],
  ] as const)('%s', (_name, instructions, expected) => {
    expect(suggestCookingMethods(instructions)).toEqual(expected)
  })
})

describe('personal slow cooker remediation', () => {
  const instructions = [
    'Add meat and sauce to the slow cooker. Cook for 5 hours on low.',
    'Shred and serve.',
  ]
  const withGarnish = [...instructions, 'Make a pickled garnish separately.']
  const shared = recipe(instructions.join('\n'), ['slow_cooker'])

  it.each([
    ['derives slow cooking after an independent garnish instruction is appended', withGarnish, undefined, ['slow_cooker']],
    ['inherits stored methods when parsed directions are unchanged', instructions, undefined, ['slow_cooker']],
    ['keeps an explicit empty selection over newly detected evidence', withGarnish, [], []],
    ['keeps a different explicit selection over derived slow cooking', withGarnish, ['grill'], ['grill']],
    ['drops slow cooking after a switch to oven cooking', ['Put the meat in a roasting pan. Bake for 40 minutes.'], undefined, undefined],
    ['derives an actual changed method independently', ['Air fry the chicken pieces for 16 minutes until crisp.'], undefined, ['air_fryer']],
  ] as const)('%s', (_name, effectiveInstructions, methods, expected) => {
    const content = recipe(effectiveInstructions.join('\n')).content.replace('1 cup', '2 cups')
    const cookingMethods = methods === undefined ? undefined : [...methods]
    expect(resolveCookingMethods(shared, { content, cookingMethods })).toEqual(expected)
  })
})
