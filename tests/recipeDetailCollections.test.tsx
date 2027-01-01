// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest'
import { act, waitFor, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { getRecipeById } from '@/lib/recipes'

import type { RecipeMeta } from '@/lib/userdata'
import type { Recipe } from '@/types/recipe'

const mocks = vi.hoisted(() => ({
  back: vi.fn(), refresh: vi.fn().mockResolvedValue(undefined), save: vi.fn().mockResolvedValue(undefined), grocery: vi.fn(), remove: vi.fn(), role: vi.fn(), signIn: vi.fn(),
  favorite: vi.fn(), wanted: vi.fn(),
  user: null as { uid: string; getIdToken?: () => Promise<string>; getIdTokenResult: () => Promise<{ claims: Record<string, unknown> }> } | null,
  metas: {} as Record<string, RecipeMeta>,
  recipe: { id: 'sample', recipeID: 'sample', title: 'Sample Recipe', content: 'INGREDIENTS\nSalt\n\nINSTRUCTIONS\nStep 1\nStir in the salt until dissolved.', category: 'Sides', cuisine: 'american', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '' },
}))
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'sample' }), useRouter: () => ({ back: mocks.back, push: vi.fn() }) }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, signIn: mocks.signIn }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  metas: mocks.metas, metasError: null, favoritesError: null, toggleFavorite: mocks.favorite,
  isFavorite: () => false, toggleWantToTry: mocks.wanted, isWantToTry: () => false,
  refetchMetas: mocks.refresh, refetchFavorites: vi.fn(), refetchRecipes: vi.fn(), refetchCookingHistory: vi.fn(),
}) }))
vi.mock('@/lib/recipes', async importOriginal => ({ ...await importOriginal<typeof import('@/lib/recipes')>(), deleteRecipe: mocks.remove, setRecipeDefaultRole: mocks.role, getRecipeById: vi.fn().mockResolvedValue(mocks.recipe) }))
vi.mock('@/lib/userdata', async importOriginal => ({
  ...await importOriginal<typeof import('@/lib/userdata')>(),
  saveRecipeMeta: mocks.save, addRecipeIngredientsToGrocery: mocks.grocery,
}))
vi.mock('@/components/RecipeImage', () => ({ default: () => null }))
import RecipeDetailPage from '@/app/recipes/[id]/page'

afterEach(() => { cleanup(); mocks.user = null; mocks.metas = {}; vi.unstubAllGlobals(); vi.clearAllMocks() })

it('shows the light missing-recipe screen and retries the same recipe', async () => {
  vi.mocked(getRecipeById).mockResolvedValueOnce(null)
  render(<RecipeDetailPage />)
  const title = await screen.findByRole('heading', { name: 'Recipe not found' })
  expect(title.closest('.warm-page')).toBeTruthy()
  fireEvent.click(screen.getByRole('button', { name: 'Go back' }))
  expect(mocks.back).toHaveBeenCalledOnce()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByRole('heading', { name: 'Sample Recipe' })
  expect(getRecipeById).toHaveBeenCalledTimes(2)
})

it('keeps the two icon-only collection actions adjacent and independent', async () => {
  render(<RecipeDetailPage />)
  const favorite = await screen.findByRole('button', { name: 'Add to favorites' })
  const wanted = screen.getByRole('button', { name: 'Add to Want to Try' })
  expect(favorite.nextElementSibling).toBe(wanted)
  expect(wanted.textContent).toBe('')
  expect(wanted.getAttribute('aria-pressed')).toBe('false')
  fireEvent.click(wanted)
  expect(mocks.wanted).toHaveBeenCalledWith('sample')
  expect(mocks.favorite).not.toHaveBeenCalled()
  fireEvent.click(favorite)
  expect(mocks.favorite).toHaveBeenCalledWith('sample')
  expect(mocks.wanted).toHaveBeenCalledTimes(1)
})

it('renders Cook Notes as text directly after Instructions', async () => {
  const cookNotes = 'Keep it warm.\n\n• Use <strong>literal text</strong>.'
  mocks.user = { uid: 'synthetic-user', getIdTokenResult: async () => ({ claims: {} }) }
  mocks.metas = { sample: { note: 'A private reminder.' } }
  vi.mocked(getRecipeById).mockResolvedValueOnce({ ...mocks.recipe, cookNotes })
  render(<RecipeDetailPage />)
  const instructions = (await screen.findByRole('heading', { name: 'Instructions' })).closest('section')
  const notes = screen.getByRole('region', { name: 'Cook Notes' })
  expect(instructions?.compareDocumentPosition(notes)! & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(instructions?.textContent).not.toContain('Keep it warm.')
  expect(notes.querySelector('p')?.textContent).toBe(cookNotes)
  expect(notes.querySelector('strong')).toBeNull()
  expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Recipe notes' }).value).toBe('A private reminder.')
  fireEvent.click(screen.getByRole('button', { name: 'Start cooking' }))
  const closeCookingMode = await screen.findByRole('button', { name: 'Close cooking mode' })
  const cookingMode = within(closeCookingMode.closest<HTMLElement>('.cooking-mode')!)
  expect(cookingMode.getByText('Stir in the salt until dissolved.')).toBeTruthy()
  expect(cookingMode.queryByText(/Keep it warm|A private reminder/)).toBeNull()
})

it.each([undefined, '', ' \n '])('hides Cook Notes for %j', async cookNotes => {
  vi.mocked(getRecipeById).mockResolvedValueOnce({ ...mocks.recipe, cookNotes })
  render(<RecipeDetailPage />)
  await screen.findByRole('heading', { name: 'Instructions' })
  expect(screen.queryByRole('region', { name: 'Cook Notes' })).toBeNull()
})

it('asks only on explicit input and carries recipe context through a follow-up', async () => {
  mocks.user = { uid: 'cook', getIdToken: async () => 'fixture', getIdTokenResult: async () => ({ claims: {} }) }
  const request = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reply: 'Try herbs.' }) })
  vi.stubGlobal('fetch', request)
  try {
    render(<RecipeDetailPage />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Ask AI' }))[0])
    const ask = await screen.findByLabelText('Ask the recipe assistant')
    expect(request).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Make it healthier'))
    await screen.findByText('Try herbs.')
    fireEvent.change(ask, { target: { value: 'How much?' } })
    fireEvent.keyDown(ask, { key: 'Enter' })
    await screen.findAllByText('How much?')
    expect(request).toHaveBeenCalledTimes(2)
    const [url, options] = request.mock.calls[1]
    expect(url).toBe('/api/recipe-assistant')
    expect(JSON.parse(options.body)).toMatchObject({
      recipe: { title: 'Sample Recipe' },
      messages: [{ role: 'user', content: 'Make it healthier' }, { role: 'assistant', content: 'Try herbs.' }, { role: 'user', content: 'How much?' }],
    })
  } finally { vi.unstubAllGlobals() }
})

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const user = (uid = 'cook', admin = false) => ({
  uid, getIdToken: async () => 'fixture', getIdTokenResult: async () => ({ claims: { admin } }),
})
const response = (reply = 'Use fresh herbs.') => ({ ok: true, json: async () => ({ reply }) })
const input = () => screen.getByLabelText<HTMLInputElement>('Ask the recipe assistant')
const change = (value: string) => fireEvent.change(input(), { target: { value } })
const open = (i = 0) => {
  const trigger = screen.getAllByRole('button', { name: 'Ask AI' })[i]
  fireEvent.click(trigger)
  return trigger
}
async function detail(recipe: Partial<Recipe> = {}, account: typeof mocks.user = user()) {
  mocks.user = account
  vi.mocked(getRecipeById).mockResolvedValueOnce({ ...mocks.recipe, ...recipe })
  const view = render(<RecipeDetailPage />)
  await screen.findByRole('heading', { level: 1 })
  return view
}
const lines = 'INGREDIENTS\nFor the sauce:\n1 1/2 cups water\n2 tbsp oil\n2 tbsp oil\nINSTRUCTIONS\nFor the sauce:\nMix the sauce thoroughly.'

it('keeps guests out of private actions and offers sign-in without sending', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  await detail({}, null)
  for (const name of ['Edit recipe', 'Delete recipe', 'Add to Plan', 'Save Notes', 'Add all to grocery']) {
    expect(screen.queryByRole('button', { name })).toBeNull()
  }
  open()
  fireEvent.click(button('Sign in with Google'))
  expect(mocks.signIn).toHaveBeenCalledOnce()
  expect(fetch).not.toHaveBeenCalled()
})

it('keeps deletion behind verified admin, confirmation and recoverable denial', async () => {
  mocks.remove.mockRejectedValueOnce(new Error('Denied'))
  await detail({}, user('owner', true))
  fireEvent.click(await screen.findByRole('button', { name: 'Delete recipe' }))
  expect(mocks.remove).not.toHaveBeenCalled()
  fireEvent.click(button('Yes'))
  expect(await screen.findByText('Denied')).toBeTruthy()
  expect(mocks.remove).toHaveBeenCalledWith('sample')
  fireEvent.click(button('No'))
  expect(button('Delete recipe')).toBeTruthy()
})

it('rolls back a denied shared role change without writing private fields', async () => {
  mocks.role.mockRejectedValueOnce(new Error('denied'))
  await detail({ defaultRole: 'main' })
  fireEvent.click(button('side'))
  await screen.findByText(/Couldn’t change the shared role/)
  expect(button('main').getAttribute('aria-pressed')).toBe('true')
  expect(mocks.save).not.toHaveBeenCalled()
})

it('requires explicit leave or save before routing away from a changed draft', async () => {
  await detail()
  fireEvent.change(screen.getByLabelText('Recipe notes'), { target: { value: 'draft' } })
  fireEvent.click(button('Back'))
  expect(mocks.back).not.toHaveBeenCalled()
  fireEvent.click(button('Leave anyway'))
  expect(mocks.back).toHaveBeenCalledOnce()
  expect(mocks.save).not.toHaveBeenCalled()
})

it('renders an unparsed recipe verbatim and keeps the source', async () => {
  await detail({ content: 'Original text\nNo structure', sourceURL: 'https://example.test/r' })
  expect(document.querySelector('pre')?.textContent).toBe('Original text\nNo structure')
  expect(screen.getByRole('link', { name: 'Source' }).getAttribute('href')).toBe('https://example.test/r')
  expect(screen.queryByRole('checkbox')).toBeNull()
})

it('keeps empty content distinct from a missing recipe', async () => {
  await detail({ content: '' })
  expect(screen.getByText('No recipe text available.')).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Start cooking' })).toBeNull()
})

it('retries a failed load and exposes Back for a missing recipe', async () => {
  vi.mocked(getRecipeById).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(null)
  render(<RecipeDetailPage />)
  expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true')
  fireEvent.click(await screen.findByRole('button', { name: 'Retry' }))
  await screen.findByText('Recipe not found')
  fireEvent.click(button('Go back'))
  expect(mocks.back).toHaveBeenCalledOnce()
})

it('shows known prep alone and uses complete private times after refresh', async () => {
  const view = await detail({ prepTime: '15 min' })
  expect(screen.getByText('Prep 15 min')).toBeTruthy()
  expect(screen.getByText('Time unavailable')).toBeTruthy()
  mocks.metas = { sample: { overrides: { cookTime: '5 min' } } }
  view.rerender(<RecipeDetailPage />)
  expect(screen.getByText('Total 20 min')).toBeTruthy()
})

it('does not number or check group headings, and distinguishes identical ingredient lines', async () => {
  const view = await detail({ content: lines })
  expect(screen.getAllByRole('heading', { name: 'For the sauce:' })).toHaveLength(2)
  expect(document.querySelectorAll('#recipe-instructions b')).toHaveLength(1)
  const checks = screen.getAllByRole<HTMLInputElement>('checkbox')
  expect(checks).toHaveLength(3)
  fireEvent.click(checks[1])
  expect(checks.map(box => box.checked)).toEqual([false, true, false])
  mocks.metas = { sample: { overrides: { content: lines.replace('oil', 'vinegar') } } }
  view.rerender(<RecipeDetailPage />)
  expect(screen.getAllByRole<HTMLInputElement>('checkbox').every(box => !box.checked)).toBe(true)
})

it('previews exact fractions from original amounts without changing grocery or using legacy servings', async () => {
  mocks.metas = { sample: { overrides: { servings: 8 } as RecipeMeta['overrides'] } }
  await detail({ content: lines, servings: 4 })
  fireEvent.click(button('Increase cooking portions'))
  expect(screen.getByText('1 7/8 cups water')).toBeTruthy()
  expect(screen.queryByText(/^edited$/i)).toBeNull()
  fireEvent.click(button('Add all to grocery'))
  await screen.findByText(/Added 3 ingredients/)
  expect(mocks.grocery).toHaveBeenCalledWith('cook', 'sample', ['For the sauce:', '1 1/2 cups water', '2 tbsp oil', '2 tbsp oil'])
  fireEvent.click(button('Decrease cooking portions'))
  expect(screen.getByText('1 1/2 cups water')).toBeTruthy()
  expect(mocks.save).not.toHaveBeenCalled()
})

it.each(['1–2 cups water', '1 (14 oz) can tomatoes', 'Salt to taste'])('preserves the whole batch for ambiguous amounts like %s', async line => {
  await detail({ servings: 4, content: lines.replace('1 1/2 cups water', line) })
  expect(screen.getByText(line)).toBeTruthy()
  expect(screen.queryByRole('button', { name: 'Increase cooking portions' })).toBeNull()
  expect(screen.getByText(/Original amounts shown/)).toBeTruthy()
})

it('never infers an original yield from assumed nutrition', async () => {
  await detail({ content: lines, nutrition: { servings: 4, source: 'usda+default_servings' } } as Partial<Recipe>)
  expect(screen.queryByText(/Cook for/)).toBeNull()
})

it('retains half stars when deleting private comments and saving notes', async () => {
  mocks.metas = { sample: { note: 'Keep', topComments: ['Private'] } }
  await detail({ cookNotes: 'Source' })
  fireEvent.keyDown(button('Set rating to 1 star'), { key: 'ArrowRight' })
  fireEvent.click(button('Delete source comments'))
  await waitFor(() => expect(screen.queryByText('Private')).toBeNull())
  expect(mocks.save).toHaveBeenCalledWith('cook', 'sample', { topComments: [] })
  fireEvent.click(button('Save Notes'))
  await screen.findByText('Saved!')
  expect(mocks.save).toHaveBeenLastCalledWith('cook', 'sample', { rating: 0.5, note: 'Keep' })
  expect(screen.getByText('Source')).toBeTruthy()
})

it('opens the private version and requires confirmation to reset it', async () => {
  mocks.metas = { sample: { overrides: { title: 'My recipe' } } }
  await detail()
  fireEvent.click(button('Edit recipe'))
  expect(screen.getByDisplayValue('My recipe')).toBeTruthy()
  fireEvent.click(button('Reset to original'))
  expect(mocks.save).not.toHaveBeenCalled()
  fireEvent.click(button('Click again to reset'))
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith('cook', 'sample', { overrides: undefined }))
})

it('shares a single conversation and restores focus to each exact launcher', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()))
  await detail()
  const hero = open()
  expect(document.activeElement).toBe(button('Close'))
  fireEvent.keyDown(button('Close'), { key: 'Tab', shiftKey: true })
  expect(document.activeElement).toBe(input())
  fireEvent.keyDown(input(), { key: 'Tab' })
  expect(document.activeElement).toBe(button('Close'))
  fireEvent.click(button('Make it vegetarian'))
  await screen.findByText('Use fresh herbs.')
  fireEvent.keyDown(input(), { key: 'Escape' })
  expect(document.activeElement).toBe(hero)
  const second = open(1)
  expect(screen.getByText('Use fresh herbs.')).toBeTruthy()
  fireEvent.click(button('Close'))
  expect(document.activeElement).toBe(second)
})

it('sends only effective recipe fields and actual ingredient follow-ups, never private metadata', async () => {
  const request = vi.fn().mockResolvedValue(response('Which one?'))
  vi.stubGlobal('fetch', request)
  mocks.metas = { sample: { note: 'private', topComments: ['private comment'], overrides: {
    title: 'Personal', content: lines, cuisine: 'Thai', category: 'Snacks',
  } } }
  await detail({ cookNotes: 'private reminder' })
  open()
  fireEvent.click(button("I'm missing an ingredient"))
  await screen.findByText('Which one?')
  fireEvent.click(button('1 1/2 cups water'))
  await waitFor(() => expect(request).toHaveBeenCalledTimes(2))
  const options = request.mock.calls[1][1]
  expect(options.headers.Authorization).toBe('Bearer fixture')
  expect(JSON.parse(options.body)).toEqual({
    recipe: { title: 'Personal', cuisine: 'Thai', category: 'Snacks',
      ingredients: ['For the sauce:', '1 1/2 cups water', '2 tbsp oil', '2 tbsp oil'],
      instructions: ['For the sauce:', 'Mix the sauce thoroughly.'] },
    messages: [{ role: 'user', content: "I'm missing an ingredient" }, { role: 'assistant', content: 'Which one?' },
      { role: 'user', content: 'What can I use instead of 1 1/2 cups water?' }],
  })
})

it.each(['owner', 'content'])('discards pending replies on %s changes and prevents duplicate sends', async reason => {
  let finish!: (value: unknown) => void
  const request = vi.fn(() => new Promise(resolve => { finish = resolve }))
  vi.stubGlobal('fetch', request)
  const view = await detail()
  open()
  change('   ')
  fireEvent.keyDown(input(), { key: 'Enter' })
  expect(request).not.toHaveBeenCalled()
  change('Any ideas?')
  fireEvent.keyDown(input(), { key: 'Enter' })
  fireEvent.keyDown(input(), { key: 'Enter' })
  await waitFor(() => expect(request).toHaveBeenCalledOnce())
  if (reason === 'owner') mocks.user = user('second')
  else mocks.metas = { sample: { overrides: { content: lines } } }
  view.rerender(<RecipeDetailPage />)
  await act(async () => finish(response('Old answer')))
  if (reason === 'owner') open()
  expect(screen.queryByText('Old answer')).toBeNull()
  expect(screen.queryByText('Any ideas?')).toBeNull()
})

it.each([400, 401, 429, 500, 'malformed', 'network'])('recovers a %s failure with one retry turn', async status => {
  const request = vi.fn().mockResolvedValue(response())
  if (status === 'network') request.mockRejectedValueOnce(new Error('offline'))
  else request.mockResolvedValueOnce(status === 'malformed' ? response(' ') : { ok: false, status })
  vi.stubGlobal('fetch', request)
  await detail()
  open()
  fireEvent.click(button('Scale the servings'))
  await screen.findByRole('alert')
  expect(input().value).toBe('Scale the servings')
  fireEvent.click(button('Retry'))
  await screen.findByText('Use fresh herbs.')
  expect(request.mock.calls[1][1].body).toBe(request.mock.calls[0][1].body)
  expect(JSON.parse(request.mock.calls[1][1].body).messages).toHaveLength(1)
})

it('keeps oversized text editable without sending a clipped question', async () => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await detail()
  open()
  change('a'.repeat(8001))
  fireEvent.click(button('Send'))
  expect(screen.getByRole('alert').textContent).toContain('8,000')
  expect(input().value).toHaveLength(8001)
  expect(request).not.toHaveBeenCalled()
})

it('retries a failed private append and refreshes a persisted save without appending twice', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response()))
  mocks.save.mockRejectedValueOnce(new Error('offline'))
  mocks.refresh.mockRejectedValueOnce(new Error('readback failed'))
  await detail()
  fireEvent.change(screen.getByLabelText('Recipe notes'), { target: { value: 'Draft' } })
  open()
  fireEvent.click(button('Make it healthier'))
  await screen.findByText('Use fresh herbs.')
  expect(mocks.save).not.toHaveBeenCalled()
  fireEvent.click(button('Save to my notes'))
  const dialog = within(screen.getByRole('dialog'))
  await dialog.findByText('offline')
  fireEvent.click(button('Save to my notes'))
  await dialog.findByText(/Saved, but couldn’t refresh/)
  expect(mocks.save).toHaveBeenLastCalledWith('cook', 'sample', { note: 'Draft\n\nUse fresh herbs.', rating: 0 })
  fireEvent.click(dialog.getByText('Retry refresh'))
  await waitFor(() => expect(dialog.queryByRole('alert')).toBeNull())
  expect(mocks.save).toHaveBeenCalledTimes(2)
  expect(mocks.refresh).toHaveBeenCalledTimes(2)
})

it.each([1, 20])('respects the cooking preview limit at %i portions', async servings => {
  await detail({ servings, content: lines })
  expect(button(servings === 1 ? 'Decrease cooking portions' : 'Increase cooking portions').disabled).toBe(true)
})

it('retains short source section markers without inventing a step title', async () => {
  await detail({ content: 'INSTRUCTIONS\nSauce:\nStep 1\nStir in the tamari.\nFinish:\nGarnish with fresh herbs.' })
  expect(screen.getByRole('heading', { name: 'Sauce:' })).toBeTruthy()
  expect(screen.getByRole('heading', { name: 'Finish:' })).toBeTruthy()
  expect(Array.from(document.querySelectorAll('#recipe-instructions b'), el => el.textContent)).toEqual(['1', '2'])
})

it.each([
  ['16,000', 'INGREDIENTS\n1 cup ' + 'a'.repeat(16000)],
  ['200 ingredients', 'INGREDIENTS\n' + '1 cup water\n'.repeat(201) + 'INSTRUCTIONS\nStir together.'],
  ['150 instructions', 'INSTRUCTIONS\n' + 'Pour in the water.\n'.repeat(151)],
])('explains the %s context limit before requesting a reply', async (limit, content) => {
  const request = vi.fn()
  vi.stubGlobal('fetch', request)
  await detail({ content })
  open()
  fireEvent.click(button('Make it healthier'))
  expect(screen.getByRole('alert').textContent).toContain(limit)
  expect(request).not.toHaveBeenCalled()
})

it('retains an unsaved note across a private content refresh', async () => {
  const view = await detail()
  fireEvent.change(screen.getByLabelText('Recipe notes'), { target: { value: 'Still typing' } })
  mocks.metas = { sample: { overrides: { title: 'New personal title' }, note: 'Earlier' } }
  view.rerender(<RecipeDetailPage />)
  expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('New personal title')
  expect(screen.getByDisplayValue('Still typing')).toBeTruthy()
})

it('keeps the original grocery lines for a retry after failure', async () => {
  mocks.grocery.mockRejectedValueOnce(new Error('offline'))
  await detail()
  fireEvent.click(button('Add all to grocery'))
  await screen.findByText('offline')
  fireEvent.click(button('Add all to grocery'))
  await screen.findByText(/Added 1 ingredient/)
  expect(mocks.grocery.mock.calls).toEqual(Array(2).fill(['cook', 'sample', ['Salt']]))
})

it('scales mixed Unicode fractions and restores the exact source notation', async () => {
  await detail({ servings: 2, content: lines.replace('1 1/2', '1½') })
  fireEvent.click(button('Decrease cooking portions'))
  expect(screen.getByText('3/4 cups water')).toBeTruthy()
  fireEvent.click(button('Increase cooking portions'))
  expect(screen.getByText('1½ cups water')).toBeTruthy()
})

it('does not duplicate an explicit instruction section as a step heading', async () => {
  await detail({ content: 'DIRECTIONS:\nStir gently for a minute.' })
  expect(screen.queryByRole('heading', { name: 'DIRECTIONS:' })).toBeNull()
  expect(document.querySelector('.detail-step b')?.textContent).toBe('1')
})

it('consumes Start once against effective content and preserves the query and history state', async () => {
  window.history.replaceState({ returnTo: 'listing' }, '', '/recipes/sample?from=home#cook')
  mocks.metas = { sample: { overrides: { content: 'INGREDIENTS\nMint\nINSTRUCTIONS\nChop the mint.' } } }
  const view = await detail()
  const close = await screen.findByLabelText('Close cooking mode')
  expect(within(close.closest<HTMLElement>('.cooking-mode')!).getByText('Chop the mint.')).toBeTruthy()
  expect(location.hash).toBe('')
  expect(location.search).toBe('?from=home')
  expect(history.state.returnTo).toBe('listing')
  expect(mocks.save).not.toHaveBeenCalled()
  expect(mocks.grocery).not.toHaveBeenCalled()
  fireEvent.click(close)
  view.unmount()
  await detail()
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
})

it.each(['guest', 'wrong path', 'empty recipe'])('does not launch cooking for %s', async reason => {
  const path = reason === 'wrong path' ? '/recipes/other' : '/recipes/sample'
  window.history.replaceState({}, '', path + '#cook')
  await detail(reason === 'empty recipe' ? { content: '' } : {}, reason === 'guest' ? null : user())
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
  window.history.replaceState({}, '', '/')
})

it('retires Start on an account change during the recipe read', async () => {
  let resolve!: (recipe: Recipe) => void
  vi.mocked(getRecipeById).mockReturnValueOnce(new Promise(done => { resolve = done }))
  mocks.user = user('A')
  window.history.replaceState({}, '', '/recipes/sample#cook')
  const root = render(<RecipeDetailPage />)
  mocks.user = user('B')
  root.rerender(<RecipeDetailPage />)
  await act(async () => resolve(mocks.recipe))
  expect(screen.queryByLabelText('Close cooking mode')).toBeNull()
  expect(location.hash).toBe('')
})

it('keeps a dirty note out of a step request and appends only after explicit save', async () => {
  const request = vi.fn().mockResolvedValue(response())
  vi.stubGlobal('fetch', request)
  await detail()
  fireEvent.change(screen.getByLabelText('Recipe notes'), { target: { value: 'Private draft' } })
  fireEvent.click(button('Start cooking'))
  const mode = within(screen.getByRole('dialog', { name: 'Cooking mode' }))
  fireEvent.click(mode.getByRole('button', { name: 'Ask AI' }))
  fireEvent.click(button('How long should this take?'))
  await screen.findByText('Use fresh herbs.')
  expect(request.mock.calls[0][1].body).not.toContain('Private draft')
  expect(screen.getByText(/Saving includes your current note draft and rating/)).toBeTruthy()
  expect(mocks.save).not.toHaveBeenCalled()
  fireEvent.click(button('Save to my notes'))
  await screen.findByText('Saved in My Notes.')
  expect(mocks.save).toHaveBeenCalledWith('cook', 'sample', { note: 'Private draft\n\nUse fresh herbs.', rating: 0 })
  fireEvent.click(button('Close'))
  expect(mode.getByText('Step 1 of 1')).toBeTruthy()
})
