// @vitest-environment jsdom
// R14: final usability refinements that need their own harness (skip link, History first use,
// the private editor sheet and shared Recharts containment).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import type { Recipe } from '@/types/recipe'

const mocks = vi.hoisted(() => ({
  weeks: [] as unknown[],
  user: { uid: 'u1', email: 'cook@example.test' } as null | { uid: string; email: string },
}))
vi.mock('next/navigation', () => ({ usePathname: () => '/recipes' }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: mocks.user, signIn: vi.fn(), signOut: vi.fn() }) }))
vi.mock('@/hooks/useAdminAccess', () => ({ useAdminAccess: () => ({ checked: true, isAdmin: false }) }))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => null }))
vi.mock('@/components/AppDataProvider', () => ({ useAppData: () => ({
  cookingHistory: mocks.weeks, cookingHistoryLoading: false, cookingHistoryError: '', refetchCookingHistory: vi.fn(),
  metas: {}, metasError: '', refetchMetas: vi.fn(), recipes: [], recipesError: '', refetchRecipes: vi.fn(),
}) }))
vi.mock('@/lib/userdata', () => ({ saveRecipeMeta: vi.fn() }))
vi.mock('@/lib/recipes', () => ({ updateRecipeServings: vi.fn() }))

import Navigation from '@/components/Navigation'
import HistoryPage from '@/app/history/page'
import RecipeEditModal from '@/components/RecipeEditModal'

beforeEach(() => { mocks.weeks = []; mocks.user = { uid: 'u1', email: 'cook@example.test' } })
afterEach(() => { cleanup(); window.history.replaceState({}, '', '/') })

describe('skip link', () => {
  it('is the first control, moves focus into main and never rewrites the URL hash', () => {
    const main = document.createElement('main')
    document.body.append(main)
    window.history.replaceState({ keep: true }, '', '/discover#choose')
    try {
      render(<Navigation />)
      const link = screen.getByRole('link', { name: 'Skip to main content' })
      expect(document.querySelector('a, button')).toBe(link)
      fireEvent.click(link)
      expect(document.activeElement).toBe(main)
      expect(main.getAttribute('tabindex')).toBe('-1')
      expect(window.location.hash).toBe('#choose')
      expect(window.history.state).toEqual({ keep: true })
    } finally { main.remove() }
  })

  it('does nothing harmful when a page has no main landmark', () => {
    render(<Navigation />)
    expect(() => fireEvent.click(screen.getByRole('link', { name: 'Skip to main content' }))).not.toThrow()
  })
})

describe('History first use', () => {
  it('puts the guidance and its next action before empty metrics', () => {
    render(<HistoryPage />)
    const heading = screen.getByRole('heading', { name: 'No cooking history yet' })
    const next = screen.getByRole('link', { name: 'Open meal plan' })
    expect(next.getAttribute('href')).toBe('/plan')
    const metrics = screen.getByText('Total cooked')
    expect(heading.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(next.compareDocumentPosition(metrics) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy()
  })

  it('shows no first-use guidance once something has been cooked', () => {
    mocks.weeks = [{ weekID: '2026-12-14', cookedRecipeIDs: ['a'] }]
    render(<HistoryPage />)
    expect(screen.queryByRole('heading', { name: 'No cooking history yet' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Open meal plan' })).toBeNull()
  })
})

describe('private recipe editor sheet', () => {
  const recipe = { id: 'r', recipeID: 'r', title: 'Test', content: 'INGREDIENTS\n1 egg\n\nINSTRUCTIONS\nCook.', category: 'Sides', cuisine: 'test', imageURL: '', sourceURL: '', sourceFile: '', labels: '', hasImage: '', created: '', modified: '' } as Recipe
  const open = () => render(<RecipeEditModal recipe={recipe} meta={null} onClose={vi.fn()} onSaved={vi.fn()} />)

  it('keeps Save and Cancel together outside the scrolling fields', () => {
    open()
    const dialog = screen.getByRole('dialog')
    const save = within(dialog).getByRole('button', { name: /^Save/ })
    const foot = save.closest('.recipe-editor-foot')!
    expect(foot).toBeTruthy()
    expect(within(foot as HTMLElement).getByRole('button', { name: /Cancel/ })).toBeTruthy()
    const body = dialog.querySelector('.recipe-editor-body')!
    expect(body.contains(save)).toBe(false)
    expect(body.querySelector('input,textarea,select')).toBeTruthy()
  })

  it('keeps the unsaved-changes warning inside the pinned footer where it cannot be scrolled away', () => {
    open()
    fireEvent.change(screen.getAllByRole('textbox')[0], { target: { value: 'Changed' } })
    fireEvent.click(screen.getByRole('button', { name: 'Close edit recipe' }))
    const warning = screen.getByText('You have unsaved changes. Discard them?')
    expect(warning.closest('.recipe-editor-foot')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeTruthy()
  })

  it('does not widen at desktop sizes: one explicit max width, not two competing ones', () => {
    open()
    const classes = screen.getByRole('dialog').className
    expect(classes.match(/max-w-/g)).toHaveLength(1)
  })
})

describe('chart containment', () => {
  it('contains a stale Recharts tooltip wrapper so a narrower window cannot widen the document', () => {
    const css = readFileSync('app/globals.css', 'utf8')
    expect(css).toMatch(/\.recharts-wrapper\s*\{[^}]*overflow:\s*hidden/)
    expect(css).toMatch(/\.recharts-wrapper\s*\{[^}]*max-width:\s*100%/)
  })
})
