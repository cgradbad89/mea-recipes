// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

const state = vi.hoisted(() => ({ pathname: '/recipes/example', admin: false, checked: true, signIn: vi.fn(), signOut: vi.fn(), user: null as null | { email: string } }))
vi.mock('next/navigation', () => ({ usePathname: () => state.pathname }))
vi.mock('@/lib/AuthContext', () => ({ useAuth: () => ({ user: state.user, signIn: state.signIn, signOut: state.signOut }) }))
vi.mock('@/hooks/useAdminAccess', () => ({ useAdminAccess: () => ({ checked: state.checked, isAdmin: state.admin }) }))
vi.mock('@/components/AddRecipeModal', () => ({ default: () => <div role="dialog">Add recipe</div> }))
import Navigation from '@/components/Navigation'
import StarRating from '@/components/StarRating'

afterEach(() => { cleanup(); state.pathname = '/recipes/example'; state.user = null; state.admin = false; state.checked = true })

describe('Warm Pantry navigation', () => {
  const openMore = () => fireEvent.click(screen.getByRole('button', { name: 'More' }))
  it('exposes one primary navigation and all eight routes including the current nested recipe', () => {
    render(<Navigation />)
    const nav = screen.getByRole('navigation', { name: 'Main navigation' })
    expect(screen.getAllByRole('navigation')).toHaveLength(1)
    expect(within(nav).getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/recipes', '/plan', '/grocery', '/nutrition'])
    expect(within(nav).getByRole('link', { name: 'Recipes' }).getAttribute('aria-current')).toBe('page')
    openMore()
    const more = within(screen.getByRole('dialog', { name: 'More navigation' }))
    expect(more.getAllByRole('link').map(a => a.getAttribute('href'))).toEqual(['/discover', '/discover#choose', '/queue', '/insights', '/history'])
    expect(more.getByRole('button', { name: 'Add recipe' })).toBeTruthy()
  })
  it('marks history inside More and at its trigger', () => {
    state.pathname = '/history'
    render(<Navigation />)
    openMore()
    expect(screen.getByRole('button', { name: 'More' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Cooking history' }).getAttribute('aria-current')).toBe('page')
  })
  it('marks grocery and withholds mapping review for signed out and ordinary users', () => {
    state.pathname = '/grocery'
    const view = render(<Navigation />)
    expect(screen.getByRole('link', { name: 'Grocery' }).getAttribute('aria-current')).toBe('page')
    expect(screen.queryByText('Mapping Review')).toBeNull()
    state.user = { email: 'sample@example.test' }
    view.rerender(<Navigation />)
    fireEvent.click(screen.getByLabelText('Account'))
    expect(screen.queryByText('Mapping Review')).toBeNull()
    expect(screen.getByText('Set up password login')).toBeTruthy()
  })
  it('requires checked admin access before exposing the account review link', () => {
    state.user = { email: 'sample@example.test' }
    state.admin = true
    state.checked = false
    const view = render(<Navigation />)
    fireEvent.click(screen.getByLabelText('Account'))
    expect(screen.queryByText('Mapping Review')).toBeNull()
    state.checked = true
    view.rerender(<Navigation />)
    expect(screen.getByRole('link', { name: 'Mapping Review' }).getAttribute('href')).toBe('/mapping-review')
  })
  it('keeps sign-in directly available', () => {
    render(<Navigation />)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with Google' }))
    expect(state.signIn).toHaveBeenCalledOnce()
  })
  it('requires a second action to sign out and permits cancellation', () => {
    state.user = { email: 'sample@example.test' }
    render(<Navigation />)
    fireEvent.click(screen.getByLabelText('Account'))
    fireEvent.click(screen.getByText('Sign out'))
    fireEvent.click(screen.getByText('Cancel'))
    expect(state.signOut).not.toHaveBeenCalled()
    fireEvent.click(screen.getByText('Sign out'))
    fireEvent.click(screen.getByText('Sign out'))
    expect(state.signOut).toHaveBeenCalledOnce()
  })
  it('wraps both ways inside More and restores the trigger on Escape', () => {
    render(<Navigation />)
    openMore()
    const close = screen.getByRole('button', { name: 'Close' })
    expect(document.activeElement).toBe(close)
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add recipe' }))
    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(close)
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('transfers from More to Add without stacking two modals', () => {
    render(<Navigation />)
    openMore()
    fireEvent.click(screen.getByRole('button', { name: 'Add recipe' }))
    expect(screen.getByRole('dialog', { hidden: true }).textContent).toBe('Add recipe')
  })
  it('marks nested queue routes without matching unrelated prefixes', () => {
    state.pathname = '/queue/item'
    const view = render(<Navigation />)
    const trigger = screen.getByRole('button', { name: 'More' })
    expect(trigger.getAttribute('aria-current')).toBe('page')
    state.pathname = '/queue-other'
    view.rerender(<Navigation />)
    expect(trigger.hasAttribute('aria-current')).toBe(false)
  })
})

describe('rating accessibility', () => {
  it('names rating controls and lets keyboard users select whole and half stars', () => {
    const onChange = vi.fn()
    const { rerender } = render(<StarRating value={0} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Set rating to 3 stars' }), { detail: 0 })
    expect(onChange).toHaveBeenCalledWith(3)
    rerender(<StarRating value={3} onChange={onChange} />)
    fireEvent.keyDown(screen.getByRole('button', { name: 'Set rating to 3 stars' }), { key: 'ArrowRight' })
    expect(onChange).toHaveBeenCalledWith(3.5)
  })
})

it('opens the same local chooser from More on Discover and dismisses the navigation modal', () => {
  state.pathname = '/discover'
  window.history.replaceState({}, '', '/discover#new-ideas')
  render(<Navigation />)
  fireEvent.click(screen.getByRole('button', { name: 'More' }))
  const choose = screen.getByRole('link', { name: 'Help me choose' })
  expect(choose.getAttribute('href')).toBe('/discover#choose')
  fireEvent.click(choose)
  expect(location.hash).toBe('#choose')
  expect(screen.queryByRole('dialog')).toBeNull()
  window.history.replaceState({}, '', '/')
})
