// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CookingMode from '@/components/CookingMode'
import { canonicalizeCookingMappingSource, computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import type { CookingStepIngredientMap } from '@/types/recipe'

const baseProps = {
  title: 'Mapping Fixture',
  sourceURL: 'https://recipes.example/fixture',
  onClose: vi.fn(),
}

async function hybridIngredientMapFor(
  ingredients: string[],
  instructions: string[],
  ingredientIndex: number,
): Promise<CookingStepIngredientMap> {
  return {
    schemaVersion: 1,
    parserVersion: 'recipe-content-v1',
    engineVersion: 'hybrid-v4',
    sourceHash: await computeCookingMappingSourceHash(ingredients, instructions),
    steps: [{
      instructionIndex: 0,
      ingredients: [{ ingredientIndex, confidence: 'high', provenance: 'ai' }],
    }],
  }
}

async function hybridIngredientMap(): Promise<{
  ingredients: string[]
  instructions: string[]
  mapping: CookingStepIngredientMap
}> {
  const ingredients = ['For the sauce:', '1 tbsp olive oil']
  const instructions = ['Add the oil to the marinade.']
  return {
    ingredients,
    instructions,
    mapping: await hybridIngredientMapFor(ingredients, instructions, 1),
  }
}

async function preparedComponentMap(): Promise<{
  ingredients: string[]
  instructions: string[]
  mapping: CookingStepIngredientMap
}> {
  const ingredients = ['For the green sauce:', '1 cup parsley', '1 tbsp olive oil']
  const instructions = ['Toss with the prepared green sauce.']
  return {
    ingredients,
    instructions,
    mapping: {
      schemaVersion: 1,
      parserVersion: 'recipe-content-v1',
      engineVersion: 'hybrid-v4',
      sourceHash: await computeCookingMappingSourceHash(ingredients, instructions),
      steps: [{
        instructionIndex: 0,
        ingredients: [],
        preparedComponents: [{ label: 'Green sauce', confidence: 'high', provenance: 'ai' }],
      }],
    },
  }
}

function renderMode(ingredients: string[], instructions: string[], persistedMap?: CookingStepIngredientMap) {
  return render(
    <CookingMode
      {...baseProps}
      ingredients={ingredients}
      instructions={instructions}
      persistedMap={persistedMap}
    />,
  )
}

function workspace() {
  return within(document.querySelector<HTMLElement>('.cook-current')!)
}

function allIngredientsModal(): HTMLElement {
  const modal = screen.getByRole('heading', { name: 'All Ingredients' }).closest('.bg-surface')
  if (!modal) throw new Error('All Ingredients modal not found')
  return modal as HTMLElement
}

describe('Cooking Mode mapping cutover', () => {
  beforeEach(() => {
    baseProps.onClose.mockReset()
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    expect(fetch).not.toHaveBeenCalled()
    cleanup()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
  })

  it('shows deterministic safety first, then consumes a valid AI-only persisted relationship', async () => {
    const fixture = await hybridIngredientMap()
    renderMode(fixture.ingredients, fixture.instructions, fixture.mapping)

    expect(screen.queryByRole('button', { name: /1 Ingredient/ })).toBeNull()
    const toggle = await screen.findByRole('button', { name: /1 Ingredient/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(workspace().getByRole('button', { name: '1 tbsp olive oil' })).not.toBeNull()
  })

  it('does not let a stale async resolution overwrite newer effective content', async () => {
    const first = await hybridIngredientMap()
    const secondIngredients = ['For the soup:', '1 tsp sesame oil']
    const secondInstructions = ['Add the oil to the marinade.']
    const secondMapping = await hybridIngredientMapFor(secondIngredients, secondInstructions, 1)
    const actualDigest = crypto.subtle.digest.bind(crypto.subtle)
    const firstBytes = new TextEncoder().encode(canonicalizeCookingMappingSource(first.ingredients, first.instructions))
    const firstDigest = await actualDigest('SHA-256', firstBytes)
    let releaseFirst!: () => void
    const delayedFirst = new Promise<ArrayBuffer>(resolve => {
      releaseFirst = () => resolve(firstDigest)
    })
    vi.spyOn(crypto.subtle, 'digest')
      .mockImplementationOnce(() => delayedFirst)
      .mockImplementation((algorithm, data) => actualDigest(algorithm, data))

    const { rerender } = render(
      <CookingMode {...baseProps} ingredients={first.ingredients} instructions={first.instructions} persistedMap={first.mapping} />,
    )
    rerender(
      <CookingMode {...baseProps} ingredients={secondIngredients} instructions={secondInstructions} persistedMap={secondMapping} />,
    )

    const toggle = await screen.findByRole('button', { name: /1 Ingredient/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(workspace().getByRole('button', { name: '1 tsp sesame oil' })).not.toBeNull()
    await act(async () => { releaseFirst() })
    await waitFor(() => expect(workspace().queryByRole('button', { name: '1 tbsp olive oil' })).toBeNull())
    expect(workspace().getByRole('button', { name: '1 tsp sesame oil' })).not.toBeNull()
  })

  it('uses deterministic mapping for garlic and optional Parmesan without a stored map', async () => {
    renderMode(
      ['2 garlic cloves, minced', '¼ cup Parmesan cheese (optional)'],
      ['Add the garlic.', 'Sprinkle with Parmesan.'],
    )
    const toggle = screen.getByRole('button', { name: /1 Ingredient/ })
    expect(workspace().getByRole('button', { name: '2 garlic cloves, minced' })).toBeTruthy()
    fireEvent.click(toggle)
    expect(workspace().queryByRole('button', { name: '2 garlic cloves, minced' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Step 2' }))
    expect(workspace().getByRole('button', { name: '¼ cup Parmesan cheese (optional)' })).toBeTruthy()
    await waitFor(() => expect(fetch).not.toHaveBeenCalled())
  })

  it('does not recreate the legacy terminal leaves collision', async () => {
    renderMode(['2 bay leaves', '1 cup mint leaves'], ['Add the bay leaves.'])
    expect(screen.getByRole('button', { name: /1 Ingredient/ }).getAttribute('aria-expanded')).toBe('true')
    expect(workspace().getByRole('button', { name: '2 bay leaves' })).not.toBeNull()
    expect(workspace().queryByRole('button', { name: '1 cup mint leaves' })).toBeNull()
  })

  it('does not broadly match a raw sauce from a prepared sauce reference', () => {
    renderMode(['2 tbsp Worcestershire sauce'], ['Baste with the prepared sauce.'])
    expect(screen.queryByRole('button', { name: /^\d+ Ingredients?$/ })).toBeNull()
  })

  it('renders persisted prepared components as non-checkbox context and excludes them from All Ingredients', async () => {
    const fixture = await preparedComponentMap()
    renderMode(fixture.ingredients, fixture.instructions, fixture.mapping)

    const context = await screen.findByLabelText('Prepared components for step 1')
    expect(context.textContent).toContain('Prepared: Green sauce')
    expect(within(context).queryByRole('button')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'All Ingredients' }))
    expect(within(allIngredientsModal()).queryByText('Prepared: Green sauce')).toBeNull()
  })

  it('renders the effective Green Chile Sauce override as a non-checkable heading', () => {
    renderMode(['Green Chile Sauce!', '2 tbsp olive oil'], ['Heat the olive oil.'])

    fireEvent.click(screen.getByRole('button', { name: 'All Ingredients' }))
    const modal = allIngredientsModal()
    expect(within(modal).getByRole('heading', { name: 'Green Chile Sauce!' })).not.toBeNull()
    expect(within(modal).queryByRole('button', { name: 'Green Chile Sauce!' })).toBeNull()
    expect(within(modal).getByRole('button', { name: '2 tbsp olive oil' })).not.toBeNull()
  })

  it('renders a remaining usage qualifier without changing raw ingredient text', () => {
    renderMode(['4 tbsp olive oil'], ['Add the remaining olive oil.'])
    expect(screen.getByRole('button', { name: /1 Ingredient/ }).getAttribute('aria-expanded')).toBe('true')
    const ingredient = screen.getByRole('button', { name: '4 tbsp olive oil · remaining' })
    expect(ingredient.textContent).toContain('4 tbsp olive oil')
    expect(ingredient.textContent).toContain('remaining')
  })

  it('renders a partial quantity qualifier without doing quantity arithmetic', () => {
    renderMode(['1 cup Parmesan cheese'], ['Reserve ¼ cup of the cheese.'])
    expect(screen.getByRole('button', { name: /1 Ingredient/ }).getAttribute('aria-expanded')).toBe('true')
    const ingredient = screen.getByRole('button', { name: '1 cup Parmesan cheese · use ¼ cup' })
    expect(ingredient.textContent).toBe('1 cup Parmesan cheese · use ¼ cup')
  })

  it('keeps duplicate identical ingredient rows separately checkable by index', () => {
    renderMode(
      ['For the marinade:', '1 tbsp olive oil', 'For the sauce:', '1 tbsp olive oil'],
      ['For the marinade, add the olive oil.'],
    )
    expect(screen.getByRole('button', { name: /1 Ingredient/ }).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(workspace().getByRole('button', { name: '1 tbsp olive oil' }))
    fireEvent.click(screen.getByRole('button', { name: 'All Ingredients' }))

    const duplicateRows = within(allIngredientsModal()).getAllByRole('button', { name: '1 tbsp olive oil' })
    expect(duplicateRows).toHaveLength(2)
    expect(duplicateRows[0].getAttribute('aria-pressed')).toBe('true')
    expect(duplicateRows[1].getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(duplicateRows[1])
    expect(duplicateRows[0].getAttribute('aria-pressed')).toBe('true')
    expect(duplicateRows[1].getAttribute('aria-pressed')).toBe('true')
  })

  it('shares checked state between a step and All Ingredients', () => {
    renderMode(['1 tsp salt'], ['Add salt.'])
    expect(screen.getByRole('button', { name: /1 Ingredient/ }).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(workspace().getByRole('button', { name: '1 tsp salt' }))
    fireEvent.click(screen.getByRole('button', { name: 'All Ingredients' }))
    expect(within(allIngredientsModal()).getByRole('button', { name: '1 tsp salt' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('keeps empty mapped steps navigable', () => {
    renderMode(['salt'], ['Preheat oven to 400°F.', 'Bake until golden.'])
    expect(screen.getByText('Step 1 of 2')).not.toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Next/ }))
    expect(screen.getByText('Step 2 of 2')).not.toBeNull()
  })

  it('preserves tap-to-start timers', () => {
    renderMode([], ['Simmer for 1 minute.'])
    fireEvent.click(screen.getByRole('button', { name: 'Start 1m timer' }))
    expect(screen.getByText('1:00')).not.toBeNull()
  })

  it('preserves finish and cooked-capture behavior', async () => {
    const onMarkCooked = vi.fn().mockResolvedValue(undefined)
    render(
      <CookingMode
        {...baseProps}
        ingredients={['salt']}
        instructions={['Add salt.']}
        onMarkCooked={onMarkCooked}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Finish cooking' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark cooked' }))
    await waitFor(() => expect(onMarkCooked).toHaveBeenCalledWith(1))
    expect(baseProps.onClose).toHaveBeenCalledOnce()
  })

  it('guards duplicate finish submission while the persisted cook action is pending', async () => {
    let resolveCook!: () => void
    const onMarkCooked = vi.fn(() => new Promise<void>(resolve => { resolveCook = resolve }))
    render(
      <CookingMode
        {...baseProps}
        ingredients={['salt']}
        instructions={['Add salt.']}
        onMarkCooked={onMarkCooked}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Finish cooking' }))
    const submit = screen.getByRole('button', { name: 'Mark cooked' })
    fireEvent.click(submit)
    fireEvent.click(submit)

    expect(onMarkCooked).toHaveBeenCalledTimes(1)
    await act(async () => resolveCook())
    await waitFor(() => expect(baseProps.onClose).toHaveBeenCalledOnce())
  })

  it('pins the finish actions outside the scrolling explanation and keeps them keyboard-reachable', () => {
    render(<CookingMode {...baseProps} ingredients={['salt']} instructions={['Add salt.']} onMarkCooked={vi.fn()} />)
    fireEvent.click(screen.getByRole('button', { name: 'Finish cooking' }))
    const sheet = screen.getByRole('dialog', { name: 'Dinner’s ready' })
    const body = sheet.querySelector('.cook-sheet-body')!
    const actions = sheet.querySelector('.cook-actions')!
    expect(sheet.classList.contains('cook-finish')).toBe(true)
    expect(body.contains(actions)).toBe(false)
    expect(body.textContent).toContain('Servings eaten')
    for (const name of ['Keep cooking', 'Finish without saving', 'Mark cooked']) {
      expect(within(actions as HTMLElement).getByRole('button', { name })).toBeTruthy()
    }
  })

  it('keeps a failed save on the sheet, ties the message to the field and action, and refocuses retry', async () => {
    const onMarkCooked = vi.fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(undefined)
    render(<CookingMode {...baseProps} ingredients={['salt']} instructions={['Add salt.']} onMarkCooked={onMarkCooked} />)
    fireEvent.click(screen.getByRole('button', { name: 'Finish cooking' }))
    fireEvent.change(screen.getByLabelText('Servings eaten'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Mark cooked' }))
    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toBe('Couldn’t save. Check your connection and try again.')
    expect(screen.getByLabelText('Servings eaten').getAttribute('aria-describedby')).toBe(alert.id)
    expect(screen.getByLabelText('Servings eaten').getAttribute('aria-invalid')).toBe('true')
    const retry = screen.getByRole('button', { name: 'Mark cooked' })
    expect(retry.getAttribute('aria-describedby')).toBe(alert.id)
    await waitFor(() => expect(document.activeElement).toBe(retry))
    // Recovery information is still on screen, the session was not ended and the entry is kept.
    expect(baseProps.onClose).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Servings eaten') as HTMLInputElement).value).toBe('2')
    fireEvent.click(retry)
    await waitFor(() => expect(baseProps.onClose).toHaveBeenCalledOnce())
    expect(onMarkCooked).toHaveBeenCalledTimes(2)
    expect(onMarkCooked).toHaveBeenLastCalledWith(2)
  })

  it('distinguishes an unavailable-nutrition failure from a connection failure', async () => {
    const onMarkCooked = vi.fn().mockRejectedValue({ code: 'cook-event-nutrition-unavailable' })
    render(<CookingMode {...baseProps} ingredients={['salt']} instructions={['Add salt.']} onMarkCooked={onMarkCooked} />)
    fireEvent.click(screen.getByRole('button', { name: 'Finish cooking' }))
    fireEvent.click(screen.getByRole('button', { name: 'Mark cooked' }))
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Nutrition is unavailable/)
    expect(screen.getByRole('button', { name: 'Finish without saving' })).toBeTruthy()
  })
})

describe('step workspace', () => {
  afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks() })
  it('offers only explicit durations, preserving fractions and the longer range bound', () => {
    renderMode([], ['Bake at 350°F for 1½–2 hours. Stir every 5 minutes. Add 2 cloves and wait 1/2 minute.'])
    expect(screen.getAllByRole('button', { name: /^Start .* timer$/ }).map(el => el.getAttribute('aria-label')))
      .toEqual(['Start 2h timer', 'Start 30s timer'])
    expect(screen.queryByRole('timer')).toBeNull()
  })
  it('validates custom increments and bounds before starting a timer', () => {
    renderMode(['1 apple'], [])
    expect(screen.queryByText(/Step 1 of 0/)).toBeNull()
    fireEvent.click(screen.getByText('Custom timer'))
    const field = screen.getByLabelText<HTMLInputElement>('Minutes')
    for (const value of ['0', '0.15', '241', '', '-1']) {
      fireEvent.change(field, { target: { value } })
      expect(field.checkValidity()).toBe(false)
      fireEvent.submit(field.form!)
      expect(screen.queryByRole('timer')).toBeNull()
    }
    fireEvent.change(field, { target: { value: '240' } })
    fireEvent.click(screen.getByText('Start timer'))
    expect(screen.getByRole('timer').textContent).toBe('4:00:00')
  })
  it('freezes a paused timer, resumes, completes once, restarts and cancels', () => {
    vi.useFakeTimers()
    renderMode([], ['Wait 10 seconds.'])
    const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
    press('Start 10s timer')
    act(() => vi.advanceTimersByTime(3500))
    press('Pause timer')
    act(() => vi.advanceTimersByTime(9000))
    expect(screen.getByRole('timer').textContent).toBe('0:07')
    press('Resume timer')
    act(() => vi.advanceTimersByTime(6500))
    expect(screen.getByRole('timer').textContent).toBe('Done!')
    press('Restart timer')
    press('Cancel timer')
    expect(screen.queryByRole('timer')).toBeNull()
  })
  it('keeps every countdown in a tray outside the scrolling steps, with a name and clock per timer', () => {
    const long = 'Slow braised short rib ragù with hand rolled pappardelle and a very long recipe title '.repeat(3)
    render(<CookingMode {...baseProps} title={long} ingredients={['1 apple']} instructions={['Wait 10 minutes.', 'Rest 5 minutes.']} />)
    expect(screen.queryByRole('group', { name: /^Timers/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Start 10m timer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next step' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start 5m timer' }))
    const dialog = screen.getByRole('dialog', { name: 'Cooking mode' })
    const tray = within(dialog).getByRole('group', { name: 'Timers, 2' })
    // The tray is a sibling of the scroller, so scrolling steps or long titles cannot displace it.
    expect(dialog.querySelector('.cook-scroll')!.contains(tray)).toBe(false)
    expect(tray.parentElement).toBe(dialog)
    expect(tray.nextElementSibling!.tagName).toBe('FOOTER')
    expect(within(tray).getAllByRole('timer').map(el => el.textContent)).toEqual(['10:00', '5:00'])
    for (const name of ['10m', '5m']) {
      const row = within(tray).getByRole('group', { name })
      expect(within(row).getByRole('button', { name: 'Pause timer' })).toBeTruthy()
      expect(within(row).getByRole('button', { name: 'Cancel timer' })).toBeTruthy()
    }
    // Each control keeps a meaningful name and the Cooking Mode title stays in the scroller only.
    expect(tray.textContent).not.toContain('Slow braised')
    expect(dialog.querySelector('.cook-scroll')!.textContent).toContain('Slow braised')
  })
  it('lets one timer pause, resume and dismiss without touching its siblings', () => {
    vi.useFakeTimers()
    renderMode([], ['Wait 10 seconds. Wait 20 seconds.'])
    fireEvent.click(screen.getByRole('button', { name: 'Start 10s timer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start 20s timer' }))
    const first = screen.getByRole('group', { name: '10s' })
    fireEvent.click(within(first).getByRole('button', { name: 'Pause timer' }))
    act(() => vi.advanceTimersByTime(4000))
    expect(within(first).getByRole('timer').textContent).toBe('0:10')
    expect(within(screen.getByRole('group', { name: '20s' })).getByRole('timer').textContent).toBe('0:16')
    expect(within(first).getByRole('button', { name: 'Resume timer' })).toBeTruthy()
    fireEvent.click(within(first).getByRole('button', { name: 'Cancel timer' }))
    expect(screen.getAllByRole('timer')).toHaveLength(1)
    expect(screen.getByRole('group', { name: 'Timers, 1' })).toBeTruthy()
  })
  it('announces nothing live for a ticking countdown', () => {
    vi.useFakeTimers()
    renderMode([], ['Wait 10 seconds.'])
    fireEvent.click(screen.getByRole('button', { name: 'Start 10s timer' }))
    const tray = screen.getByRole('group', { name: 'Timers, 1' })
    expect(tray.closest('[aria-live]')).toBeNull()
    expect(tray.querySelector('[aria-live]')).toBeNull()
  })
  it('returns keyboard focus to the checklist trigger and moves it to a direct step', () => {
    renderMode(['1 apple'], ['Cut.', 'Serve.'])
    const opener = screen.getByRole('button', { name: 'All Ingredients' })
    opener.focus()
    fireEvent.click(opener)
    fireEvent.keyDown(screen.getByText('Back to cooking'), { key: 'Escape' })
    expect(document.activeElement).toBe(opener)
    fireEvent.click(screen.getByRole('button', { name: 'Step 2' }))
    expect(document.activeElement?.textContent).toBe('Serve.')
  })
  it('releases a wake lock that resolves after close', async () => {
    let done!: (value: { release: () => Promise<void> }) => void
    const release = vi.fn(async () => {})
    const request = vi.fn(() => new Promise(resolve => { done = resolve }))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    try {
      renderMode([], ['Wait.']).unmount()
      await act(async () => done({ release }))
      expect(release).toHaveBeenCalledOnce()
    } finally { Reflect.deleteProperty(navigator, 'wakeLock') }
  })
})
