import type { RecipeNutrition } from '@/types/recipe'
import { recipeEvidenceFromJsonLd, publisherNutritionFromStructuredData } from './sourceRecipeFacts'
import { FORBIDDEN_COOK_NOTES_CONTROLS, isValidCookNotes, MAX_COOK_NOTES_LENGTH } from './cookNotes'

export const BOOKMARKLET_ORIGIN = 'https://mea-recipes.vercel.app'
export const BOOKMARKLET_MAX_BYTES = 1_500_000
export const BOOKMARKLET_TIMEOUT_MS = 60_000

export interface BookmarkletCaptureV1 {
  version: 1
  nonce: string
  sourceURL: string
  capturedHtml: string
  imageURL?: string
  prepTime?: string
  cookTime?: string
  topComments?: string[]
  topCommentsOmitted?: true
  cookNotes?: string
  cookNotesOmitted?: true
  sourceNutrition?: RecipeNutrition
}

/** The browser runtime has no module/global application dependencies. */
function launchBookmarklet(
  targetOrigin: string,
  projectRecipes: typeof recipeEvidenceFromJsonLd,
  maxBytes: number,
  timeoutMs: number,
  maxNotesLength: number,
  forbiddenNoteControls: RegExp,
) {
  const nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), v => v.toString(16).padStart(2, '0')).join('')
  const destination = `${targetOrigin}/queue?capture=1&nonce=${nonce}`
  const popup = window.open(destination, '_blank', 'width=520,height=750')
  if (!popup) { window.alert('MEA could not open the recipe queue. Allow popups and try again.'); return }
  let sourceURL = ''
  let message: Record<string, unknown>
  let showSourceNotesNotice = false
  let showCommentsNotice = false
  try {
    // Attribution never forwards credentials, query tokens, or fragments.
    const source = new URL(location.href)
    if (!/^https?:$/.test(source.protocol) || source.username || source.password) throw new Error('invalid-source')
    source.search = ''
    source.hash = ''
    sourceURL = source.href
    const recipes: Record<string, unknown>[] = []
    for (const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try { recipes.push(...projectRecipes(JSON.parse(script.textContent || ''))) } catch { /* fallback to visible text */ }
    }
    function safeImage(value: unknown): string {
      if (typeof value === 'string') {
        try {
          const url = new URL(value, sourceURL)
          if (!/^https?:$/.test(url.protocol) || url.username || url.password || /(?:^|[\/_\-.])(icon|logo|avatar)(?:[\/_\-.]|$)/i.test(url.href)) return ''
          url.search = ''
          url.hash = ''
          return url.href
        } catch { return '' }
      }
      if (Array.isArray(value)) {
        for (const v of value) { const image = safeImage(v); if (image) return image }
      }
      if (value && typeof value === 'object') return safeImage((value as Record<string, unknown>).url)
      return ''
    }
    // Only allowlisted Recipe data enters capturedHtml. Arbitrary scripts and
    // application-state properties are never copied, even inside a Recipe node.
    for (const recipe of recipes) if (recipe.image) recipe.image = safeImage(recipe.image)
    const scopes = document.querySelectorAll('[itemtype*="schema.org/Recipe"]')
    const mains = document.querySelectorAll('main')
    const articles = document.querySelectorAll('article')
    const root = scopes.length === 1 ? scopes[0] : mains.length === 1 ? mains[0] : articles.length === 1 ? articles[0] : document.body
    const excluded = 'script,style,noscript,template,form,input,textarea,select,button,nav,header,footer,aside,[hidden],[aria-hidden="true"],[contenteditable]'
    const commentBodies = '.comment-content,.comment-text,.review-text,.review-body,[data-testid="note-text"],[itemprop~="reviewBody"],[itemprop~="commentText"],[itemprop~="comment"] [itemprop~="text"]'
    const commentContainers = '#comments,.comments,.comment,.reviews,.review,[itemprop~="review"],[itemprop~="comment"],[id^="comment-"],[data-comment-id]'
    const commentScopes = commentContainers + ',' + commentBodies
    let noteBlocks = new Set<Element>()
    function visibleText(node: Node): string {
      if (node.nodeType === 3) return node.textContent || ''
      if (!(node instanceof Element)) return ''
      if (noteBlocks.has(node)) return '\n'
      if (node.matches(excluded) || node.closest(commentScopes)) return ''
      const style = getComputedStyle(node)
      if (style.display === 'none' || style.visibility === 'hidden') return ''
      const block = /^(P|DIV|SECTION|ARTICLE|MAIN|LI|H[1-6]|BR|TR)$/.test(node.tagName)
      const text = Array.from(node.childNodes, visibleText).join('')
      return block ? `\n${text}\n` : text
    }
    // Optional extraction computes its exclusions locally. If any part fails,
    // use the original recipe evidence and carry only a review notice.
    let cookNotes = ''
    let notesOmitted = false
    try {
      const notes = readCookNotes()
      noteBlocks = notes.blocks
      cookNotes = notes.text
      notesOmitted = notes.invalid
    } catch {
      notesOmitted = true
    }

    function readCookNotes() {
      const blocks = new Set<Element>()
      const texts: string[] = []
      let invalid = false
      const wprm = '.wprm-recipe-container'
      const tasty = '.tasty-recipes'
      const recipeScope = '[itemtype~="https://schema.org/Recipe"],[itemtype~="http://schema.org/Recipe"]'
      const noteScopes = `${wprm},${tasty},${recipeScope}`
      const cards = Array.from(document.querySelectorAll(noteScopes)).filter(card => !card.parentElement?.closest(noteScopes))
      if (cards.length !== 1 || recipes.length > 1) return { blocks, text: '', invalid }

      const notesExcluded = '[itemprop~="comment"],[itemprop~="review"],[itemprop~="aggregateRating"],[role="button"],#comments,.comments,.comment,.comment-content,.reviews,.review,.personal-notes,.viewer-notes,[data-private]'
      const notesLabel = /^(?:(?:cook|recipe|chef(?:’s|'s)?) )?(?:notes|tips)\s*:?$/i
      const recipeRows = '[itemprop~="recipeIngredient"],[itemprop~="recipeInstructions"],.wprm-recipe-ingredients,.wprm-recipe-instructions,.tasty-recipes-ingredients,.tasty-recipes-instructions'
      const recipeRowsLabel = /^(?:ingredients|instructions|preparation|directions|method|steps|how to make)\s*:?$/i
      const headingSelector = ':scope > :is(h2,h3,h4,h5,h6)'
      const card = cards[0]

      function visibleNoteStyle(element: Element) {
        if (element.matches(`${excluded},${notesExcluded}`) || element.closest(commentScopes)) return
        const style = getComputedStyle(element)
        if (style.display !== 'none' && !['hidden', 'collapse'].includes(style.visibility)) return style
      }

      function formatNotes(body: Element, label: Element | null) {
        let invalidText = false
        function notesText(node: Node, preserveBreaks = false): string {
          if (node.nodeType === 3) {
            const text = node.textContent || ''
            if (forbiddenNoteControls.test(text)) invalidText = true
            return preserveBreaks ? text.replace(/\r\n?/g, '\n').replace(/[\t ]+/g, ' ') : text.replace(/[\t\r\n ]+/g, ' ')
          }
          if (!(node instanceof Element) || node === label || node.matches(noteScopes)) return ''
          const style = visibleNoteStyle(node)
          if (!style) return ''
          if (node.tagName === 'BR') return '\n'
          const keepBreaks = style.whiteSpace ? /^(?:pre(?:-line|-wrap)?|break-spaces)$|\bpreserve(?:-breaks)?\b/.test(style.whiteSpace) : preserveBreaks
          const text = Array.from(node.childNodes, child => notesText(child, keepBreaks)).join('')
          if (!text.trim()) return ''
          if (node.tagName === 'LI') {
            const list = node.parentElement
            const start = Number(list?.getAttribute('start') ?? 1)
            const index = list ? Array.from(list.children).filter(item => item.tagName === 'LI').indexOf(node) : 0
            const marker = list?.tagName === 'OL' ? `${(Number.isSafeInteger(start) ? start : 1) + index}.` : '•'
            return `\n${marker} ${text.trim()}`
          }
          const block = style.display
            ? /^(?:block(?:\s|$)|flow-root$|flex$|grid$|table(?:-caption|-row)?$|list-item$)/.test(style.display)
            : /^(P|DIV|SECTION|ARTICLE|BLOCKQUOTE|UL|OL|DL|DT|DD|H[1-6])$/.test(node.tagName)
          return block ? `\n\n${text.trim()}\n\n` : text
        }
        const text = notesText(body).replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n').trim()
        return { text, invalidText }
      }

      const candidates = Array.from(card.querySelectorAll('.wprm-recipe-notes-container,.wprm-recipe-notes,.tasty-recipes-notes,section'))
      for (const block of candidates) {
        if (block.closest(noteScopes) !== card || Array.from(blocks).some(parent => parent.contains(block))) continue
        // Preserve the original evidence when a wrapper also owns recipe rows.
        if (block.contains(root) || block.closest(recipeRows) || block.querySelector(recipeRows) ||
          Array.from(block.querySelectorAll('h1,h2,h3,h4,h5,h6')).some(heading => recipeRowsLabel.test(heading.textContent?.trim() || ''))) continue
        const heading = block.querySelector(headingSelector)
        const label = heading && visibleNoteStyle(heading) && notesLabel.test(heading.textContent?.trim() || '') ? heading : null
        let body: Element | null = null
        if (card.matches(wprm)) {
          if (block.matches('.wprm-recipe-notes-container')) body = block.querySelector(':scope > .wprm-recipe-notes')
          if (block.matches('.wprm-recipe-notes')) body = block
        }
        if (card.matches(tasty) && block.matches('.tasty-recipes-notes')) body = block
        if (card.matches(recipeScope) && block.tagName === 'SECTION' && label) body = block
        if (!body) continue

        let element: Element | null = body
        while (element && visibleNoteStyle(element)) element = element.parentElement
        if (element) continue
        const formatted = formatNotes(body, label)
        if (formatted.text || formatted.invalidText) blocks.add(block)
        if (formatted.text) texts.push(formatted.text)
        if (formatted.invalidText) invalid = true
      }
      return { blocks, text: invalid ? '' : texts.join('\n\n'), invalid }
    }
    const visible = root ? visibleText(root).trim() : ''
    const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    const structured = recipes.map(r => `<script type="application/ld+json">${JSON.stringify(r).replace(/</g, '\\u003c')}</script>`).join('\n')
    const capturedHtml = `${structured}\n<pre>${escape(visible)}</pre>`
    if (!structured && !visible) throw new Error('empty-capture')
    let imageURL = ''
    for (const recipe of recipes) { if (!imageURL) imageURL = safeImage(recipe.image) }
    if (!imageURL) {
      for (const element of document.querySelectorAll('[itemprop="image"]')) {
        if (!element.closest('[itemtype*="Recipe"]')) continue
        imageURL = safeImage(element.getAttribute('content') || element.getAttribute('src') || element.getAttribute('href'))
        if (imageURL) break
      }
    }
    if (!imageURL) imageURL = safeImage(document.querySelector('meta[property="og:image"],meta[name="og:image"]')?.getAttribute('content'))
    function duration(value: unknown): string {
      if (typeof value !== 'string') return ''
      const m = value.match(/^PT(?:(\d+)H)?(?:(\d+)M)?$/i)
      return m ? `${m[1] ? `${m[1]}h ` : ''}${m[2] ? `${m[2]} min` : ''}`.trim() : value
    }
    const prepTime = duration(recipes.find(r => typeof r.prepTime === 'string' && r.prepTime.trim())?.prepTime)
    const cookTime = duration(recipes.find(r => typeof r.cookTime === 'string' && r.cookTime.trim())?.cookTime)
    const capture = { type: 'mea-bookmarklet-capture', version: 1, nonce, sourceURL, capturedHtml, imageURL, prepTime, cookTime }
    const encoder = new TextEncoder()
    const fits = (value: Record<string, unknown>) => encoder.encode(JSON.stringify(value)).byteLength <= maxBytes
    if (!fits(capture)) throw new Error('oversized-capture')
    message = capture
    if (cookNotes || notesOmitted) {
      const withNotes = { ...capture, cookNotes }
      const withNotice = { ...capture, cookNotesOmitted: true }
      if (!notesOmitted && cookNotes.length <= maxNotesLength && fits(withNotes)) message = withNotes
      else if (fits(withNotice)) message = withNotice
      // A recipe can fill the exact transport budget. Keep its original payload.
      else showSourceNotesNotice = true
    }
    // Optional private content is considered only after the recipe and notes fit.
    try {
      function shown(element: Element | null): boolean {
        for (let node = element; node; node = node.parentElement) {
          const style = getComputedStyle(node)
          if (node.matches('[hidden],[aria-hidden="true"],template,details:not([open])') || style.display === 'none' || /hidden|collapse/.test(style.visibility)) return false
        }
        return !!element
      }
      function plain(node: Node): string {
        if (node.nodeType === 3) return node.textContent || ''
        if (!(node instanceof Element) || !shown(node) || node.matches('a,img,svg,button,script,style,time,cite,form,[itemprop="author"],.author,.comment-author,.comment-metadata,[rel~="author"],[data-testid*="author"],.avatar,.rating,.votes')) return ''
        return Array.from(node.childNodes, plain).join(' ')
      }
      const ranked: { text: string; votes: number; rating: number }[] = []
      for (const body of document.querySelectorAll(commentBodies)) {
        if (body.parentElement?.closest(commentBodies) || !shown(body)) continue
        const text = Array.from(plain(body).replace(/(?:https?:\/\/|www\.)\S+|\b[^\s@]+@[^\s@]+\.[^\s@]+/gi, '').replace(/\s+/g, ' ').trim()).slice(0, 500).join('')
        if (!text || forbiddenNoteControls.test(text)) continue
        const container = body.closest('.comment,.review,[itemprop~="review"],[itemprop~="comment"],[data-comment-id],[id^="comment-"]')
        function score(selector: string) {
          const node = container?.querySelector(selector)
          if (!node || !shown(node)) return -Infinity
          const value = (node.getAttribute('aria-label') || node.textContent || '').match(/-?\d+(?:\.\d+)?/)
          return value ? Number(value[0]) : -Infinity
        }
        ranked.push({ text, votes: score('.votes,.vote-count,.helpful-count,[data-votes]'), rating: score('.rating,.star-rating,[itemprop="ratingValue"],[aria-label*="stars" i]') })
      }
      const topComments = ranked.sort((a, b) => b.votes - a.votes || b.rating - a.rating).slice(0, 5).map(row => row.text)
      if (topComments.length) {
        const withComments = { ...message, topComments }
        if (fits(withComments)) message = withComments
        else showCommentsNotice = true
      }
    } catch { showCommentsNotice = true }
    if (showCommentsNotice && fits({ ...message, topCommentsOmitted: true })) {
      message = { ...message, topCommentsOmitted: true }
      showCommentsNotice = false
    }
  } catch (error) {
    const code = error instanceof Error && ['oversized-capture', 'empty-capture', 'invalid-source'].includes(error.message) ? error.message : 'capture-failed'
    message = { type: 'mea-bookmarklet-error', version: 1, nonce, sourceURL, code }
  }
  let timer: ReturnType<typeof setInterval>
  let attempts = 0
  const stop = () => { clearInterval(timer); window.removeEventListener('message', acknowledge) }
  function acknowledge(event: MessageEvent) {
    if (event.source !== popup || event.origin !== targetOrigin || event.data?.type !== 'mea-bookmarklet-ack' || event.data.version !== 1 || event.data.nonce !== nonce) return
    stop()
    if (showCommentsNotice) window.alert('Top comments could not be copied. The recipe was captured.')
    if (showSourceNotesNotice) window.alert('Source Cook Notes could not be copied. You can add them while reviewing the recipe in Queue.')
  }
  window.addEventListener('message', acknowledge)
  timer = setInterval(() => {
    if (popup.closed) { stop(); return }
    if (++attempts > timeoutMs / 500) {
      stop()
      // If Queue never mounted/acknowledged, its eventual load still exposes the
      // existing error state. The recipe body remains absent from this URL.
      popup.location.href = `${destination}&captureError=timeout`
      return
    }
    popup.postMessage(message, targetOrigin)
  }, 500)
}

export function createBookmarklet(): string {
  // javascript: URLs percent-decode before evaluation. Encoding preserves line
  // breaks/comments when the copied value passes through bookmark URL editors.
  const script = `(${launchBookmarklet.toString()})(${JSON.stringify(BOOKMARKLET_ORIGIN)},${recipeEvidenceFromJsonLd.toString()},${BOOKMARKLET_MAX_BYTES},${BOOKMARKLET_TIMEOUT_MS},${MAX_COOK_NOTES_LENGTH},${FORBIDDEN_COOK_NOTES_CONTROLS.toString()});`
  return `javascript:${encodeURIComponent(script)}`
}

export function validateBookmarkletCaptureEvent(event: MessageEvent, opener: Window | null, nonce: string): BookmarkletCaptureV1 {
  let value = event.data
  if (!opener || event.source !== opener) throw new Error('The bookmarklet message has an unexpected source window.')
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== 1 || value.nonce !== nonce || !/^[a-f0-9]{32}$/.test(nonce)) throw new Error('Invalid bookmarklet capture session.')
  if (typeof value.sourceURL !== 'string' || value.sourceURL.length > 2_048) throw new Error('Invalid bookmarklet source URL.')
  let url: URL
  try { url = new URL(value.sourceURL) } catch { throw new Error('Invalid bookmarklet source URL.') }
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || url.origin !== event.origin) throw new Error('The bookmarklet source origin does not match its URL.')
  if (value.type === 'mea-bookmarklet-error') {
    const failures: Record<string, string> = {
      'oversized-capture': 'The captured recipe is too large. No content was trimmed.',
      'empty-capture': 'No recipe content was captured. Open the full recipe and try again.',
      'invalid-source': 'The source page must have an HTTP(S) URL without credentials.',
      'capture-failed': 'Recipe capture failed. Open the full recipe and try again.',
    }
    throw new Error(failures[value.code] || 'Invalid bookmarklet capture.')
  }
  const allowed = ['type', 'version', 'nonce', 'sourceURL', 'capturedHtml', 'imageURL', 'prepTime', 'cookTime', 'sourceNutrition', 'cookNotes', 'cookNotesOmitted', 'topComments', 'topCommentsOmitted']
  if (value.type !== 'mea-bookmarklet-capture' || Object.keys(value).some(key => !allowed.includes(key)) || typeof value.capturedHtml !== 'string' || !value.capturedHtml.trim()) throw new Error('Invalid bookmarklet capture payload.')
  for (const key of ['imageURL', 'prepTime', 'cookTime']) {
    if (value[key] !== undefined && (typeof value[key] !== 'string' || value[key].length > 2_048)) throw new Error('Invalid bookmarklet metadata.')
  }
  const encoder = new TextEncoder()
  if (value.topComments !== undefined || value.topCommentsOmitted !== undefined) {
    const { topComments, topCommentsOmitted, ...base } = value
    const valid = Array.isArray(topComments) && topComments.length <= 5 && topComments.every(text =>
      typeof text === 'string' && text.trim() && Array.from(text).length <= 500 && !FORBIDDEN_COOK_NOTES_CONTROLS.test(text))
    if (encoder.encode(JSON.stringify(base)).byteLength > BOOKMARKLET_MAX_BYTES) throw new Error('The captured recipe is too large. No content was trimmed.')
    value = valid && !topCommentsOmitted && encoder.encode(JSON.stringify(value)).byteLength <= BOOKMARKLET_MAX_BYTES
      ? { ...base, topComments } : { ...base, topCommentsOmitted: true }
  } else if (new TextEncoder().encode(JSON.stringify(value)).byteLength > BOOKMARKLET_MAX_BYTES) throw new Error('The captured recipe is too large. No content was trimmed.')
  if (value.cookNotes !== undefined && !isValidCookNotes(value.cookNotes)) throw new Error('Invalid bookmarklet Cook Notes.')
  if (value.cookNotesOmitted !== undefined && (value.cookNotesOmitted !== true || value.cookNotes !== undefined)) throw new Error('Invalid bookmarklet Cook Notes notice.')
  if (value.sourceNutrition !== undefined && !publisherNutritionFromStructuredData(nutritionMetadata(value.sourceNutrition))) throw new Error('Invalid bookmarklet nutrition.')
  return value as BookmarkletCaptureV1
}

function nutritionMetadata(nutrition: RecipeNutrition | undefined) {
  return nutrition ? {
    calories: nutrition.calories, proteinContent: nutrition.protein_g, carbohydrateContent: nutrition.carbs_g,
    fatContent: nutrition.fat_g, fiberContent: nutrition.fiber_g, sugarContent: nutrition.sugar_g,
    recipeYield: nutrition.servings, servingSize: nutrition.serving_size,
  } : undefined
}

export function bookmarkletIngestRequest(capture: BookmarkletCaptureV1) {
  return {
    html: capture.capturedHtml, sourceURL: capture.sourceURL,
    imageURL: capture.imageURL, prepTime: capture.prepTime, cookTime: capture.cookTime,
    ...(capture.cookNotes !== undefined ? { cookNotes: capture.cookNotes } : {}),
    ...(capture.sourceNutrition ? { sourceNutrition: nutritionMetadata(capture.sourceNutrition) } : {}),
  }
}

/** Mount before MEA auth finishes; hold the validated capture in memory only. */
export function receiveBookmarkletCapture(host: Window, nonce: string) {
  let cancel = () => {}
  const promise = new Promise<BookmarkletCaptureV1>((resolve, reject) => {
    if (!host.opener) { reject(new Error('The source window is unavailable. Launch the bookmarklet again from the recipe page.')); return }
    let timer: ReturnType<typeof setTimeout>
    const cleanup = () => { clearTimeout(timer); host.removeEventListener('message', receive) }
    cancel = () => { cleanup(); reject(new Error('Bookmarklet capture cancelled.')) }
    function receive(event: MessageEvent) {
      // Ignore unrelated launches/windows; they can never supply this capture.
      if (event.source !== host.opener || event.data?.nonce !== nonce) return
      try {
        const capture = validateBookmarkletCaptureEvent(event, host.opener, nonce)
        host.opener.postMessage({ type: 'mea-bookmarklet-ack', version: 1, nonce }, event.origin)
        cleanup()
        resolve(capture)
      } catch (error) {
        cleanup()
        reject(error)
      }
    }
    host.addEventListener('message', receive)
    timer = setTimeout(() => { cleanup(); reject(new Error('Bookmarklet capture timed out. Keep the recipe page open and launch the bookmarklet again.')) }, BOOKMARKLET_TIMEOUT_MS)
  })
  return { promise, cancel: () => cancel() }
}
