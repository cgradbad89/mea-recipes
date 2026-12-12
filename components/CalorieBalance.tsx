import { formatNutrient } from '@/lib/nutrition'

interface CalorieBalanceProps {
  consumed: number
  baselineCalories: number
  activeCalories: number
  hasActiveData: boolean
  activeDays?: number
  totalDays?: number
}

/** Shared calorie breakdown for Today and Insights. */
export default function CalorieBalance({
  consumed,
  baselineCalories,
  activeCalories,
  hasActiveData,
  activeDays,
  totalDays,
}: CalorieBalanceProps) {
  const burned = baselineCalories > 0 || hasActiveData ? Math.round(baselineCalories + activeCalories) : null
  const coverage = typeof activeDays === 'number' && typeof totalDays === 'number'
    ? ` · active data ${activeDays}/${totalDays} days`
    : ''

  return (
    <div className="mt-5 pt-4 border-t border-border text-xs font-body text-muted">
      <div className="flex justify-center items-center gap-3 flex-wrap">
        <span>{Math.round(consumed)} calories eaten</span>
        <span>{burned === null ? 'Calories burned unavailable' : `${burned} calories burned`}</span>
      </div>
      <p className="text-center text-faint mt-2">
        Baseline {formatNutrient('calories', baselineCalories)} · Active {hasActiveData ? formatNutrient('calories', activeCalories) : '—'}{coverage}
      </p>
      {!hasActiveData && (
        <p className="text-center text-amber/80 mt-1">Active calorie data is unavailable.{baselineCalories > 0 ? ' Burn uses the baseline only.' : ''}</p>
      )}
    </div>
  )
}
