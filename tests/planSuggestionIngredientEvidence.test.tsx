// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PlanSuggestionIngredientEvidence from '@/components/PlanSuggestionIngredientEvidence'
import type { IngredientOverlapItem, RecipeIngredientOverlapResult } from '@/lib/recipeIngredientOverlap'

const ingredient = (name: string, identity = name): IngredientOverlapItem =>
  ({ identity, name, category: 'Produce', weight: 3 })
const supportingIngredient = (name: string, identity = name): IngredientOverlapItem =>
  ({ identity, name, category: 'Sauces & Condiments', weight: 1 })

const lime = ingredient('Lime', 'lime')
const pepper = ingredient('red bell peppers, sliced', 'red bell pepper sliced')
const basil = ingredient('Thai Basil', 'thai basil')
const moreThanSix = ['Lime', 'Cilantro', 'Avocado', 'Red onion', 'Squash', 'Spinach', 'Zucchini', 'Corn tortillas'].map(name => ingredient(name))

function overlap(sharedIngredients: IngredientOverlapItem[], additionalIngredients: IngredientOverlapItem[] = []): RecipeIngredientOverlapResult {
  return {
    recipeId: 'recipe-fixture-id',
    title: 'Recipe title',
    sharedIngredients,
    additionalIngredients,
    sharedIngredientCount: sharedIngredients.length,
    weightedOverlapScore: 347,
    weightedCoverage: 0.625,
  }
}

function show(result: RecipeIngredientOverlapResult, planHasMeaningfulIngredients = true) {
  return render(<PlanSuggestionIngredientEvidence overlap={result} planHasMeaningfulIngredients={planHasMeaningfulIngredients} />)
}

function disclosure(label: string) {
  const summary = screen.getByText(label, { selector: 'summary' })
  const details = summary.closest('details') as HTMLDetailsElement
  return { summary, details }
}

const listNames = (name: string) => within(screen.getByRole('list', { name }))
  .getAllByRole('listitem').map(item => item.textContent)
const initialNames = () => listNames('Priority ingredient matches')

const pork = ingredient('Pork shoulder', 'pork shoulder')
const cabbage = ingredient('Cabbage', 'cabbage')
const seasonings = ['Soy sauce', 'Rice vinegar', 'Sesame oil', 'Honey', 'Garlic clove, grated', 'Sesame seeds']
  .map(name => supportingIngredient(name))

afterEach(cleanup)

describe('PlanSuggestionIngredientEvidence', () => {
  it('displays a singular priority match count', () => {
    show(overlap([lime]))
    expect(screen.getByText('1 priority ingredient match')).toBeTruthy()
  })

  it('displays the plural count for multiple priority matches', () => {
    show(overlap([lime, pepper]))
    expect(screen.getByText('2 priority ingredient matches')).toBeTruthy()
  })

  it('uses the engine’s literal names in candidate order', () => {
    show(overlap([pepper, lime, basil]))
    expect(initialNames()).toEqual(['red bell peppers, sliced', 'Lime', 'Thai Basil'])
  })

  it('shows the first six tags and a collapsed count for the remaining shared names', () => {
    show(overlap(moreThanSix))
    expect(screen.getByText('8 priority ingredient matches')).toBeTruthy()
    expect(initialNames()).toEqual(moreThanSix.slice(0, 6).map(item => item.name))
    expect(disclosure('2 more priority ingredients').details.open).toBe(false)
  })

  it('uses a singular label for a seventh shared ingredient', () => {
    show(overlap(moreThanSix.slice(0, 7)))
    expect(disclosure('1 more priority ingredient').details.open).toBe(false)
  })

  it('reveals all remaining shared names in an independent disclosure', () => {
    show(overlap(moreThanSix, [ingredient('Black beans')]))
    const remaining = disclosure('2 more priority ingredients')
    fireEvent.click(remaining.summary)
    expect(remaining.details.open).toBe(true)
    expect(listNames('More priority ingredient matches')).toEqual(['Zucchini', 'Corn tortillas'])
    expect(disclosure('1 unmatched ingredient').details.open).toBe(false)
  })

  it('uses a singular additional count and starts collapsed', () => {
    show(overlap([lime], [pepper]))
    expect(disclosure('1 unmatched ingredient').details.open).toBe(false)
  })

  it('uses a plural additional count and shows every name when expanded', () => {
    show(overlap([lime], [basil, pepper]))
    const additional = disclosure('2 unmatched ingredients')
    fireEvent.click(additional.summary)
    expect(additional.details.open).toBe(true)
    expect(within(screen.getByRole('list', { name: 'Unmatched ingredients' })).getAllByRole('listitem')
      .map(item => item.textContent)).toEqual(['Thai Basil', 'red bell peppers, sliced'])
  })

  it('defines unmatched ingredients in terms of the plan’s recipe lists', () => {
    show(overlap([lime], [basil]))
    fireEvent.click(disclosure('1 unmatched ingredient').summary)
    expect(screen.getByText('No matching ingredient was identified in your planned recipes.')).toBeTruthy()
  })

  it('describes a positive match with no unmatched ingredients', () => {
    const { container } = show(overlap([lime]))
    expect(screen.getByText('All matchable non-staple ingredients have a match in your plan.')).toBeTruthy()
    expect(container.querySelector('details')).toBeNull()
  })

  it('distinguishes a valid zero-overlap comparison and keeps unmatched ingredients available', () => {
    show(overlap([], [lime]))
    expect(screen.getByText('No shared non-staple ingredients found.')).toBeTruthy()
    fireEvent.click(disclosure('1 unmatched ingredient').summary)
    expect(within(screen.getByRole('list', { name: 'Unmatched ingredients' })).getByText('Lime')).toBeTruthy()
  })

  it('shows only unavailable candidate evidence for two empty lists', () => {
    const { container } = show(overlap([]))
    expect(container.textContent).toBe('No matchable non-staple ingredients found for this recipe.')
    expect(container.querySelector('summary')).toBeNull()
  })

  it('gives unavailable plan evidence precedence over apparent positive overlap', () => {
    const { container } = show(overlap([lime], [pepper]), false)
    expect(container.textContent).toBe('Ingredient comparison unavailable for this week’s plan.')
  })

  it('gives unavailable plan evidence precedence when the candidate is also unavailable', () => {
    const { container } = show(overlap([]), false)
    expect(container.textContent).toBe('Ingredient comparison unavailable for this week’s plan.')
  })

  it('gives unavailable plan evidence precedence over additional-only candidate evidence', () => {
    const { container } = show(overlap([], [basil]), false)
    expect(container.textContent).toBe('Ingredient comparison unavailable for this week’s plan.')
  })

  it('preserves long exact names and provides wrapping in tags and lists', () => {
    const longName = 'longunbrokeningredient'.repeat(12)
    const additionalName = longName + ' alternative'
    show(overlap([ingredient(longName)], [ingredient(additionalName)]))
    fireEvent.click(disclosure('1 unmatched ingredient').summary)
    for (const name of [longName, additionalName]) {
      const item = screen.getByText(name, { exact: true })
      expect(item.textContent).toBe(name)
      expect(item.classList.contains('[overflow-wrap:anywhere]')).toBe(true)
    }
  })

  it('reuses tag nodes when stable ingredient identities are reordered or renamed', () => {
    const { rerender } = show(overlap([lime, basil]))
    const tag = screen.getByText('Lime')
    rerender(<PlanSuggestionIngredientEvidence
      overlap={overlap([basil, { ...lime, name: 'Persian Lime' }])}
      planHasMeaningfulIngredients
    />)
    expect(screen.getByText('Persian Lime')).toBe(tag)
  })

  it('exposes one focusable native summary per disclosure without duplicate ARIA state', () => {
    show(overlap(moreThanSix, [pepper]))
    for (const label of ['2 more priority ingredients', '1 unmatched ingredient']) {
      const { summary, details } = disclosure(label)
      expect(details.firstElementChild).toBe(summary)
      summary.focus()
      expect(document.activeElement).toBe(summary)
      expect(summary.hasAttribute('aria-expanded')).toBe(false)
    }
  })

  it('separates priority matches from other shared ingredients, priority first (owner example)', () => {
    const { container } = show(overlap([...seasonings.slice(0, 2), pork, ...seasonings.slice(2, 4), cabbage]))
    expect(screen.getByText('2 priority ingredient matches')).toBeTruthy()
    expect(initialNames()).toEqual(['Pork shoulder', 'Cabbage'])
    const other = disclosure('4 other shared ingredients')
    expect(other.details.open).toBe(false)
    fireEvent.click(other.summary)
    expect(listNames('Other shared ingredients')).toEqual(['Soy sauce', 'Rice vinegar', 'Sesame oil', 'Honey'])
    const text = container.textContent!
    expect(text.indexOf('Pork shoulder')).toBeLessThan(text.indexOf('Soy sauce'))
  })

  it('states the absence of priority matches and still shows every supporting match', () => {
    show(overlap(seasonings))
    expect(screen.getByText('No priority ingredient matches.')).toBeTruthy()
    expect(screen.getByText('6 other shared ingredients')).toBeTruthy()
    expect(listNames('Other shared ingredients')).toEqual(seasonings.map(item => item.name))
    expect(screen.queryByRole('list', { name: 'Priority ingredient matches' })).toBeNull()
    expect(screen.queryByText(/other shared ingredient/, { selector: 'summary' })).toBeNull()
  })

  it('uses singular supporting copy and keeps more than six supporting names reachable', () => {
    show(overlap([supportingIngredient('Honey')]))
    expect(screen.getByText('1 other shared ingredient')).toBeTruthy()
    cleanup()
    const many = [...seasonings, supportingIngredient('Mirin'), supportingIngredient('Ketchup')]
    show(overlap(many))
    expect(screen.getByText('8 other shared ingredients')).toBeTruthy()
    const more = disclosure('2 more other shared ingredients')
    fireEvent.click(more.summary)
    expect(listNames('More other shared ingredients')).toEqual(['Mirin', 'Ketchup'])
  })

  it('shows only the priority group when there are no supporting matches', () => {
    show(overlap([pork, cabbage], [supportingIngredient('Soy sauce')]))
    expect(screen.getByText('2 priority ingredient matches')).toBeTruthy()
    expect(screen.queryByText(/other shared ingredient/)).toBeNull()
    expect(disclosure('1 unmatched ingredient').details.open).toBe(false)
  })

  it('keeps unmatched disclosure, focusable summaries and copy free of pantry claims with mixed evidence', () => {
    const { container } = show(overlap([pork, ...seasonings], [basil, pepper]))
    for (const label of ['6 other shared ingredients', '2 unmatched ingredients']) {
      const { summary, details } = disclosure(label)
      expect(details.firstElementChild).toBe(summary)
      summary.focus()
      expect(document.activeElement).toBe(summary)
    }
    expect(container.textContent).not.toMatch(/you have|available in your pantry|in stock|leftover|weight|score/i)
  })

  it('preserves long names in priority and supporting groups with wrapping', () => {
    const longName = 'longunbrokeningredient'.repeat(12)
    show(overlap([ingredient(longName), supportingIngredient(longName + ' sauce')]))
    fireEvent.click(disclosure('1 other shared ingredient').summary)
    for (const name of [longName, longName + ' sauce']) {
      expect(screen.getByText(name, { exact: true }).classList.contains('[overflow-wrap:anywhere]')).toBe(true)
    }
  })

  it('keeps scores, coverage, and ingredient identity keys out of rendered copy', () => {
    const { container } = show(overlap([ingredient('Lime', 'private-identity')]))
    expect(container.textContent).not.toMatch(/347|0\.625|62\.5%|score|coverage|private-identity|recipe-fixture-id/i)
  })
})

it('describes complete recipe-list matching without implying pantry availability or a purchase', () => {
  show(overlap([lime]))
  expect(screen.getByText('All matchable non-staple ingredients have a match in your plan.')).toBeTruthy()
  expect(screen.queryByText(/additional ingredient|need to buy|available in your pantry/i)).toBeNull()
})
