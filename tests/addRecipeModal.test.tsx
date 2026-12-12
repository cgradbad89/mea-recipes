// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'

const mocks = vi.hoisted(() => ({
  addToQueue: vi.fn(),
  push: vi.fn(),
  getIdToken: vi.fn(),
  uid: 'user-1' as string | undefined,
}))

vi.mock('@/lib/queue', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/queue')>(), addToQueue: mocks.addToQueue }))
vi.mock('@/lib/AuthContext', () => ({
  useAuth: () => ({ user: mocks.uid ? { uid: mocks.uid, getIdToken: mocks.getIdToken } : null }),
}))
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }))

import AddRecipeModal from '@/components/AddRecipeModal'

function aiResult(category: unknown) {
  return {
    title: 'Test Recipe',
    cuisine: 'test',
    category,
    imageURL: '',
    description: '',
    servings: '4',
    prepTime: '',
    cookTime: '',
    ingredients: ['1 test ingredient'],
    instructions: ['Cook it.'],
  }
}

async function openPreview(category: unknown, fields: Record<string, unknown> = {}) {
  vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ ...aiResult(category), ...fields })))
  render(<AddRecipeModal onClose={vi.fn()} />)
  fireEvent.change(screen.getByPlaceholderText('https://www.seriouseats.com/recipes/...'), {
    target: { value: 'https://recipes.example/test' },
  })
  fireEvent.click(screen.getByRole('button', { name: 'Fetch & Parse Recipe' }))
  await screen.findByText('Review & Edit')
  return screen.getByRole('combobox') as HTMLSelectElement
}

beforeEach(() => {
  mocks.uid = 'user-1'
  vi.stubGlobal('fetch', vi.fn())
  mocks.getIdToken.mockReset().mockResolvedValue('token')
  mocks.addToQueue.mockReset().mockResolvedValue('queue-1')
  mocks.push.mockReset()
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('AddRecipeModal category review', () => {
  it('gives a first-time signed-out visitor a way to start', () => {
    mocks.uid = undefined
    render(<AddRecipeModal onClose={vi.fn()} />)
    expect(screen.getByRole('alert').textContent).toContain('Close this dialog to sign in')
    expect(screen.getByRole('alert').textContent).not.toContain('original account')
  })

  it('moves focus into the dialog and dismisses with Escape', () => {
    const onClose = vi.fn()
    render(<AddRecipeModal onClose={onClose} />)
    expect(screen.getByRole('dialog', { name: 'Add Recipe' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close add recipe' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledOnce()
  })

  it('keeps missing or invalid AI categories unresolved instead of defaulting to Chicken', async () => {
    const select = await openPreview('Chicken')

    expect(select.value).toBe('')
    expect(select.selectedOptions[0]?.textContent).toBe('Select category')
    expect(select.value).not.toBe('Chicken & Poultry')
  })

  it('uses the exact canonical choices', async () => {
    const select = await openPreview('')

    expect(Array.from(select.options).map(option => option.value)).toEqual([
      '',
      ...RECIPE_CATEGORIES,
    ])
  })

  it('stages an intentional canonical selection without inventing a default', async () => {
    const select = await openPreview('')
    fireEvent.change(select, { target: { value: 'Sides' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))

    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledTimes(1))
    expect(mocks.addToQueue.mock.calls[0][1]).toMatchObject({ category: 'Sides' })
  })

  it('stages the publisher nutrition returned by URL ingestion', async () => {
    const macros = { calories: 120, protein_g: 8, carbs_g: 18, fat_g: 4, fiber_g: 2, sugar_g: 3 }
    const sourceNutrition = {
      ...macros, servings: 4, source: 'source_site', confidence: 'high',
      total: { calories: 480, protein_g: 32, carbs_g: 72, fat_g: 16, fiber_g: 8, sugar_g: 12 },
    }
    await openPreview('Sides', { sourceNutrition })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledWith('user-1', expect.objectContaining({ sourceNutrition })))
  })

  it('stages new suggestions after editing instructions without confirming them', async () => {
    await openPreview('Sides', { instructions: ['Air fry for 10 minutes.'] })
    fireEvent.change(screen.getByPlaceholderText('Step 1'), { target: { value: 'Grill the vegetables until tender.' } })
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Grill' }).checked).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledOnce())
    const staged = mocks.addToQueue.mock.calls[0][1]
    expect(staged.suggestedCookingMethods).toEqual([{ method: 'grill', stepIndex: 0 }])
    expect(staged).not.toHaveProperty('cookingMethods')
  })

  it('preserves a manual empty set through an instruction edit', async () => {
    await openPreview('Sides', { instructions: ['Air fry for 10 minutes.'] })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Air Fryer' }))
    fireEvent.change(screen.getByPlaceholderText('Step 1'), { target: { value: 'Grill the vegetables until tender.' } })
    expect(screen.getByRole('status').textContent).toContain('Instructions changed')
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledWith('user-1', expect.objectContaining({
      cookingMethods: [], suggestedCookingMethods: [{ method: 'grill', stepIndex: 0 }],
    })))
  })
})

async function manual() {
  const onClose = vi.fn()
  const view = render(<AddRecipeModal onClose={onClose} />)
  fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
  return { ...view, onClose }
}
function fillManual() {
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Title *'), { target: { value: 'Synthetic Manual Supper' } })
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 1'), { target: { value: '1 cup carrots' } })
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Step 1'), { target: { value: 'Pressure cook the carrots for 8 minutes.' } })
}

describe('manual recipe authoring through the existing review queue', () => {
  it('opens a blank manual form without AI, nutrition, source or defaults', async () => {
    await manual()
    expect(screen.getByText('Create a recipe')).toBeTruthy()
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Title *') as HTMLInputElement).value).toBe('')
    expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('')
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Servings') as HTMLInputElement).value).toBe('')
    expect(fetch).not.toHaveBeenCalled()
  })
  it('saves one pending input through addToQueue with zero AI calls', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    expect(mocks.addToQueue).toHaveBeenCalledOnce()
    expect(mocks.addToQueue.mock.calls[0]).toEqual(['user-1', expect.objectContaining({ ingredients: ['1 cup carrots'], instructions: ['Pressure cook the carrots for 8 minutes.'], category: '' })])
    expect(mocks.addToQueue.mock.calls[0][1]).not.toHaveProperty('sourceNutrition')
    expect(fetch).not.toHaveBeenCalled()
    expect(mocks.push).not.toHaveBeenCalled()
  })
  it('preserves timing, numeric servings text and author attribution in existing fields', async () => {
    await manual(); fillManual()
    for (const [label, value] of [['Servings', '4'], ['Prep time', '0 min'], ['Cook time', '35 min'], ['Original source URL', 'https://recipes.example/author'], ['Description / source notes', 'Recipe credit: Jo Lane, Family Notebook, page 18. Reported total: 75 minutes.']]) fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText(label), { target: { value } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    expect(mocks.addToQueue.mock.calls[0][1]).toMatchObject({ servings: '4', prepTime: '0 min', cookTime: '35 min', sourceURL: 'https://recipes.example/author', description: expect.stringContaining('Jo Lane') })
    expect(fetch).not.toHaveBeenCalled()
  })
  it('shows required errors and focuses the summary without dropping input', async () => {
    await manual()
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Cuisine'), { target: { value: 'american' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    const summary = await screen.findByRole('alert')
    expect(summary.textContent).toContain('title')
    expect(document.activeElement).toBe(summary)
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Cuisine') as HTMLInputElement).value).toBe('american')
    expect(mocks.addToQueue).not.toHaveBeenCalled()
  })
  it('adds/removes rows and restores an occupied row with immediate Undo', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Add ingredient' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 2'), { target: { value: '½ tsp salt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove ingredient 1' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 1') as HTMLInputElement).value).toBe('½ tsp salt')
    fireEvent.click(screen.getByRole('button', { name: 'Undo removal' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 1') as HTMLInputElement).value).toBe('1 cup carrots')
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Step 2'), { target: { value: 'Serve the carrots warm.' } })
    fireEvent.click(screen.getByRole('button', { name: 'Remove step 1' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Step 1') as HTMLTextAreaElement).value).toBe('Serve the carrots warm.')
  })
  it('previews bulk ingredients, cancels without changes and appends only after confirmation', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Paste ingredient lines…' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Paste ingredient lines'), { target: { value: '• Salt\r\n\r\n• Salt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Cancel paste' }))
    expect(within(screen.getByRole('tabpanel')).queryByLabelText('Ingredient 2')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Paste ingredient lines…' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Paste ingredient lines'), { target: { value: '• Salt\n\n• Salt' } })
    fireEvent.click(screen.getByRole('button', { name: 'Append ingredient rows' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 2') as HTMLInputElement).value).toBe('• Salt')
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 3') as HTMLInputElement).value).toBe('• Salt')
    fireEvent.click(screen.getByRole('button', { name: 'Undo appended ingredients' }))
    expect(within(screen.getByRole('tabpanel')).queryByLabelText('Ingredient 2')).toBeNull()
  })
  it('retains manual rows and method choices when switching entry methods', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Confirm current choices' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Paste Text' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Title *') as HTMLInputElement).value).toBe('Synthetic Manual Supper')
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Instant Pot / Pressure Cooker' }).checked).toBe(true)
    expect(fetch).not.toHaveBeenCalled()
  })
  it('keeps imported content and nutrition out of a newly initialized manual draft', async () => {
    await openPreview('Sides', { sourceNutrition: { calories: 123 }, sourceURL: 'https://recipes.example/import', description: 'Imported source notes' })
    fireEvent.click(screen.getByRole('checkbox', { name: 'Grill' }))
    fireEvent.click(screen.getByRole('tab', { name: 'Manual' }))
    fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    const payload = mocks.addToQueue.mock.calls[0][1]
    expect(payload.sourceURL).toBe(''); expect(payload.description).toBe('')
    expect(payload).not.toHaveProperty('sourceNutrition')
    expect(payload).not.toHaveProperty('cookingMethods')
    expect(fetch).toHaveBeenCalledOnce()
  })
  it('confirms an explicit empty selection and flags it for review after instruction edits', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('checkbox', { name: 'Instant Pot / Pressure Cooker' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Step 1'), { target: { value: 'Slow cook the carrots on low for 4 hours.' } })
    expect(screen.getByRole('status').textContent).toContain('Instructions changed')
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    expect(mocks.addToQueue.mock.calls[0][1].cookingMethods).toEqual([])
  })
  it('retains the entire editor after failed queue save and retries only explicitly', async () => {
    mocks.addToQueue.mockRejectedValueOnce(new Error('secret server detail'))
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    expect((await screen.findByRole('alert')).textContent).toContain('Your entries are still here')
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Title *') as HTMLInputElement).value).toBe('Synthetic Manual Supper')
    expect(screen.getByRole('link', { name: 'Check queue' })).toBeTruthy()
    expect(mocks.addToQueue).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    expect(mocks.addToQueue).toHaveBeenCalledTimes(2)
  })
  it('blocks concurrent and post-success submissions', async () => {
    let resolve!: (id: string) => void
    mocks.addToQueue.mockImplementationOnce(() => new Promise<string>(done => { resolve = done }))
    await manual(); fillManual()
    const button = screen.getByRole('button', { name: 'Add to review queue' })
    fireEvent.click(button); fireEvent.click(button)
    expect(mocks.addToQueue).toHaveBeenCalledOnce()
    expect(screen.getByRole<HTMLButtonElement>('tab', { name: 'URL' }).disabled).toBe(true)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Close add recipe' }).disabled).toBe(true)
    resolve('queue-1'); await screen.findByText('Added to review queue')
    expect(screen.queryByRole('button', { name: 'Add to review queue' })).toBeNull()
  })
  it('pauses on auth loss and refuses to save a draft under a different UID', async () => {
    const view = await manual(); fillManual()
    mocks.uid = undefined; view.rerender(<AddRecipeModal onClose={view.onClose} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add to review queue' }).disabled).toBe(true)
    mocks.uid = 'different-user'; view.rerender(<AddRecipeModal onClose={view.onClose} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Add to review queue' }).disabled).toBe(true)
    expect(mocks.addToQueue).not.toHaveBeenCalled()
    mocks.uid = 'user-1'; view.rerender(<AddRecipeModal onClose={view.onClose} />)
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
  })
  it('protects dirty Escape and start-over with Keep editing focused', async () => {
    const { onClose } = await manual(); fillManual()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep editing' }))
    fireEvent.click(screen.getByRole('button', { name: 'Keep editing' }))
    expect(onClose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: 'Manual' }))
    fireEvent.click(screen.getByRole('button', { name: 'Start over' }))
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect((within(screen.getByRole('tabpanel')).getByLabelText('Title *') as HTMLInputElement).value).toBe('')
    expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Instant Pot / Pressure Cooker' }).checked).toBe(false)
  })
  it('offers Paste Text after a URL failure and keeps the original URL', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: 'Source unavailable' }), { status: 422 }))
    render(<AddRecipeModal onClose={vi.fn()} />)
    const url = 'https://recipes.example/beans'
    fireEvent.change(screen.getByLabelText('Recipe URL'), { target: { value: url } })
    fireEvent.click(screen.getByRole('button', { name: 'Fetch & Parse Recipe' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Use Paste Text' }))
    expect(screen.getByRole('tab', { name: 'Paste Text' }).getAttribute('aria-selected')).toBe('true')
    fireEvent.click(screen.getByRole('tab', { name: 'URL' }))
    expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Recipe URL' }).value).toBe(url)
  })
  it('preserves ordinary Paste Text ingestion without falling back to Manual on filtering', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: 'The AI provider blocked processing of this recipe. No recipe was imported.' }), { status: 422 }))
    render(<AddRecipeModal onClose={vi.fn()} />)
    fireEvent.click(screen.getByRole('tab', { name: 'Paste Text' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Recipe text'), { target: { value: 'Synthetic source evidence' } })
    fireEvent.click(screen.getByRole('button', { name: 'Parse Recipe Text' }))
    expect((await screen.findByRole('alert')).textContent).toContain('No recipe was imported')
    expect(fetch).toHaveBeenCalledWith('/api/ai-ingest', expect.objectContaining({ body: JSON.stringify({ text: 'Synthetic source evidence' }) }))
    expect(screen.getByRole('tab', { name: 'Manual' }).getAttribute('aria-selected')).toBe('false')
    expect(mocks.addToQueue).not.toHaveBeenCalled()
  })
  it('makes success navigation explicit and never publishes automatically', async () => {
    await manual(); fillManual()
    fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
    await screen.findByText('Added to review queue')
    expect(mocks.push).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Review queue' }))
    expect(mocks.push).toHaveBeenCalledWith('/queue')
    expect(fetch).not.toHaveBeenCalled()
  })
})

import { manualRecipeFixture } from './helpers/manualRecipeFixture'
it('stages the original 13/7 cookbook fixture from the actual manual form with no AI or invented timings', async () => {
  await manual()
  for (const [label, value] of [['Title *', manualRecipeFixture.title], ['Servings', '4'], ['Description / source notes', manualRecipeFixture.description], ['Original source URL', manualRecipeFixture.sourceURL]]) fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText(label), { target: { value } })
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Beef & Pork' } })
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Ingredient 1'), { target: { value: manualRecipeFixture.ingredients[0] } })
  fireEvent.click(screen.getByRole('button', { name: 'Paste ingredient lines…' }))
  fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText('Paste ingredient lines'), { target: { value: manualRecipeFixture.ingredients.slice(1).join('\n') } })
  fireEvent.click(screen.getByRole('button', { name: 'Append ingredient rows' }))
  for (let i = 0; i < manualRecipeFixture.instructions.length; i++) {
    if (i) fireEvent.click(screen.getByRole('button', { name: 'Add step' }))
    fireEvent.change(within(screen.getByRole('tabpanel')).getByLabelText(`Step ${i + 1}`), { target: { value: manualRecipeFixture.instructions[i] } })
  }
  fireEvent.click(screen.getByRole('button', { name: 'Confirm current choices' }))
  expect(screen.getByRole<HTMLInputElement>('checkbox', { name: 'Grill' }).checked).toBe(false)
  fireEvent.click(screen.getByRole('button', { name: 'Add to review queue' }))
  await screen.findByText('Added to review queue')
  expect(mocks.addToQueue.mock.calls[0][1]).toMatchObject({ ingredients: manualRecipeFixture.ingredients, instructions: manualRecipeFixture.instructions, cookingMethods: ['pressure_cooker', 'slow_cooker'], servings: '4', prepTime: '', cookTime: '', description: manualRecipeFixture.description })
  expect(fetch).not.toHaveBeenCalled()
})
