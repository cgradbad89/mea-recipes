// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import CalorieBalance from '@/components/CalorieBalance'

it('keeps intake visible when expenditure exceeds intake', () => {
  render(<CalorieBalance consumed={400} baselineCalories={1500} activeCalories={100} hasActiveData />)
  expect(screen.getByText('400 calories eaten')).toBeTruthy()
  expect(screen.getByText('1600 calories burned')).toBeTruthy()
})
