// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ActiveCookingMethods, CookingMethodFilter, CookingMethodPicker, useCookingMethodDraft } from '@/components/CookingMethodPicker'
import { COOKING_METHOD_LABELS } from '@/lib/cookingMethods'

afterEach(cleanup)

const checkbox = (name: string) => screen.getByRole<HTMLInputElement>('checkbox', { name })

describe('CookingMethodPicker', () => {
  it('renders four labeled native checkboxes in a named group', () => {
    render(<CookingMethodPicker value={[]} onChange={vi.fn()} />)
    const group = screen.getByRole('group', { name: 'Cooking Method' })
    expect(within(group).getAllByRole('checkbox').map(input => input.closest('label')?.textContent))
      .toEqual(Object.values(COOKING_METHOD_LABELS))
  })

  it('adds a method in canonical order', () => {
    const onChange = vi.fn()
    render(<CookingMethodPicker value={['grill']} onChange={onChange} />)
    fireEvent.click(checkbox('Instant Pot / Pressure Cooker'))
    expect(onChange).toHaveBeenCalledWith(['pressure_cooker', 'grill'])
  })

  it('emits an explicit empty selection when the last method is unchecked', () => {
    const onChange = vi.fn()
    render(<CookingMethodPicker value={['air_fryer']} onChange={onChange} />)
    fireEvent.click(checkbox('Air Fryer'))
    expect(onChange).toHaveBeenCalledWith([])
  })

  it('supplies counts including zero as linked descriptions', () => {
    render(<CookingMethodPicker value={[]} onChange={vi.fn()} counts={{ grill: 4 }} />)
    const description = (name: string) => document.getElementById(checkbox(name).getAttribute('aria-describedby')!)?.textContent
    expect(description('Grill')).toBe('4 recipes')
    expect(description('Slow Cooker')).toBe('0 recipes')
  })

  it('links a suggestion to its one-based instruction step in the interface', () => {
    render(<CookingMethodPicker value={[]} onChange={vi.fn()} suggestions={[{ method: 'grill', stepIndex: 2 }]} />)
    const note = document.getElementById(checkbox('Grill').getAttribute('aria-describedby')!)
    expect(note?.textContent).toBe('Suggested · Step 3')
    expect(checkbox('Grill').checked).toBe(false)
  })

  it('disables the related controls together when saving', () => {
    render(<CookingMethodPicker value={['grill']} onChange={vi.fn()} onReset={vi.fn()} disabled />)
    expect(checkbox('Grill').matches(':disabled')).toBe(true)
    expect(screen.getByRole('button', { name: 'Reset cooking methods' }).matches(':disabled')).toBe(true)
  })

  it('exposes field reset only when provided', () => {
    const onReset = vi.fn()
    const view = render(<CookingMethodPicker value={[]} onChange={vi.fn()} />)
    expect(screen.queryByRole('button', { name: 'Reset cooking methods' })).toBeNull()
    view.rerender(<CookingMethodPicker value={[]} onChange={vi.fn()} onReset={onReset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset cooking methods' }))
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('includes the number selected inside the native disclosure', () => {
    render(<CookingMethodFilter value={['air_fryer', 'grill']} onChange={vi.fn()} counts={{}} />)
    expect(screen.getByText('Cooking Method (2)').tagName).toBe('SUMMARY')
  })

  it('provides individual and group clear actions outside the disclosure', () => {
    const onChange = vi.fn()
    render(<ActiveCookingMethods value={['pressure_cooker', 'grill']} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Remove Pressure Cooker filter' }))
    fireEvent.click(screen.getByRole('button', { name: 'Clear cooking methods' }))
    expect(onChange.mock.calls).toEqual([[['grill']], [[]]])
  })
})

describe('draft review', () => {
  function Draft({ instructions }: { instructions: string[] }) {
    const draft = useCookingMethodDraft(instructions)
    return <><CookingMethodPicker {...draft.picker} />
      {draft.needsReview && <p role="status">Review methods</p>}
      <output>{draft.confirmed === undefined ? 'Unconfirmed' : JSON.stringify(draft.confirmed)}</output>
    </>
  }

  it('updates untouched suggestions when instructions change', () => {
    const view = render(<Draft instructions={['Air fry for 6 minutes.']} />)
    expect(checkbox('Air Fryer').checked).toBe(true)
    expect(screen.getByText('Unconfirmed')).toBeTruthy()
    view.rerender(<Draft instructions={['Grill the vegetables until charred.']} />)
    expect(checkbox('Air Fryer').checked).toBe(false)
    expect(checkbox('Grill').checked).toBe(true)
  })

  it('keeps manual selections, including empty ones, when evidence changes', () => {
    const view = render(<Draft instructions={['Air fry for 6 minutes.']} />)
    fireEvent.click(checkbox('Air Fryer'))
    view.rerender(<Draft instructions={['Grill for 6 minutes.']} />)
    expect(screen.getByText('[]')).toBeTruthy()
    expect(screen.getByText('Review methods')).toBeTruthy()
    expect(checkbox('Grill').checked).toBe(false)
  })
})
