import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { bookmarkletIngestRequest, createBookmarklet, validateBookmarkletCaptureEvent, receiveBookmarkletCapture, BOOKMARKLET_MAX_BYTES, BOOKMARKLET_TIMEOUT_MS, BOOKMARKLET_ORIGIN } from '@/lib/bookmarklet'
import { extractSourceRecipeFacts } from '@/lib/sourceRecipeFacts'
import { nachosHtml, nachosSource, nachosIngredients, nachosInstructions, recipeSectionWithCookNotes, syntheticCookNotes, tastyRecipeHtml, wprmRecipeHtml } from './helpers/bookmarkletFixture'
import { MAX_COOK_NOTES_LENGTH } from '@/lib/cookNotes'

let dom: JSDOM
function launch(html = nachosHtml, url = 'https://recipes.example/authenticated/nachos?auth_token=secret#private') {
  dom = new JSDOM(html, { url, runScripts: 'outside-only' })
  Object.defineProperty(dom.window, 'TextEncoder', { value: TextEncoder })
  const popup = { postMessage: vi.fn(), closed: false, location: { href: '' } }
  const open = vi.spyOn(dom.window, 'open').mockReturnValue(popup as never)
  dom.window.eval(decodeURIComponent(createBookmarklet().replace(/^javascript:/, '')))
  vi.advanceTimersByTime(500)
  return { popup, open, capture: popup.postMessage.mock.calls[0]?.[0] }
}
beforeEach(() => vi.useFakeTimers())
afterEach(() => { dom?.window.close(); vi.useRealTimers() })

const nytRecipeUrl = 'https://cooking.nytimes.com/recipes/synthetic-beans'
const genericRecipe = '<script type="application/ld+json">{"@type":"Recipe","name":"Synthetic Beans"}</script>'
const visibleRecipe = '<h1>Synthetic Beans</h1><h2>Ingredients</h2><p>1 cup beans</p><h2>Instructions</h2><p>Simmer the beans.</p>'
function syntheticNytState(url = nytRecipeUrl, tip: string | unknown[] = 'Rinse the beans.') {
  const content = typeof tip === 'string' ? [
    { type: 'paragraph', content: [{ type: 'text', text: tip }] },
    { type: 'paragraph', children: [{ type: 'text', text: 'Then ' }, { type: 'text', text: 'drain well.' }] },
  ] : tip
  const state = { props: { pageProps: { scoopRecipe: {
    url,
    tips: [
      { details: { doc: { type: 'scoop_recipe_tip_body', content } }, privateNotes: ['Synthetic private state adjacent to a tip'] },
      { details: { doc: { type: 'scoop_recipe_tip_body', content: [
        { type: 'paragraph', content: [{ type: 'text', text: 'Serve warm.' }] },
      ] } } },
    ],
    cookingNotes: ['Synthetic reader state'], privateNotes: ['Synthetic private state'],
  }, otherState: 'Synthetic unrelated state' } } }
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(state)}</script>`
}

describe('production bookmarklet transport', () => {
  it('captures the full authenticated 13/7 fixture without body/history query parameters or credentials', () => {
    const html = nachosHtml.replace('</body>', '<script>applicationSecret="secret"</script><script type="application/json">{"token":"secret"}</script><form><input value="secret"></form><p hidden>secret</p></body>')
    const { popup, open, capture } = launch(html)
    expect(extractSourceRecipeFacts(capture.capturedHtml).ingredients).toEqual(nachosIngredients)
    expect(extractSourceRecipeFacts(capture.capturedHtml).instructions).toEqual(nachosInstructions)
    expect(capture.sourceURL).toBe('https://recipes.example/authenticated/nachos')
    expect(capture.imageURL).toBe(nachosSource.image)
    expect(capture.prepTime).toBe('20 min')
    expect(capture.cookTime).toBe('40 min')
    expect(capture.capturedHtml).not.toContain('secret')
    expect(popup.postMessage.mock.calls[0][1]).toBe(BOOKMARKLET_ORIGIN)
    const url = new URL(open.mock.calls[0][0] as string)
    expect([...url.searchParams.keys()]).toEqual(['capture', 'nonce'])
    expect(url.href).not.toContain('scallions')
    expect(createBookmarklet()).not.toMatch(/[\r\n]/)
    expect(decodeURIComponent(createBookmarklet())).not.toMatch(/localStorage|sessionStorage|document\.cookie/)
  })

  it.each([
    ['JSON-LD only', `<script type="application/ld+json">${JSON.stringify(nachosSource)}</script>`],
    ['visible fallback', nachosHtml.replace(/<script[\s\S]*?<\/script>/, '')],
    ['malformed/unrelated JSON-LD', nachosHtml.replace(/<script[\s\S]*?<\/script>/, '<script type="application/ld+json">{broken</script><script type="application/ld+json">{"@type":"WebSite","secret":"private"}</script>')],
  ])('retains every recipe row with %s', (_name, html) => {
    const { capture } = launch(html)
    for (const row of [...nachosIngredients, ...nachosInstructions]) expect(capture.capturedHtml).toContain(row)
  })

  it('keeps multiple Recipe nodes ambiguous while retaining complete visible fallback text', () => {
    const { capture } = launch(nachosHtml.replace('</head>', `<script type="application/ld+json">${JSON.stringify({ ...nachosSource, recipeIngredient: ['beans'] })}</script></head>`))
    expect(extractSourceRecipeFacts(capture.capturedHtml).ingredients).toBeUndefined()
    expect(capture.capturedHtml).toContain('scallions')
    expect(capture.capturedHtml).toContain(nachosInstructions[6])
  })

  it('keeps the five highest visible voted comments private and excludes author, links and hidden bodies', () => {
    const rows = Array.from({ length: 7 }, (_, i) => `<div class="comment"><span class="votes">${i}</span><div class="comment-content"><cite>Author</cite>Reader tip ${i}<a href="/">profile</a></div></div>`).join('')
    const { capture } = launch(`<main>Boil beans.<section id="comments">${rows}<div hidden class="comment-content">Hidden reader tip</div></section></main>`)
    expect(capture.topComments).toEqual([6, 5, 4, 3, 2].map(i => 'Reader tip ' + i))
    expect(JSON.stringify(bookmarkletIngestRequest(capture))).not.toMatch(/Reader tip|Author|profile|topComments/)
  })
  it('uses page order without scores and limits each rendered comment to 500 characters', () => {
    const { capture } = launch('<main>Beans<div class="comments"><p class="comment-content">' + 'x'.repeat(650) + '</p><p class="comment-content">Second</p></div></main>')
    expect(capture.topComments).toEqual(['x'.repeat(500), 'Second'])
  })

  it('captures only formatted recipe notes in a labeled Recipe section', () => {
    const { capture } = launch(recipeSectionWithCookNotes)
    expect(capture.cookNotes).toBe(syntheticCookNotes)
    expect(capture.capturedHtml).not.toMatch(/Recipe Tips|Use lime zest|A reader comment|A reader review/)
    for (const row of [...nachosIngredients, ...nachosInstructions]) expect(capture.capturedHtml).toContain(row)
  })

  it('reads only the current NYT recipe tip documents, without exposing other state or private notes', () => {
    const html = genericRecipe + syntheticNytState('/recipes/synthetic-beans') + `<main>${visibleRecipe}
      <section><h2>Private Notes</h2><h3>Tips</h3><p>Private draft</p></section>
      <section><h2>Cooking Notes</h2><h3>Pro Tips</h3><p>Reader annotation</p></section></main>`
    const { capture } = launch(html, nytRecipeUrl + '?from=search')
    expect(capture.cookNotes).toBe('Rinse the beans.\n\nThen drain well.\n\nServe warm.')
    expect(capture.capturedHtml).not.toMatch(/Rinse the beans|Synthetic (?:reader|private|unrelated) state/)
  })

  it('keeps NYT tip text under unknown wrappers and preserves paragraph, list and hard breaks', () => {
    const state = syntheticNytState(nytRecipeUrl, [
      { type: 'synthetic_wrapper', children: [
        { type: 'paragraph', content: [
          { type: 'synthetic_inline', text: 'Chill the bowl.' },
          { type: 'hardBreak' },
          { type: 'text', text: 'Then add the dressing.' },
        ] },
        { type: 'bulletList', content: [
          { type: 'listItem', content: [{ type: 'paragraph', content: [{ text: 'Add parsley.' }] }] },
          { type: 'list_item', children: [{ type: 'text', text: 'Add lemon.' }] },
        ] },
      ], unrelated: { text: 'Skip this property.' } },
    ])
    const { capture } = launch(genericRecipe + state + `<main>${visibleRecipe}</main>`, nytRecipeUrl)
    expect(capture.cookNotes).toBe('Chill the bowl.\nThen add the dressing.\n\nAdd parsley.\nAdd lemon.\n\nServe warm.')
  })

  it.each([
    [nytRecipeUrl, 'https://cooking.nytimes.com/recipes/synthetic-other'],
    [nytRecipeUrl, 'https://other.example/recipes/synthetic-beans'],
    ['https://example.test/recipes/synthetic-beans', 'https://example.test/recipes/synthetic-beans'],
  ])('uses visible tips for %s when embedded tips claim %s', (page, embedded) => {
    const html = genericRecipe + syntheticNytState(embedded) + `<main>${visibleRecipe}<h2>Tips</h2><p>Use fresh herbs.</p></main>`
    const { capture } = launch(html, page)
    expect(capture.cookNotes).toBe('Use fresh herbs.')
    expect(capture.capturedHtml).not.toMatch(/Rinse the beans|Use fresh herbs/)
  })

  it.each(['\fHidden control', 'x'.repeat(MAX_COOK_NOTES_LENGTH + 1)])('omits invalid or oversized embedded tips without losing the recipe', value => {
    const { capture } = launch(genericRecipe + syntheticNytState(nytRecipeUrl, value) + `<main>${visibleRecipe}</main>`, nytRecipeUrl)
    expect(capture.type).toBe('mea-bookmarklet-capture')
    expect(capture.cookNotesOmitted).toBe(true)
    expect(capture).not.toHaveProperty('cookNotes')
    expect(capture.capturedHtml).toContain('Simmer the beans.')
  })

  it.each(['Tips', 'Notes', 'Recipe Tips', "Cook's Tips", 'Chef’s Tips', 'Pro Tips', 'Expert Tips'])(
    'extracts visible %s before the next same-level heading on a single-recipe page', label => {
      const { capture } = launch(genericRecipe + `<main>${visibleRecipe}
        <div><h2>${label}</h2><p>Use <em>fresh</em> herbs.</p></div>
        <h3>Make ahead</h3><p>Chill the beans.</p><p hidden>Hidden text</p>
        <section class="reviews"><p>A reader review.</p></section>
        <section class="private-notes"><p>A private annotation.</p></section>
        <div><h2>Storage</h2><p>Keep refrigerated.</p></div></main>`)
      expect(capture.cookNotes).toBe('Use fresh herbs.\n\nMake ahead\n\nChill the beans.')
      expect(capture.capturedHtml).toContain('Keep refrigerated.')
      expect(capture.capturedHtml).not.toMatch(/Use fresh herbs|Chill the beans|private annotation|reader review/)
    },
  )

  it('keeps real comments out when a comment-like wrapper also contains the whole recipe', () => {
    const { capture } = launch(genericRecipe + `<main><div class="comments">${visibleRecipe}
      <h2>Expert Tips</h2><p>Drain thoroughly.</p><h2>Cooking Notes</h2>
      <h3>Tips</h3><p>Unmarked reader advice.</p>
      <div class="comment"><p class="comment-content">Synthetic reader comment.</p></div></div></main>`)
    expect(capture.cookNotes).toBe('Drain thoroughly.')
    expect(capture.capturedHtml).toContain('Simmer the beans.')
    expect(capture.capturedHtml).not.toContain('Synthetic reader comment.')
    expect(capture.topComments).toEqual(['Synthetic reader comment.'])
  })

  it('does not use generic tips when the number of recipes is unknown or ambiguous', () => {
    for (const structured of ['', genericRecipe.repeat(2)]) {
      const { capture } = launch(structured + `<main>${visibleRecipe}<h2>Tips</h2><p>Example tip.</p></main>`)
      expect(capture).not.toHaveProperty('cookNotes')
      dom.window.close()
    }
  })

  it('matches Expert Tips inside a Recipe card and skips unmarked reader notes under it', () => {
    const { capture } = launch(`<main itemtype="https://schema.org/Recipe">${visibleRecipe}<section>
      <h2>Expert Tips</h2><p>Rinse the beans.</p><h3>Cooking Notes</h3><p>Reader advice.</p></section></main>`)
    expect(capture.cookNotes).toBe('Rinse the beans.')
  })

  it('preserves an array yield in the serialized evidence for import without publisher totals', () => {
    const recipe = { ...nachosSource, recipeYield: ['8', '8-10 servings'], nutrition: {
      calories: 300, proteinContent: 10, carbohydrateContent: 30, fatContent: 12, fiberContent: 6, sugarContent: 2,
    } }
    const { capture } = launch(`<script type="application/ld+json">${JSON.stringify(recipe)}</script>`)
    const facts = extractSourceRecipeFacts(capture.capturedHtml)
    expect(facts.recipe?.recipeYield).toEqual(recipe.recipeYield)
    expect(capture.capturedHtml).not.toContain('calories')
    expect(facts.recipe).not.toHaveProperty('nutrition')
  })

  it.each([
    {
      publisher: 'WP Recipe Maker', html: wprmRecipeHtml,
      expected: 'Fold in fresh lemon zest.\n\nCool before packing.\n\n• Save a spoonful of broth.\n• Season just before serving.',
      rows: ['1 cup white beans', 'Simmer the white beans until soft.'],
      notesOnly: /Fold in fresh|Cool before packing|own list|\bNotes\b/,
    },
    {
      publisher: 'Tasty Recipes', html: tastyRecipeHtml,
      expected: 'Use thin carrots.\n\nServe with lemon wedges.\n\nMake ahead\nChill once cool.\n\n2. Cover before leaving to chill.\n3. Uncover before reheating.',
      rows: ['4 large carrots', 'Roast the carrots until browned.'],
      notesOnly: /Use thin|lemon wedges|viewer annotation|\bNotes\b/,
    },
  ])('preserves block-styled spans and inline emphasis in $publisher notes', ({ html, expected, rows, notesOnly }) => {
    const { capture } = launch(html)
    expect(capture.cookNotes).toBe(expected)
    expect(capture.capturedHtml).not.toMatch(notesOnly)
    for (const row of rows) expect(capture.capturedHtml).toContain(row)
  })

  it.each([
    nachosHtml.replace('</body>', '<section><h2>Notes</h2><p>Outside the recipe</p></section></body>'),
    recipeSectionWithCookNotes.replace('<section><h2>Recipe Tips', '<section hidden><h2>Recipe Tips'),
    recipeSectionWithCookNotes.replace('</body>', '<article itemtype="https://schema.org/Recipe"></article></body>'),
    nachosHtml.replace('</main>', '<section class="reviews"><h2>Notes</h2>Reader tips</section></main>'),
  ])('omits notes for unsupported or ambiguous content %#', html => {
    const { capture } = launch(html)
    expect(capture.type).toBe('mea-bookmarklet-capture')
    expect(capture).not.toHaveProperty('cookNotes')
  })

  it('keeps original fallback evidence when a Notes wrapper contains marked recipe rows', () => {
    const html = `<main itemtype="https://schema.org/Recipe"><section><h2>Notes</h2><p>Use lime zest.</p>
      <p itemprop="recipeIngredient">1 cup black beans</p><p itemprop="recipeInstructions">Simmer the beans for 15 minutes.</p></section></main>`
    const { capture } = launch(html)
    expect(capture).not.toHaveProperty('cookNotes')
    expect(capture.capturedHtml).toContain('1 cup black beans')
    expect(capture.capturedHtml).toContain('Simmer the beans for 15 minutes.')
  })

  it.each([30, 0])('uses space for recipe evidence first when the transport has %i spare bytes', spareBytes => {
    const html = (padding: number) => `<main itemtype="https://schema.org/Recipe"><p>${'x'.repeat(padding)}Tail evidence</p>
      <section><h2>Notes</h2><p>${'y'.repeat(120)}</p></section></main>`
    const { cookNotes, ...base } = launch(html(0)).capture
    expect(cookNotes).toBe('y'.repeat(120))
    const baseBytes = new TextEncoder().encode(JSON.stringify(base)).byteLength
    dom.window.close()
    const { capture, popup } = launch(html(BOOKMARKLET_MAX_BYTES - baseBytes - spareBytes))
    expect(capture.type).toBe('mea-bookmarklet-capture')
    expect(capture.capturedHtml).toContain('Tail evidence')
    expect(capture).not.toHaveProperty('cookNotes')
    expect(capture.cookNotesOmitted).toBe(spareBytes ? true : undefined)
    const alert = vi.spyOn(dom.window, 'alert').mockImplementation(() => {})
    dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source: popup as never, origin: BOOKMARKLET_ORIGIN, data: { type: 'mea-bookmarklet-ack', version: 1, nonce: capture.nonce } }))
    expect(alert).toHaveBeenCalledTimes(spareBytes ? 0 : 1)
  })

  it('rejects oversized captures with an error message instead of slicing the tail', () => {
    const { capture } = launch(`<main>${'x'.repeat(BOOKMARKLET_MAX_BYTES)}scallions</main>`)
    expect(capture.type).toBe('mea-bookmarklet-error')
    expect(capture.code).toBe('oversized-capture')
    expect(capture.capturedHtml).toBeUndefined()
  })

  it('keeps the recipe and Cook Notes when optional comments exceed the remaining transport budget', () => {
    const { capture } = launch()
    const opener = {} as Window
    const base = { ...capture, cookNotes: 'Keep source notes', capturedHtml: 'recipe' }
    const size = new TextEncoder().encode(JSON.stringify(base)).byteLength
    base.capturedHtml += 'x'.repeat(BOOKMARKLET_MAX_BYTES - size - 32)
    const event = { source: opener, origin: 'https://recipes.example', data: { ...base, topComments: ['c'.repeat(500)] } } as MessageEvent
    expect(validateBookmarkletCaptureEvent(event, opener, capture.nonce)).toEqual({ ...base, topCommentsOmitted: true })
  })

  it('validates nonce, version, opener, URL origin, shape, and size before acceptance', () => {
    const { capture } = launch()
    const opener = {} as Window
    const event = { source: opener, origin: 'https://recipes.example', data: capture } as MessageEvent
    expect(validateBookmarkletCaptureEvent(event, opener, capture.nonce)).toEqual(capture)
    const invalid = [
      { ...event, data: { ...capture, nonce: '0'.repeat(32) } },
      { ...event, data: { ...capture, version: 2 } },
      { ...event, source: {} },
      { ...event, origin: 'https://attacker.example' },
      { ...event, data: { ...capture, sourceURL: 'javascript:bad' } },
      { ...event, data: { ...capture, sourceURL: 'https://user:secret@recipes.example/x' } },
      { ...event, data: { ...capture, capturedHtml: 123 } },
      { ...event, data: { ...capture, token: 'secret' } },
      { ...event, data: { ...capture, cookNotes: ['not a string'] } },
      { ...event, data: { ...capture, cookNotes: 'x'.repeat(MAX_COOK_NOTES_LENGTH + 1) } },
      { ...event, data: { ...capture, cookNotes: '\u0001Invalid text' } },
      { ...event, data: { ...capture, cookNotesOmitted: 'true' } },
      { ...event, data: { ...capture, cookNotesOmitted: true, cookNotes: 'Conflicting notes' } },
      { ...event, data: { ...capture, capturedHtml: 'é'.repeat(BOOKMARKLET_MAX_BYTES) } },
    ]
    for (const candidate of invalid) expect(() => validateBookmarkletCaptureEvent(candidate as MessageEvent, opener, capture.nonce)).toThrow()
  })

  it('stops retries on a valid ack and rejects incorrect ack sources/origins/nonces', () => {
    const { popup, capture } = launch()
    for (const change of [{ source: {} as Window }, { origin: 'https://attacker.example' }, { data: { type: 'mea-bookmarklet-ack', version: 1, nonce: 'bad' } }]) {
      dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source: popup as never, origin: BOOKMARKLET_ORIGIN, data: { type: 'mea-bookmarklet-ack', version: 1, nonce: capture.nonce }, ...change }))
      vi.advanceTimersByTime(500)
    }
    dom.window.dispatchEvent(new dom.window.MessageEvent('message', { source: popup as never, origin: BOOKMARKLET_ORIGIN, data: { type: 'mea-bookmarklet-ack', version: 1, nonce: capture.nonce } }))
    const attempts = popup.postMessage.mock.calls.length
    vi.advanceTimersByTime(BOOKMARKLET_TIMEOUT_MS * 2)
    expect(popup.postMessage).toHaveBeenCalledTimes(attempts)
  })

  it('terminates missing-opener and handshake failures clearly, without any URL-fetch fallback', async () => {
    const { popup } = launch()
    const receiver = receiveBookmarkletCapture(dom.window as never, 'a'.repeat(32))
    await expect(receiver.promise).rejects.toThrow('source window is unavailable')
    Object.defineProperty(dom.window, 'opener', { value: popup })
    const waiting = receiveBookmarkletCapture(dom.window as never, 'a'.repeat(32))
    const assertion = expect(waiting.promise).rejects.toThrow('timed out')
    vi.advanceTimersByTime(BOOKMARKLET_TIMEOUT_MS + 1000)
    await assertion
    expect(popup.location.href).toContain('captureError=timeout')
    const attempts = popup.postMessage.mock.calls.length
    vi.advanceTimersByTime(BOOKMARKLET_TIMEOUT_MS)
    expect(popup.postMessage).toHaveBeenCalledTimes(attempts)
    expect(decodeURIComponent(createBookmarklet())).not.toContain('fetch(')
  })
})
