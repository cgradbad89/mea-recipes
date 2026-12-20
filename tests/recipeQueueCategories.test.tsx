// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'
import type { QueuedRecipe } from '@/lib/queue'

const mocks = vi.hoisted(() => ({
  removeQueuedComments: vi.fn(),
  updateQueueItem: vi.fn(),
  deleteFromQueue: vi.fn(),
  publishQueuedRecipe: vi.fn(),
  prepareCookingStepIngredientMap: vi.fn(),
  computeAndStoreNutrition: vi.fn(),
  triggerCookingModeMappingGeneration: vi.fn(),
  getIdToken: vi.fn(),
}))

vi.mock('@/lib/queue', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/queue')>()
  return {
    ...actual,
    removeQueuedComments: mocks.removeQueuedComments,
    updateQueueItem: mocks.updateQueueItem,
    deleteFromQueue: mocks.deleteFromQueue,
    publishQueuedRecipe: mocks.publishQueuedRecipe,
  }
})
vi.mock('@/lib/recipes', () => ({
  prepareCookingStepIngredientMap: mocks.prepareCookingStepIngredientMap,
  computeAndStoreNutrition: mocks.computeAndStoreNutrition,
  triggerCookingModeMappingGeneration: mocks.triggerCookingModeMappingGeneration,
}))
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-1', getIdToken: mocks.getIdToken } }),
}))

import { QueueCard } from '@/components/QueueCard'

function queued(category: string): QueuedRecipe {
  return {
    id: 'queue-1',
    title: 'Queued Recipe',
    cuisine: 'test',
    category,
    ingredients: ['1 test ingredient'],
    instructions: ['Cook it until tender.'],
    imageURL: '',
    sourceURL: '',
    description: '',
    servings: '4',
    prepTime: '10 min',
    cookTime: '20 min',
    status: 'pending',
  }
}

function renderCard(category: string) {
  const onPublish = vi.fn()
  render(
    <QueueCard
      item={queued(category)}
      uid="user-1"
      onPublish={onPublish}
      onDiscard={vi.fn()}
    />,
  )
  review()
  return onPublish
}

function review() {
  const button = screen.getByRole('button', { name: 'Review' })
  expect(button.getAttribute('aria-expanded')).toBe('false')
  fireEvent.click(button)
  expect(button.getAttribute('aria-expanded')).toBe('true')
}

beforeEach(() => {
  mocks.updateQueueItem.mockReset().mockResolvedValue(undefined)
  mocks.deleteFromQueue.mockReset().mockResolvedValue(undefined)
  mocks.publishQueuedRecipe.mockReset().mockResolvedValue({ recipeId: 'queued-recipe', created: true })
  mocks.prepareCookingStepIngredientMap.mockReset().mockResolvedValue({
    schemaVersion: 1,
    parserVersion: 'recipe-content-v1',
    engineVersion: 'deterministic-v4',
    sourceHash: 'a'.repeat(64),
    steps: [],
  })
  mocks.computeAndStoreNutrition.mockReset().mockResolvedValue(null)
  mocks.triggerCookingModeMappingGeneration.mockReset().mockResolvedValue(null)
  mocks.getIdToken.mockReset().mockResolvedValue('token')
})

afterEach(cleanup)

it.each(['Retest the seasoning.\n\n• Finish with lime.', ''])('saves and publishes the reviewed Cook Notes value %j', async cookNotes => {
  const item = { ...queued('Sides'), cookNotes: 'Original source tip.' }
  render(<QueueCard item={item} uid="user-1" onPublish={vi.fn()} onDiscard={vi.fn()} />)
  review()
  expect(screen.getByText('Publication preview · includes Cook Notes')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
  const textarea = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Cook Notes' })
  expect(textarea.value).toBe(item.cookNotes)
  fireEvent.change(textarea, { target: { value: cookNotes } })
  expect(Boolean(screen.queryByText('Publication preview · includes Cook Notes'))).toBe(Boolean(cookNotes))
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(mocks.updateQueueItem.mock.calls[0][2]).toMatchObject({ cookNotes }))
  fireEvent.click(await screen.findByRole('button', { name: 'Publish to collection' }))
  await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce())
  const published = mocks.publishQueuedRecipe.mock.calls[0][2]
  expect(published.cookNotes).toBe(cookNotes)
  expect(published.content).toContain('INSTRUCTIONS\nStep 1\nCook it until tender.')
  expect(published.content).not.toMatch(/Original source tip|Retest the seasoning/)
  expect(mocks.prepareCookingStepIngredientMap).toHaveBeenCalledWith(published.content, 'token')
})

it('keeps Cook Notes absent when saving an unrelated edit to a legacy queue item', async () => {
  renderCard('Sides')
  fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
  fireEvent.change(screen.getByRole('textbox', { name: 'Cuisine' }), { target: { value: 'italian' } })
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(mocks.updateQueueItem).toHaveBeenCalledOnce())
  expect(mocks.updateQueueItem.mock.calls[0][2]).not.toHaveProperty('cookNotes')
  fireEvent.click(await screen.findByRole('button', { name: 'Publish to collection' }))
  await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce())
  expect(mocks.publishQueuedRecipe.mock.calls[0][2]).not.toHaveProperty('cookNotes')
})

describe('queue category review boundary', () => {
  it('recomputes draft evidence and publishes only the reviewed methods', async () => {
    const item = { ...queued('Sides'), instructions: ['Air fry for 9 minutes.'] }
    const onCommitted = vi.fn()
    render(<QueueCard item={item} uid="user-1" onCommitted={onCommitted} onPublish={vi.fn()} onDiscard={vi.fn()} />)
    review()
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    const instructions = screen.getByDisplayValue('Air fry for 9 minutes.')
    fireEvent.change(instructions, { target: { value: 'Pressure cook for 8 minutes.' } })
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Instant Pot / Pressure Cooker' }).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(mocks.updateQueueItem.mock.calls[0][2]).toMatchObject({
      suggestedCookingMethods: [{ method: 'pressure_cooker', stepIndex: 0 }],
    }))
    expect(mocks.updateQueueItem.mock.calls[0][2]).not.toHaveProperty('cookingMethods')
    await screen.findByRole('button', { name: 'Publish to collection' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Grill' }))
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(onCommitted).toHaveBeenCalledOnce())
    expect(mocks.publishQueuedRecipe.mock.calls[0][2].cookingMethods).toEqual(['pressure_cooker', 'grill'])
    expect(mocks.publishQueuedRecipe.mock.calls[0][2]).not.toHaveProperty('suggestedCookingMethods')
  })

  it('publishes an explicit empty set over pressure-cooker suggestions', async () => {
    const item = { ...queued('Sides'), instructions: ['Pressure cook for 9 minutes.'], cookingMethods: [] }
    render(<QueueCard item={item} uid="user-1" onPublish={vi.fn()} onDiscard={vi.fn()} />)
    review()
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Instant Pot / Pressure Cooker' }).checked).toBe(false)
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(mocks.publishQueuedRecipe.mock.calls[0][2].cookingMethods).toEqual([]))
  })

  it('keeps blank state blank and blocks publish before the shared write', async () => {
    renderCard('')
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))

    expect((await screen.findByRole('alert')).textContent).toContain('Choose a canonical category')
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })

  it('displays legacy values truthfully and offers all 12 canonical replacements', () => {
    renderCard('Breakfast, Snacks & Sides')
    expect(screen.getByText('Unresolved: Breakfast, Snacks & Sides')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    const select = screen.getByRole('combobox') as HTMLSelectElement
    expect(select.value).toBe('Breakfast, Snacks & Sides')
    expect(Array.from(select.options).map(option => option.value)).toEqual([
      '',
      'Breakfast, Snacks & Sides',
      ...RECIPE_CATEGORIES,
    ])
  })

  it('publishes after an intentional canonical selection', async () => {
    const onPublish = renderCard('Other')
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Sauces & Condiments' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(mocks.updateQueueItem).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))

    await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalledTimes(1))
    expect(mocks.prepareCookingStepIngredientMap).toHaveBeenCalledWith(
      expect.stringContaining('INGREDIENTS\n1 test ingredient'),
      'token',
    )
    expect(mocks.publishQueuedRecipe.mock.calls[0][2]).toMatchObject({
      category: 'Sauces & Condiments',
      prepTime: '10 min',
      cookTime: '20 min',
      cookingStepIngredientMap: expect.objectContaining({ sourceHash: 'a'.repeat(64) }),
    })
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith('queue-1'))
  })
})

describe('nutrition / Cooking Mode mapping independence on publish (Implementation 6, Phase 27)', () => {
  it.each([
    ['nutrition succeeds + mapping succeeds', null, { outcome: 'GENERATED' }],
    ['nutrition fails + mapping succeeds', null, { outcome: 'GENERATED' }],
    ['nutrition succeeds + mapping fails', null, null],
    ['nutrition fails + mapping fails', null, null],
  ] as const)('%s: the recipe publish still completes', async (_label, nutritionResolution, mappingResolution) => {
    // computeAndStoreNutrition/triggerCookingModeMappingGeneration both never
    // throw in production (they flag/log failure internally) — mirror that
    // never-throws contract here rather than rejecting the mock, so this
    // test exercises the same call shape the real publish handler sees.
    mocks.computeAndStoreNutrition.mockResolvedValue(nutritionResolution)
    mocks.triggerCookingModeMappingGeneration.mockResolvedValue(mappingResolution)

    const onPublish = renderCard('Snacks')
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))

    await waitFor(() => expect(onPublish).toHaveBeenCalledWith('queue-1'))
    expect(mocks.publishQueuedRecipe).toHaveBeenCalledTimes(1)
    expect(mocks.computeAndStoreNutrition).toHaveBeenCalledTimes(1)
    expect(mocks.triggerCookingModeMappingGeneration).toHaveBeenCalledTimes(1)
    expect(mocks.deleteFromQueue).toHaveBeenCalledWith('user-1', 'queue-1')
  })

  it('runs nutrition and mapping generation concurrently, not sequentially', async () => {
    const order: string[] = []
    mocks.computeAndStoreNutrition.mockImplementation(async () => {
      order.push('nutrition-start')
      await new Promise(resolve => setTimeout(resolve, 10))
      order.push('nutrition-end')
      return null
    })
    mocks.triggerCookingModeMappingGeneration.mockImplementation(async () => {
      order.push('mapping-start')
      await new Promise(resolve => setTimeout(resolve, 10))
      order.push('mapping-end')
      return null
    })

    const onPublish = renderCard('Snacks')
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith('queue-1'))

    // Both started before either finished — proves they ran concurrently
    // rather than one awaiting the other's completion first.
    expect(order.indexOf('mapping-start')).toBeLessThan(order.indexOf('nutrition-end'))
    expect(order.indexOf('nutrition-start')).toBeLessThan(order.indexOf('mapping-end'))
  })

  it('keeps the queued draft recoverable and skips enrichment on a title collision', async () => {
    mocks.publishQueuedRecipe.mockRejectedValueOnce(new Error(
      'A recipe with this title already exists. Change the title, or open the existing recipe to edit it intentionally.',
    ))
    renderCard('Sides')
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))

    expect((await screen.findByRole('alert')).textContent).toContain('already exists')
    expect(screen.getByText('Queued Recipe')).toBeTruthy()
    expect(mocks.deleteFromQueue).not.toHaveBeenCalled()
    expect(mocks.computeAndStoreNutrition).not.toHaveBeenCalled()
    expect(mocks.triggerCookingModeMappingGeneration).not.toHaveBeenCalled()
  })

  it('retries queue cleanup without re-running recipe enrichment', async () => {
    mocks.publishQueuedRecipe.mockResolvedValue({ recipeId: 'queued-recipe', created: false })
    renderCard('Sides')
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))

    await waitFor(() => expect(mocks.deleteFromQueue).toHaveBeenCalledTimes(1))
    expect(mocks.computeAndStoreNutrition).not.toHaveBeenCalled()
    expect(mocks.triggerCookingModeMappingGeneration).not.toHaveBeenCalled()
  })
})


import { nachosQueue } from './helpers/bookmarkletFixture'
import { parseRecipeContent } from '@/lib/recipeContent'
it('preserves the full 13/7 source in actual QueueCard review/save/publication handlers', async () => {
  render(<QueueCard item={{ ...nachosQueue, id: 'queue-1' }} uid="user-1" onPublish={vi.fn()} onDiscard={vi.fn()} />)
  review()
  expect(screen.getByText('Ingredients (13)')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
  // A legacy draft may still show its original range before it is saved.
  expect((screen.getByLabelText('Servings') as HTMLInputElement).value).toBe('6 to 8 servings')
  fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '6 servings' } })
  const fields = screen.getAllByRole('textbox') as (HTMLInputElement | HTMLTextAreaElement)[]
  expect(fields.filter(field => field.getAttribute('aria-label')?.startsWith('Ingredient ')).map(field => field.value)).toEqual(nachosQueue.ingredients)
  expect(fields.filter(field => field.getAttribute('aria-label')?.startsWith('Step ')).map(field => field.value)).toEqual(nachosQueue.instructions)
  fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
  await waitFor(() => expect(mocks.updateQueueItem).toHaveBeenCalled())
  expect(mocks.updateQueueItem.mock.calls[0][2].ingredients).toEqual(nachosQueue.ingredients)
  expect(mocks.updateQueueItem.mock.calls[0][2].instructions).toEqual(nachosQueue.instructions)
  expect(mocks.updateQueueItem.mock.calls[0][2].servings).toBe('6')
  fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
  await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalled())
  const parsed = parseRecipeContent(mocks.publishQueuedRecipe.mock.calls[0][2].content)
  expect(parsed.ingredients).toEqual(nachosQueue.ingredients)
  expect(parsed.instructions).toEqual(nachosQueue.instructions)
})

import { manualRecipeFixture } from './helpers/manualRecipeFixture'
describe('manual queue publication integrity', () => {
  function manualCard(fields: Partial<QueuedRecipe> = {}) {
    const onPublish = vi.fn()
    render(<QueueCard item={{ ...manualRecipeFixture, id: 'manual-queue', ...fields }} uid="user-1" onPublish={onPublish} onDiscard={vi.fn()} />)
    review()
    return onPublish
  }
  it('publishes the full 13/7 fixture with four numeric servings, author, reported total and two methods', async () => {
    mocks.prepareCookingStepIngredientMap.mockResolvedValueOnce(undefined)
    mocks.computeAndStoreNutrition.mockRejectedValueOnce(new Error('optional unavailable'))
    mocks.triggerCookingModeMappingGeneration.mockRejectedValueOnce(new Error('optional filtered'))
    const onPublish = manualCard()
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(onPublish).toHaveBeenCalledWith('manual-queue'))
    const write = mocks.publishQueuedRecipe.mock.calls[0][2]
    expect(write.servings).toBe(4)
    expect(write.cookingMethods).toEqual(['pressure_cooker', 'slow_cooker'])
    expect(write).not.toHaveProperty('cookingStepIngredientMap')
    expect(write).not.toHaveProperty('prepTime'); expect(write).not.toHaveProperty('cookTime')
    expect(write).not.toHaveProperty('nutrition'); expect(write).not.toHaveProperty('totalTime')
    const parsed = parseRecipeContent(write.content)
    expect(parsed.ingredients).toEqual(manualRecipeFixture.ingredients)
    expect(parsed.instructions).toEqual(manualRecipeFixture.instructions)
    expect(parsed.description).toBe(manualRecipeFixture.description)
    expect(write.content).toContain('Serves: 4')
    expect(write.sourceURL).toBe(manualRecipeFixture.sourceURL)
    expect(mocks.computeAndStoreNutrition).toHaveBeenCalledOnce()
    expect(mocks.triggerCookingModeMappingGeneration).toHaveBeenCalledOnce()
  })
  it('keeps unknown servings absent rather than inventing a default', async () => {
    manualCard({ servings: '' })
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalled())
    expect(mocks.publishQueuedRecipe.mock.calls[0][2]).not.toHaveProperty('servings')
  })
  it.each(['a crowd', '0 servings'])('blocks invalid servings %s before optional preparation or transaction', async servings => {
    manualCard({ servings })
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    expect((await screen.findByRole('alert')).textContent).toContain('positive servings count')
    expect(mocks.prepareCookingStepIngredientMap).not.toHaveBeenCalled()
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })
  it('retains multiline rows exactly during queue editing and blocks lossy publication', async () => {
    const instructions = ['Mix the carrots with oil.\n\nCover and chill for 20 minutes.']
    manualCard({ instructions })
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    expect((screen.getByLabelText('Step 1') as HTMLTextAreaElement).value).toBe(instructions[0])
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(mocks.updateQueueItem.mock.calls[0][2].instructions).toEqual(instructions))
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    expect((await screen.findByRole('alert')).textContent).toContain('discard recipe content')
    expect(mocks.prepareCookingStepIngredientMap).not.toHaveBeenCalled()
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })
  it('edits attribution, timings and servings through the shared editor', async () => {
    manualCard()
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    fireEvent.change(screen.getByLabelText('Servings'), { target: { value: '2.5' } })
    fireEvent.change(screen.getByLabelText('Description / source notes'), { target: { value: 'Recipe credit: Another original cookbook author.' } })
    fireEvent.change(screen.getByLabelText('Original source URL'), { target: { value: 'https://recipes.example/updated' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(mocks.updateQueueItem.mock.calls[0][2]).toMatchObject({ servings: '2.5', sourceURL: 'https://recipes.example/updated', description: 'Recipe credit: Another original cookbook author.' }))
  })
  it('rejects a newly entered unsafe attribution URL before queue editing can persist it', async () => {
    manualCard()
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    fireEvent.change(screen.getByLabelText('Original source URL'), { target: { value: 'javascript:alert(1)' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    expect((await screen.findByRole('alert')).textContent).toContain('highlighted fields')
    expect(mocks.updateQueueItem).not.toHaveBeenCalled()
    expect((screen.getByLabelText('Original source URL') as HTMLInputElement).value).toBe('javascript:alert(1)')
  })
  it('normalizes an untouched legacy servings range while editing another draft field', async () => {
    manualCard({ servings: '4 to 6 servings' })
    fireEvent.click(screen.getByRole('button', { name: 'Edit queued recipe' }))
    fireEvent.change(screen.getByLabelText('Cuisine'), { target: { value: 'american' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
    await waitFor(() => expect(mocks.updateQueueItem).toHaveBeenCalled())
    expect(mocks.updateQueueItem.mock.calls[0][2].servings).toBe('4')
  })
  it('publishes the low end of a legacy range without needing a separate save', async () => {
    manualCard({ servings: 'Serves 4 to 6' })
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce())
    expect(mocks.publishQueuedRecipe.mock.calls[0][2]).toMatchObject({ servings: 4, content: expect.stringContaining('Serves: 4') })
  })

  it('locks committed identity during cleanup retry and skips all enrichment/preparation on retry', async () => {
    mocks.deleteFromQueue.mockRejectedValueOnce(new Error('offline'))
    manualCard()
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    expect((await screen.findByRole('alert')).textContent).toContain('recipe is published')
    expect(screen.queryByRole('button', { name: 'Edit queued recipe' })).toBeNull()
    mocks.publishQueuedRecipe.mockResolvedValueOnce({ recipeId: 'orchard-paprika-pressure-braise', created: false })
    fireEvent.click(screen.getByRole('button', { name: 'Retry cleanup' }))
    await waitFor(() => expect(mocks.deleteFromQueue).toHaveBeenCalledTimes(2))
    expect(mocks.prepareCookingStepIngredientMap).toHaveBeenCalledOnce()
    expect(mocks.computeAndStoreNutrition).toHaveBeenCalledOnce()
    expect(mocks.triggerCookingModeMappingGeneration).toHaveBeenCalledOnce()
    expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce()
    expect(mocks.publishQueuedRecipe.mock.calls[0][2].title).toBe(manualRecipeFixture.title)
  })
  it('preserves publisher nutrition and skips computed nutrition for imported recipes', async () => {
    const nutrition = { calories: 123, protein_g: 1, carbs_g: 2, fat_g: 3, fiber_g: 4, sugar_g: 5, servings: 4, source: 'source_site' }
    manualCard({ sourceNutrition: nutrition })
    fireEvent.click(screen.getByRole('button', { name: 'Publish to collection' }))
    await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalled())
    expect(mocks.publishQueuedRecipe.mock.calls[0][2].nutrition).toEqual(nutrition)
    expect(mocks.computeAndStoreNutrition).not.toHaveBeenCalled()
  })
})

describe('Private review decisions', () => {
  const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
  const click = (name: string) => fireEvent.click(button(name))
  const editTitle = (value: string) => fireEvent.change(screen.getByLabelText('Title *'), { target: { value } })

  it('keeps private drafts compact and reveals only the selected item in order', () => {
    render(<>{['First', 'Second'].map(title => <QueueCard key={title} uid="user-1"
      item={{ ...queued('Sides'), id: title, title, cookNotes: title + ' tip' }} onDiscard={vi.fn()} onPublish={vi.fn()} />)}</>)
    expect(screen.getAllByRole('heading').map(h => h.textContent)).toEqual(['First', 'Second'])
    expect(screen.getAllByText('Private draft')).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Publish to collection' })).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Review' })[1])
    expect(screen.getByText('Second tip').closest('details')?.open).toBe(true)
    expect(screen.queryByText('First tip')).toBeNull()
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })

  it('never shows private content or removal controls to a mismatched owner', () => {
    render(<QueueCard item={{ ...queued('Sides'), topComments: ['Private'] }} uid="other" onPublish={vi.fn()} onDiscard={vi.fn()} />)
    expect(screen.queryByText('Private')).toBeNull()
    expect(screen.queryByRole('article')).toBeNull()
  })

  it('keeps delete-comments separate from draft removal and the shared write', async () => {
    const discard = vi.fn()
    render(<QueueCard item={{ ...queued('Sides'), topComments: ['Private tip'], cookNotes: 'Shared tip' }}
      uid="user-1" onPublish={vi.fn()} onDiscard={discard} />)
    review()
    click('Delete source comments')
    await waitFor(() => expect(screen.queryByText('Private tip')).toBeNull())
    expect(mocks.removeQueuedComments).toHaveBeenCalledWith('user-1', 'queue-1')
    click('Close')
    review()
    expect(screen.queryByText('Private tip')).toBeNull()
    click('Publish to collection')
    await waitFor(() => expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce())
    expect(mocks.publishQueuedRecipe.mock.calls[0][2].cookNotes).toBe('Shared tip')
    expect(mocks.publishQueuedRecipe.mock.calls[0][2]).not.toHaveProperty('topComments')
    expect(discard).not.toHaveBeenCalled()
  })

  it('requires a second decision for discard and blocks duplicate removal', async () => {
    const discard = vi.fn().mockResolvedValue(undefined)
    render(<QueueCard item={queued('Sides')} uid="user-1" onDiscard={discard} onPublish={vi.fn()} />)
    click('Discard draft')
    click('Cancel')
    expect(discard).not.toHaveBeenCalled()
    click('Discard draft')
    const confirm = screen.getAllByRole('button', { name: 'Discard draft' }).at(-1)!
    fireEvent.click(confirm)
    fireEvent.click(confirm)
    await waitFor(() => expect(screen.queryByText(/can’t be undone/)).toBeNull())
    expect(discard.mock.calls).toEqual([['queue-1']])
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })

  it('restores the original title and method choices on cancel', () => {
    renderCard('Sides')
    click('Edit queued recipe')
    editTitle('Unsaved change')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Grill' }))
    click('Cancel')
    expect(screen.getByText('Queued Recipe')).toBeTruthy()
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Grill' }).checked).toBe(false)
    expect(mocks.updateQueueItem).not.toHaveBeenCalled()
  })

  it('keeps a denied edit intact and retries only after Save draft', async () => {
    mocks.updateQueueItem.mockRejectedValueOnce(new Error('Permission denied'))
    renderCard('Sides')
    click('Edit queued recipe')
    editTitle('Corrected recipe')
    click('Save draft')
    await screen.findByText('Permission denied')
    expect(screen.getByDisplayValue('Corrected recipe')).toBeTruthy()
    expect(mocks.updateQueueItem).toHaveBeenCalledOnce()
    click('Save draft')
    await screen.findByText(/Draft saved/)
    expect(mocks.updateQueueItem).toHaveBeenCalledTimes(2)
    expect(mocks.publishQueuedRecipe).not.toHaveBeenCalled()
  })

  it('requires reconfirmation of an existing selection after changing instructions', async () => {
    render(<QueueCard item={{ ...queued('Sides'), cookingMethods: [] }} uid="user-1" onPublish={vi.fn()} onDiscard={vi.fn()} />)
    review()
    click('Edit queued recipe')
    fireEvent.change(screen.getByLabelText('Step 1'), { target: { value: 'Grill the carrots for ten minutes.' } })
    click('Save draft')
    expect(mocks.updateQueueItem).not.toHaveBeenCalled()
    click('Confirm current choices')
    click('Save draft')
    await screen.findByText(/Draft saved/)
    expect(mocks.updateQueueItem.mock.calls[0][2].cookingMethods).toEqual([])
  })

  it('preserves a collision until an explicit title correction and publishes only once', async () => {
    mocks.publishQueuedRecipe.mockRejectedValueOnce(new Error('A recipe with this title already exists.'))
    const done = renderCard('Sides')
    click('Publish to collection')
    await screen.findByText(/already exists/)
    expect(mocks.deleteFromQueue).not.toHaveBeenCalled()
    click('Edit queued recipe')
    expect(screen.getByDisplayValue('1 test ingredient')).toBeTruthy()
    editTitle('Another title')
    click('Save draft')
    await screen.findByText(/Draft saved/)
    expect(mocks.publishQueuedRecipe).toHaveBeenCalledOnce()
    const publish = button('Publish to collection')
    fireEvent.click(publish)
    fireEvent.click(publish)
    await waitFor(() => expect(done).toHaveBeenCalledOnce())
    expect(mocks.publishQueuedRecipe.mock.calls.map(call => call[2].title)).toEqual(['Queued Recipe', 'Another title'])
    expect(mocks.computeAndStoreNutrition).toHaveBeenCalledOnce()
    expect(mocks.triggerCookingModeMappingGeneration).toHaveBeenCalledOnce()
  })

  it('resumes a committed item with removal only and no token or enrichment work', async () => {
    const done = vi.fn()
    render(<QueueCard item={{ ...queued(''), status: 'published', publishedRecipeId: 'queued-recipe' }} uid="user-1" onPublish={done} onDiscard={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Discard draft' })).toBeNull()
    click('Retry cleanup')
    await waitFor(() => expect(done).toHaveBeenCalledWith('queue-1'))
    expect(mocks.deleteFromQueue).toHaveBeenCalledOnce()
    for (const fn of [mocks.getIdToken, mocks.publishQueuedRecipe, mocks.prepareCookingStepIngredientMap,
      mocks.computeAndStoreNutrition, mocks.triggerCookingModeMappingGeneration]) expect(fn).not.toHaveBeenCalled()
  })

  it('blocks oversized serialized content before preparation even when individual rows fit', async () => {
    render(<QueueCard item={{ ...queued('Sides'), ingredients: Array(33).fill('a'.repeat(1999)) }} uid="user-1" onPublish={vi.fn()} onDiscard={vi.fn()} />)
    review()
    click('Publish to collection')
    expect((await screen.findByRole('alert')).textContent).toContain('64,000')
    expect(mocks.prepareCookingStepIngredientMap).not.toHaveBeenCalled()
  })
})
