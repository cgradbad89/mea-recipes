// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import HistoryPage from '@/app/history/page'

const state = vi.hoisted(() => ({ uid: 'A', loading: false, width: 316 }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: { uid: state.uid }, loading: false }) }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  cookingHistory: [], cookingHistoryLoading: state.loading, recipes: [], metas: {},
}) }))
vi.mock('@/components/SignInPrompt', () => ({ default: () => null }))
vi.mock('@/components/RecipeImage', () => ({ default: () => null }))

const port = () => screen.getAllByRole('img')[51].parentElement!.parentElement!
function remember(memory?: unknown) {
  history.replaceState({ __NA: true, other: { untouched: 42 }, historyHeatmap: memory }, '', '/history')
}
beforeEach(() => {
  state.uid = 'A'
  state.width = 316
  state.loading = false
  remember()
  vi.useFakeTimers()
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockImplementation(() => state.width)
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(932)
})
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.useRealTimers(); vi.unstubAllGlobals() })

it('positions all 52 weeks on the latest one after loading, without moving focus', () => {
  state.loading = true
  const view = render(<HistoryPage />)
  expect(screen.queryByRole('img')).toBeNull()
  const focus = document.activeElement
  state.loading = false
  view.rerender(<HistoryPage />)
  expect(screen.getAllByRole('img')).toHaveLength(52)
  expect(port().scrollLeft).toBe(616)
  expect(document.activeElement).toBe(focus)
})

it('leaves a non-overflowing desktop at zero and does not snap after a resize', () => {
  state.width = 1200
  const view = render(<HistoryPage />)
  expect(port().scrollLeft).toBe(0)
  state.width = 316
  fireEvent.resize(window)
  view.rerender(<HistoryPage />)
  expect(port().scrollLeft).toBe(0)
})

it('restores a finite owner offset, preserving zero and clamping overshoot', () => {
  for (const scrollLeft of [137, 0, 2048]) {
    remember({ uid: 'A', scrollLeft })
    const view = render(<HistoryPage />)
    expect(port().scrollLeft).toBe(Math.min(scrollLeft, 616))
    view.unmount()
  }
})

it('ignores foreign, malformed and unavailable memory and isolates direct switches', () => {
  for (const scrollLeft of [NaN, -1, Infinity, '100', null]) {
    remember({ uid: 'A', scrollLeft })
    const view = render(<HistoryPage />)
    expect(port().scrollLeft).toBe(616)
    view.unmount()
  }
  remember({ uid: 'A', scrollLeft: 123 })
  const view = render(<HistoryPage />)
  state.loading = true
  state.uid = 'B'
  view.rerender(<HistoryPage />)
  expect(history.state.historyHeatmap).toBeUndefined()
  state.uid = 'A'
  state.loading = false
  view.rerender(<HistoryPage />)
  expect(port().scrollLeft).toBe(616)
  remember({ uid: 'A', scrollLeft: 123 })
  state.uid = 'B'
  view.rerender(<HistoryPage />)
  expect(port().scrollLeft).toBe(616)
  view.unmount()
  vi.spyOn(History.prototype, 'state', 'get').mockImplementation(() => { throw Error('blocked') })
  render(<HistoryPage />)
  expect(port().scrollLeft).toBe(616)
  fireEvent.scroll(port())
})

it('coalesces manual moves, preserves Next state and keeps the position through refresh and remount', () => {
  const view = render(<HistoryPage />)
  const write = vi.spyOn(history, 'replaceState')
  const el = port()
  for (let i = 0; i <= 80; i++) {
    el.scrollLeft = i
    fireEvent.scroll(el)
  }
  act(() => vi.advanceTimersByTime(500))
  expect(write.mock.calls.length).toBeLessThanOrEqual(2)
  expect(history.state).toEqual({ __NA: true, other: { untouched: 42 }, historyHeatmap: { uid: 'A', scrollLeft: 80 } })
  view.rerender(<HistoryPage />)
  expect(port().scrollLeft).toBe(80)
  view.unmount()
  render(<HistoryPage />)
  expect(port().scrollLeft).toBe(80)
})

it('flushes at link activation and never writes a pending update to the next entry', () => {
  const view = render(<HistoryPage />)
  const el = port()
  el.scrollLeft = 321
  fireEvent.scroll(el)
  el.scrollLeft = 45
  const link = screen.getByRole('link', { name: 'Open meal plan' })
  link.addEventListener('click', event => event.preventDefault())
  fireEvent.click(link)
  expect(history.state.historyHeatmap).toEqual({ uid: 'A', scrollLeft: 45 })
  el.scrollLeft = 60
  fireEvent.scroll(el)
  history.pushState({ recipe: true }, '', '/recipes/test')
  act(() => vi.advanceTimersByTime(500))
  view.unmount()
  expect(history.state).toEqual({ recipe: true })
})

it('waits for measurable geometry and disconnects the observer after initialization', () => {
  state.width = 0
  let measure!: () => void
  const disconnect = vi.fn()
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { measure = callback }
    observe() {}
    disconnect = disconnect
  })
  render(<HistoryPage />)
  expect(port().scrollLeft).toBe(0)
  state.width = 316
  act(() => measure())
  expect(port().scrollLeft).toBe(616)
  expect(disconnect).toHaveBeenCalled()
})
