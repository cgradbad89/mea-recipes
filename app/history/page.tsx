'use client'

import { displayRecipeTitle } from '@/lib/utils'
import SignInPrompt from '@/components/SignInPrompt'

import { useLayoutEffect, useMemo, useRef } from 'react'
import Link from 'next/link'
import { useAuth } from '@/lib/AuthContext'
import { useAppData } from '@/components/AppDataProvider'
import { weekIDFromDate, cookingStreaks } from '@/lib/weekDates'
import { Flame, ChefHat, TrendingUp, Calendar, Loader2 } from 'lucide-react'
import RecipeImage from '@/components/RecipeImage'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import type { Recipe } from '@/types/recipe'

function parseWeekStart(iso: string): Date {
  return new Date(iso + 'T00:00:00')
}

function formatWeekLabel(iso: string): string {
  const d = parseWeekStart(iso)
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
}

// Generate last 52 weeks for heatmap
function generateHeatmapWeeks(): string[] {
  const weeks: string[] = []
  const today = new Date()
  for (let i = 51; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i * 7)
    weeks.push(weekIDFromDate(d))
  }
  return weeks
}

type HistoryHeatmapMemory = { uid: string; scrollLeft: number }

function useHeatmapPosition(uid: string | undefined, visible: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const previousOwner = useRef(uid)
  useLayoutEffect(() => {
    // Loading a new account can take longer than the switch itself. Discard
    // the old offset even if we return to that account before the read finishes.
    if (previousOwner.current && previousOwner.current !== uid && location.pathname === '/history') {
      try {
        const state = { ...window.history.state }
        if (state.historyHeatmap?.uid === previousOwner.current) {
          delete state.historyHeatmap
          window.history.replaceState(state, '')
        }
      } catch { /* The next initialization also validates ownership. */ }
    }
    previousOwner.current = uid
    const port = ref.current
    if (!uid || !visible || !port) return
    let observer: ResizeObserver | undefined
    let timer: number | undefined
    let ready = false
    const maximum = () => Math.max(0, port.scrollWidth - port.clientWidth)

    const save = () => {
      if (!ready || location.pathname !== '/history') return
      try {
        const state = window.history.state
        const scrollLeft = Math.min(maximum(), Math.max(0, port.scrollLeft))
        if (state?.historyHeatmap?.uid === uid && state.historyHeatmap.scrollLeft === scrollLeft) return
        const historyHeatmap: HistoryHeatmapMemory = { uid, scrollLeft }
        window.history.replaceState({ ...state, historyHeatmap }, '')
      } catch { /* History access is optional. */ }
    }

    const initialize = () => {
      if (!port.clientWidth) return
      observer?.disconnect()
      const max = maximum()
      let left = max
      try {
        const saved = window.history.state?.historyHeatmap
        if (saved?.uid === uid && Number.isFinite(saved.scrollLeft) && saved.scrollLeft >= 0) {
          left = Math.min(saved.scrollLeft, max)
        }
      } catch { /* Treat blocked history as a fresh entry. */ }
      port.scrollLeft = left
      ready = true
      save()
    }

    // Persist the first and final offsets of a burst. Flush before Next changes
    // the entry, never from an unmount that may already be on a different URL.
    function moved() {
      if (timer !== undefined) return
      save()
      timer = window.setTimeout(() => { timer = undefined; save() }, 120)
    }
    function beforeLink(event: MouseEvent) {
      if (event.target instanceof Element && event.target.closest('a[href]')) save()
    }
    if (!port.clientWidth && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(initialize)
      observer.observe(port)
    } else initialize()
    port.addEventListener('scroll', moved)
    port.addEventListener('scrollend', save)
    document.addEventListener('click', beforeLink, true)
    window.addEventListener('pagehide', save)
    return () => {
      ready = false
      observer?.disconnect()
      window.clearTimeout(timer)
      port.removeEventListener('scroll', moved)
      port.removeEventListener('scrollend', save)
      document.removeEventListener('click', beforeLink, true)
      window.removeEventListener('pagehide', save)
    }
  }, [uid, visible])
  return ref
}

export default function HistoryPage() {
  const { user, loading: authLoading } = useAuth()
  const { cookingHistory: weeks, cookingHistoryLoading: loading, cookingHistoryError, refetchCookingHistory, metas, metasError, refetchMetas, recipes: allRecipes, recipesError, refetchRecipes } = useAppData()
  
  const recipes = useMemo(() => {
    const map: Record<string, Recipe> = {}
    allRecipes.forEach(r => { map[r.id] = r })
    return map
  }, [allRecipes])

  const stats = useMemo(() => {
    if (!weeks.length) return { totalCooked: 0, totalWeeks: 0, streak: 0, longestStreak: 0 }
    const totalCooked = weeks.reduce((sum, w) => sum + (w.cookedRecipeIDs?.length || 0), 0)
    const activeWeeks = weeks.filter(w => w.cookedRecipeIDs?.length > 0)
    const totalWeeks = activeWeeks.length

    const { streak, longestStreak } = cookingStreaks(activeWeeks.map(week => week.weekStartISO), new Date())
    return { totalCooked, totalWeeks, streak, longestStreak }
  }, [weeks])

  const heatmapData = useMemo(() => {
    const weekMap: Record<string, number> = {}
    weeks.forEach(w => { weekMap[w.weekStartISO] = w.cookedRecipeIDs?.length || 0 })
    return weekMap
  }, [weeks])

  const heatmapWeeks = useMemo(() => generateHeatmapWeeks(), [])

  const ready = !authLoading && !loading && !cookingHistoryError && !recipesError && !metasError
  const heatmap = useHeatmapPosition(authLoading ? undefined : user?.uid, ready)

  if (!user) {
    return <SignInPrompt title="History" message="Sign in to see your cooking history" />
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Loader2 className="animate-spin text-amber" size={28} />
      </div>
    )
  }

  if (cookingHistoryError || recipesError || metasError) {
    return <div className="secondary-page"><LoadingErrorRetry loading={false} error={cookingHistoryError || recipesError || metasError}
      errorPrefix="Couldn’t load your cooking history." retry={() => { void Promise.allSettled([refetchCookingHistory(), refetchRecipes(), refetchMetas()]) }}>{null}</LoadingErrorRetry></div>
  }

  const recentWeeks = [...weeks]
    .filter(w => w.cookedRecipeIDs?.length > 0)
    .slice(0, 12)

  const empty = recentWeeks.length === 0

  return (
    <div className="secondary-page">
      {/* Header */}
      <header className="secondary-head">
        <div>
          <h1>History</h1>
          <p className="secondary-sub">Your cooking journey</p>
        </div>
      </header>

      {/* With nothing cooked yet, say what to do before showing a page of zeros. */}
      {empty && (
        <section className="secondary-empty" aria-labelledby="history-empty">
          <ChefHat size={32} aria-hidden="true" />
          <h2 id="history-empty">No cooking history yet</h2>
          <p>Mark recipes as cooked in the Meal Plan to start tracking</p>
          <Link href="/plan" className="btn-primary">Open meal plan</Link>
        </section>
      )}

      {/* Stats strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-10">
        {[
          { label: 'Total cooked', value: stats.totalCooked, icon: ChefHat },
          { label: 'Active weeks', value: stats.totalWeeks, icon: Calendar },
          { label: 'Current streak', value: `${stats.streak}w`, icon: Flame },
          { label: 'Longest streak', value: `${stats.longestStreak}w`, icon: TrendingUp },
        ].map(({ label, value, icon: Icon }) => (
          <div key={label} className="bg-surface border border-border rounded-2xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <Icon size={14} className="text-amber" />
              <p className="text-faint text-xs font-body uppercase tracking-widest">{label}</p>
            </div>
            <p className="font-display text-4xl text-cream font-light">{value}</p>
          </div>
        ))}
      </div>

      {/* Heatmap */}
      <div className="bg-surface border border-border rounded-2xl p-5 mb-10">
        <h2 className="font-display text-xl text-cream font-light mb-4">Cooking activity</h2>
        <div ref={heatmap} className="overflow-x-auto">
          <div className="flex gap-1 min-w-max">
            {heatmapWeeks.map(week => {
              const count = heatmapData[week] || 0
              const opacity = count === 0 ? 'bg-card' :
                count === 1 ? 'bg-amber/20' :
                count === 2 ? 'bg-amber/40' :
                count === 3 ? 'bg-amber/60' : 'bg-amber/80'
              return (
                <div
                  key={week}
                  className={`w-3.5 h-3.5 rounded-sm ${opacity} border border-border/30 shrink-0`}
                  role="img" aria-label={`${week}: ${count} recipe${count !== 1 ? 's' : ''} cooked`}
                  title={`${week}: ${count} recipe${count !== 1 ? 's' : ''} cooked`}
                />
              )
            })}
          </div>
          <div className="flex items-center gap-2 mt-3">
            <span className="text-faint text-xs font-body">Less</span>
            {['bg-card', 'bg-amber/20', 'bg-amber/40', 'bg-amber/60', 'bg-amber/80'].map(c => (
              <div key={c} className={`w-3.5 h-3.5 rounded-sm ${c} border border-border/30`} />
            ))}
            <span className="text-faint text-xs font-body">More</span>
          </div>
        </div>
      </div>

      {/* Weekly timeline */}
      {empty ? null : (
        <div className="space-y-6">
          <h2 className="font-display text-2xl text-cream font-light">Recent weeks</h2>
          {recentWeeks.map(week => {
            const cookedRecipes = (week.cookedRecipeIDs || [])
              .map(id => recipes[id])
              .filter(Boolean)
            return (
              <div key={week.weekID} className="bg-surface border border-border rounded-2xl overflow-hidden">
                {/* Week header */}
                <div className="flex items-center justify-between px-5 py-3 border-b border-border">
                  <div className="flex items-center gap-3">
                    <Calendar size={14} className="text-amber" />
                    <span className="font-body text-sm text-cream font-medium">
                      Week of {formatWeekLabel(week.weekStartISO)}
                    </span>
                  </div>
                  <span className="text-faint text-xs font-body">
                    {week.cookedRecipeIDs.length} cooked
                    {cookedRecipes.length < week.cookedRecipeIDs.length && ` · ${week.cookedRecipeIDs.length - cookedRecipes.length} unavailable in catalog`}
                  </span>
                </div>
                {/* Recipe grid */}
                <div className="p-4 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-3">
                  {cookedRecipes.map(recipe => (
                    <Link
                      key={recipe.id}
                      href={`/recipes/${recipe.id}`}
                      className="group flex flex-col gap-1.5"
                    >
                      <div className="aspect-square rounded-xl overflow-hidden bg-card">
                        <RecipeImage
                          src={metas[recipe.id]?.overrides?.imageURL || recipe.imageURL}
                          alt={displayRecipeTitle(recipe.title)}
                          category={metas[recipe.id]?.overrides?.category ?? recipe.category}
                          recipeID={recipe.id}
                          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                          emojiClassName="text-2xl"
                        />
                      </div>
                      <p className="text-faint text-xs font-body line-clamp-2 group-hover:text-cream transition-colors">
                        {displayRecipeTitle(recipe.title)}
                      </p>
                    </Link>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
