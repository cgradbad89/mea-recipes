// @vitest-environment jsdom
import { StrictMode } from 'react'
import { JSDOM } from 'jsdom'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { NextRequest } from 'next/server'
import { createBookmarklet, BOOKMARKLET_ORIGIN } from '@/lib/bookmarklet'
import { MAX_COOK_NOTES_LENGTH } from '@/lib/cookNotes'
import { nachosHtml, nachosQueue, recipeSectionWithCookNotes, syntheticCookNotes } from './helpers/bookmarkletFixture'

const mocks = vi.hoisted(() => ({
  user: null as null | { uid: string; getIdToken: () => Promise<string> },
  getQueue: vi.fn(), addToQueue: vi.fn(), safeFetchText: vi.fn(), generateAIObject: vi.fn(),
  refetchRecipes: vi.fn(),
}))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('@/lib/queue', () => ({ getQueue: mocks.getQueue, addToQueue: mocks.addToQueue }))
vi.mock('@/components/QueueCard', () => ({
  QueueCard: ({ item, onPublish, onCommitted }: {
    item: { id: string }; onPublish: (id: string) => void; onCommitted?: () => void
  }) => <button onClick={() => { onCommitted?.(); onPublish(item.id) }}>Simulate committed publication</button>,
}))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({ refetchRecipes: mocks.refetchRecipes }) }))
vi.mock('@/lib/firebaseAdmin', () => ({ verifyAuthToken: async () => 'synthetic-user' }))
vi.mock('@/lib/ai', () => ({ generateAIObject: mocks.generateAIObject }))
vi.mock('@/lib/safeFetch', () => ({ safeFetchText: mocks.safeFetchText }))
vi.mock('@/lib/flavorPairings', () => ({ getComplementaryIngredients: () => [] }))
import QueuePage from '@/app/queue/page'
import { POST } from '@/app/api/ai-ingest/route'

let source: JSDOM | undefined
beforeEach(() => {
  mocks.user = null
  mocks.getQueue.mockResolvedValue([])
  mocks.addToQueue.mockResolvedValue('synthetic-queue')
  mocks.refetchRecipes.mockReset().mockResolvedValue(undefined)
  window.history.replaceState({}, '', '/queue')
  Object.defineProperty(window, 'opener', { configurable: true, value: null })
})
afterEach(() => { cleanup(); source?.window.close(); source = undefined; vi.unstubAllGlobals(); vi.useRealTimers() })

const fallbackWithNotes = recipeSectionWithCookNotes.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/,
  `<script type="application/ld+json">${JSON.stringify({ '@type': 'Recipe', name: nachosQueue.title, recipeIngredient: nachosQueue.ingredients })}</script>`)
it.each([
  { label: 'with Cook Notes', html: recipeSectionWithCookNotes, cookNotes: syntheticCookNotes },
  { label: 'without Cook Notes', html: nachosHtml },
  { label: 'with fallback rows and separate Cook Notes', html: fallbackWithNotes, cookNotes: syntheticCookNotes, fallback: true },
  { label: 'with fallback rows and a notice for oversized Cook Notes', html: fallbackWithNotes.replace('Chill the', 'x'.repeat(MAX_COOK_NOTES_LENGTH + 1)), fallback: true, omitted: true },
  { label: 'with fallback rows and a notice for invalid Cook Notes', html: fallbackWithNotes.replace('Chill the', '&#12;Chill the'), fallback: true, omitted: true },
  { label: 'with original fallback evidence after optional extraction throws', html: fallbackWithNotes.replace('</main>', '<section data-synthetic-failure><h2>Tips</h2><p>Later source evidence.</p></section></main>'), fallback: true, omitted: true, failExtraction: true },
])('executes the bookmarklet through Queue and its authenticated route $label', async ({ html, cookNotes, fallback, omitted, failExtraction }) => {
  vi.useFakeTimers()
  source = new JSDOM(html, { url: nachosQueue.sourceURL, runScripts: 'outside-only' })
  const contentRoot = source.window.document.querySelector('main') || source.window.document.body
  contentRoot.insertAdjacentHTML('beforeend', '<div class="comment"><p class="comment-content">Synthetic private reader tip.</p></div>')
  if (failExtraction) {
    const originalQuery = source.window.Element.prototype.querySelector
    vi.spyOn(source.window.Element.prototype, 'querySelector').mockImplementation(function (this: Element, selector: string) {
      if (selector.startsWith(':scope >') && this.hasAttribute('data-synthetic-failure')) throw new Error('Synthetic optional extraction failure')
      return originalQuery.call(this, selector)
    })
  }
  Object.defineProperty(source.window, 'TextEncoder', { value: TextEncoder })
  Object.defineProperty(window, 'opener', { configurable: true, value: source.window })
  const popup = { closed: false, location: { href: '' }, postMessage: (data: unknown, origin: string) => {
    expect(origin).toBe(BOOKMARKLET_ORIGIN)
    window.dispatchEvent(new MessageEvent('message', { data, source: source!.window as never, origin: new URL(nachosQueue.sourceURL).origin }))
  } }
  vi.spyOn(source.window, 'open').mockImplementation(url => {
    window.history.replaceState({}, '', new URL(String(url)).pathname + new URL(String(url)).search)
    return popup as never
  })
  const ack = vi.spyOn(source.window, 'postMessage').mockImplementation((data, origin) => {
    expect(origin).toBe(new URL(nachosQueue.sourceURL).origin)
    source!.window.dispatchEvent(new source!.window.MessageEvent('message', { data, origin: BOOKMARKLET_ORIGIN, source: popup as never }))
  })
  const request = vi.fn(async (_url, init) => POST(new NextRequest('http://localhost/api/ai-ingest', init)))
  vi.stubGlobal('fetch', request)
  mocks.generateAIObject.mockResolvedValue(fallback ? nachosQueue : { ...nachosQueue, ingredients: ['refried beans'], instructions: ['Cook a different dish.'] })
  source.window.eval(decodeURIComponent(createBookmarklet().replace(/^javascript:/, '')))
  const view = render(<StrictMode><QueuePage /></StrictMode>)
  await act(async () => { vi.advanceTimersByTime(500) })
  expect(request).not.toHaveBeenCalled()
  expect(ack).toHaveBeenCalledTimes(1)
  expect(window.location.search).toBe('')
  mocks.user = { uid: 'synthetic-user', getIdToken: async () => 'MEA-only-token' }
  vi.useRealTimers()
  view.rerender(<StrictMode><QueuePage /></StrictMode>)
  await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledTimes(1))
  const body = JSON.parse(request.mock.calls[0][1].body)
  expect(JSON.stringify(body)).not.toContain('Synthetic private reader tip')
  expect(JSON.stringify(mocks.generateAIObject.mock.calls)).not.toContain('Synthetic private reader tip')
  expect(mocks.addToQueue.mock.calls[0][1].topComments).toContain('Synthetic private reader tip.')
  expect(body.url).toBeUndefined()
  expect(body.sourceURL).toBe(nachosQueue.sourceURL)
  expect(body.html).toContain('scallions')
  if (failExtraction) {
    expect(body.html).toContain('Toast the cumin.')
    expect(body.html).toContain('Later source evidence.')
  } else expect(body.html).not.toMatch(/Toast the cumin|x{100}/)
  expect(body.cookNotes).toBe(cookNotes)
  expect(body).not.toHaveProperty('cookNotesOmitted')
  if (fallback) {
    const { prompt } = mocks.generateAIObject.mock.calls[0][0]
    for (const row of [...nachosQueue.ingredients, ...nachosQueue.instructions]) expect(prompt).toContain(row)
    if (!failExtraction) expect(prompt).not.toMatch(/Toast the cumin|Recipe Tips|x{100}/)
  }
  expect(mocks.safeFetchText).not.toHaveBeenCalled()
  expect(mocks.addToQueue.mock.calls[0][1]).toMatchObject({ ingredients: nachosQueue.ingredients, instructions: nachosQueue.instructions, sourceURL: nachosQueue.sourceURL })
  if (cookNotes === undefined) expect(mocks.addToQueue.mock.calls[0][1]).not.toHaveProperty('cookNotes')
  else expect(mocks.addToQueue.mock.calls[0][1].cookNotes).toBe(cookNotes)
  if (omitted) expect((await screen.findByRole('status')).textContent).toContain('The source Cook Notes could not be copied.')
  else expect(screen.queryByText(/could not be copied/)).toBeNull()
  if (!omitted && !cookNotes) expect(await screen.findByText('No tips or notes found on this page')).toBeTruthy()
  else expect(screen.queryByText('No tips or notes found on this page')).toBeNull()
  expect(JSON.stringify(ack.mock.calls)).not.toContain('MEA-only-token')
})

it('uses the existing Queue error for missing opener and refuses outdated URL-only bookmarklets', async () => {
  const fetch = vi.fn()
  vi.stubGlobal('fetch', fetch)
  mocks.user = { uid: 'synthetic-user', getIdToken: async () => 'token' }
  window.history.replaceState({}, '', `/queue?capture=1&nonce=${'a'.repeat(32)}`)
  const view = render(<QueuePage />)
  expect((await screen.findByRole('alert')).textContent).toContain('source window is unavailable')
  view.unmount()
  window.history.replaceState({}, '', '/queue?ingest=https://recipes.example/old')
  render(<QueuePage />)
  expect((await screen.findByRole('alert')).textContent).toContain('outdated')
  expect(fetch).not.toHaveBeenCalled()
  expect(mocks.addToQueue).not.toHaveBeenCalled()
})

it('accepts a previously saved V1 bookmarklet envelope without optional notes fields', async () => {
  const nonce = 'a'.repeat(32)
  const opener = { postMessage: vi.fn() }
  Object.defineProperty(window, 'opener', { configurable: true, value: opener })
  window.history.replaceState({}, '', `/queue?capture=1&nonce=${nonce}`)
  mocks.user = { uid: 'synthetic-user', getIdToken: async () => 'token' }
  const fetch = vi.fn().mockResolvedValue({ ok: true, json: async () => nachosQueue })
  vi.stubGlobal('fetch', fetch)
  render(<QueuePage />)
  window.dispatchEvent(new MessageEvent('message', {
    source: opener as never,
    origin: new URL(nachosQueue.sourceURL).origin,
    data: { type: 'mea-bookmarklet-capture', version: 1, nonce, sourceURL: nachosQueue.sourceURL, capturedHtml: nachosHtml },
  }))
  expect(await screen.findByText('No tips or notes found on this page')).toBeTruthy()
  expect(opener.postMessage).toHaveBeenCalledOnce()
  expect(mocks.addToQueue).toHaveBeenCalledOnce()
})

it('refreshes the mounted catalog after queue publication', async () => {
  mocks.user = { uid: 'synthetic-user', getIdToken: async () => 'token' }
  mocks.getQueue.mockResolvedValue([{ ...nachosQueue, id: 'synthetic-queue' }])
  render(<QueuePage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Simulate committed publication' }))
  expect(mocks.refetchRecipes).toHaveBeenCalledOnce()
  expect(screen.getByText('Published to your recipes!')).toBeTruthy()
})

it('still shows committed publication if the catalog refresh rejects', async () => {
  mocks.user = { uid: 'synthetic-user', getIdToken: async () => 'token' }
  mocks.getQueue.mockResolvedValue([{ ...nachosQueue, id: 'synthetic-queue' }])
  mocks.refetchRecipes.mockRejectedValueOnce(new Error('Readback unavailable'))
  render(<QueuePage />)
  fireEvent.click(await screen.findByRole('button', { name: 'Simulate committed publication' }))
  expect(screen.getByText('Published to your recipes!')).toBeTruthy()
  expect(mocks.refetchRecipes).toHaveBeenCalledOnce()
})

it('acknowledges a pre-auth replay only once and never sends it to a second owner', async () => {
  const nonce = 'b'.repeat(32)
  const opener = { postMessage: vi.fn() }
  Object.defineProperty(window, 'opener', { configurable: true, value: opener })
  window.history.replaceState({}, '', `/queue?capture=1&nonce=${nonce}`)
  const request = vi.fn().mockResolvedValue(Response.json(nachosQueue))
  vi.stubGlobal('fetch', request)
  const view = render(<QueuePage />)
  const replay = () => window.dispatchEvent(new MessageEvent('message', {
    source: opener as never, origin: new URL(nachosQueue.sourceURL).origin,
    data: { type: 'mea-bookmarklet-capture', version: 1, nonce, sourceURL: nachosQueue.sourceURL, capturedHtml: nachosHtml },
  }))
  await act(async () => { replay(); replay() })
  expect(opener.postMessage).toHaveBeenCalledOnce()
  expect(request).not.toHaveBeenCalled()
  expect(window.location.search).toBe('')
  mocks.user = { uid: 'first', getIdToken: async () => 'synthetic' }
  view.rerender(<QueuePage />)
  await waitFor(() => expect(mocks.addToQueue).toHaveBeenCalledOnce())
  mocks.user = { uid: 'second', getIdToken: async () => 'other' }
  view.rerender(<QueuePage />)
  await act(async () => { replay() })
  expect(mocks.addToQueue.mock.calls.map(args => args[0])).toEqual(['first'])
  expect(request).toHaveBeenCalledOnce()
})

it('rejects stale queue reads after an owner switch', async () => {
  const first = Promise.withResolvers<unknown[]>()
  mocks.getQueue.mockReturnValueOnce(first.promise).mockResolvedValueOnce([])
  mocks.user = { uid: 'first', getIdToken: async () => 'first' }
  const view = render(<QueuePage />)
  mocks.user = { uid: 'second', getIdToken: async () => 'second' }
  view.rerender(<QueuePage />)
  await screen.findByText('Queue is empty')
  await act(async () => first.resolve([{ ...nachosQueue, id: 'stale' }]))
  expect(screen.queryByText('Simulate committed publication')).toBeNull()
  expect(screen.getByText('Queue is empty')).toBeTruthy()
})

it('keeps setup visible during a read failure and recovers on explicit retry', async () => {
  mocks.user = { uid: 'member', getIdToken: async () => 'member' }
  mocks.getQueue.mockRejectedValueOnce(new Error('Offline'))
  render(<QueuePage />)
  await screen.findByRole('alert')
  expect(screen.getByRole('button', { name: 'Copy bookmarklet code' })).toBeTruthy()
  expect(screen.queryByText('Queue is empty')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
  await screen.findByText('Queue is empty')
  expect(mocks.getQueue).toHaveBeenCalledTimes(2)
})
