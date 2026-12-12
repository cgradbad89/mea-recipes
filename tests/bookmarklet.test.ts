import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { JSDOM } from 'jsdom'
import { bookmarkletIngestRequest, createBookmarklet, validateBookmarkletCaptureEvent, receiveBookmarkletCapture, BOOKMARKLET_MAX_BYTES, BOOKMARKLET_TIMEOUT_MS, BOOKMARKLET_ORIGIN } from '@/lib/bookmarklet'
import { extractSourceRecipeFacts } from '@/lib/sourceRecipeFacts'
import { nachosHtml, nachosSource, nachosIngredients, nachosInstructions, recipeSectionWithCookNotes, syntheticCookNotes, tastyRecipeHtml, wprmRecipeHtml } from './helpers/bookmarkletFixture'
import { MAX_COOK_NOTES_LENGTH } from '@/lib/cookNotes'

let dom: JSDOM
function launch(html = nachosHtml) {
  dom = new JSDOM(html, { url: 'https://recipes.example/authenticated/nachos?auth_token=secret#private', runScripts: 'outside-only' })
  Object.defineProperty(dom.window, 'TextEncoder', { value: TextEncoder })
  const popup = { postMessage: vi.fn(), closed: false, location: { href: '' } }
  const open = vi.spyOn(dom.window, 'open').mockReturnValue(popup as never)
  dom.window.eval(decodeURIComponent(createBookmarklet().replace(/^javascript:/, '')))
  vi.advanceTimersByTime(500)
  return { popup, open, capture: popup.postMessage.mock.calls[0]?.[0] }
}
beforeEach(() => vi.useFakeTimers())
afterEach(() => { dom?.window.close(); vi.useRealTimers() })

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
