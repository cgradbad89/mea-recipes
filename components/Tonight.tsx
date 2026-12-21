'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ChefHat, Clock, Sparkles, Sunset } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { subscribeWeekPlan, type WeekPlan } from '@/lib/userdata'
import { normalizePlanned } from '@/lib/weekPlanNormalize'
import { localDateISO, weekIDFromDate } from '@/lib/weekDates'
import { getCompleteRecipeTime, parseRecipeContent } from '@/lib/recipes'
import { useAppData } from './AppDataProvider'
import LoadingErrorRetry from './LoadingErrorRetry'
import RecipeImage from './RecipeImage'

export default function Tonight() {
  const { user, loading } = useAuth()
  const { recipes, recipesLoading, recipesError } = useAppData()
  const [today, setToday] = useState(() => localDateISO(new Date()))
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>
    function check() {
      clearTimeout(timer)
      const now = new Date()
      setToday(localDateISO(now))
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      timer = setTimeout(check, midnight.getTime() - now.getTime())
    }
    check()
    window.addEventListener('focus', check)
    window.addEventListener('pageshow', check)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('focus', check)
      window.removeEventListener('pageshow', check)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
  if (loading || !user) return null
  const week = weekIDFromDate(new Date(today + 'T12:00:00'))
  if (!recipes.length && !recipesLoading) {
    return <section className="tonight" aria-label="Tonight">
      <div className="tonight-summary">
        <Sunset /><strong>{recipesError ? 'Recipe details unavailable' : 'No recipes available'}</strong>
        <Link href={`/plan?week=${week}#plan-day-${today}`}>View today’s plan</Link>
      </div>
    </section>
  }
  return <section className="tonight" aria-label="Tonight">
    <TodayPlan key={JSON.stringify([user.uid, week, attempt])} uid={user.uid} week={week}
      today={today} retry={() => setAttempt(n => n + 1)} />
  </section>
}

function TodayPlan({ uid, week, today, retry }: {
  uid: string; week: string; today: string; retry: () => void
}) {
  const { recipes, recipesLoading, recipesError, metas, metasLoading, metasError } = useAppData()
  const [plan, setPlan] = useState<WeekPlan | null>()
  const [error, setError] = useState<Error>()
  useEffect(() => {
    let active = true
    let stop: (() => void) | undefined
    function retire() {
      if (!active) return
      active = false
      stop?.()
    }
    function fail(reason: Error) {
      if (!active) return
      retire()
      setError(reason)
    }
    try {
      stop = subscribeWeekPlan(uid, week, value => {
        if (!active) return
        if (value && value.weekID !== week) return fail(new Error('Week unavailable.'))
        setPlan(value)
      }, fail)
      if (!active) stop()
      return retire
    } catch {
      fail(new Error('Week unavailable.'))
    }
  }, [uid, week])

  if (error || plan === undefined) {
    return <LoadingErrorRetry loading={!error} error={error} retry={retry}
      loadingLabel="Loading tonight’s plan…" errorPrefix="Couldn’t load tonight’s plan.">{null}</LoadingErrorRetry>
  }
  const entries = normalizePlanned(plan?.plannedRecipeIDs).filter(entry => entry.day === today)
  if (!entries.length) return <div className="tonight-summary">
    <Sunset /><strong>What’s for dinner?</strong>
    <Link href="/discover#choose"><Sparkles size={18} /> Choose tonight</Link>
  </div>

  const viewPlan = (message: string) => <div className="tonight-summary">
    <Sunset /><strong>{message}</strong>
    <Link href={`/plan?week=${week}#plan-day-${today}`}>View today’s plan</Link>
  </div>
  if (entries.length > 1) return viewPlan(`${entries.length} recipes planned today`)
  const id = entries[0].recipeID
  if (plan?.cookedRecipeIDs?.includes(id)) return viewPlan('Today’s meal plan')
  // The listing owns catalog and metadata retries. Never turn their failure into an empty day.
  if (recipesError || metasError) return viewPlan('Recipe details unavailable')
  if (recipesLoading || metasLoading) return <p role="status">Loading tonight’s recipe…</p>
  const recipe = recipes.find(row => row.id === id)
  if (!recipe) return viewPlan('Recipe unavailable')
  const personal = metas[id]?.overrides
  const title = personal?.title || recipe.title
  const { ingredients, instructions } = parseRecipeContent(personal?.content || recipe.content)
  if (!title || (!ingredients.length && !instructions.length)) return viewPlan('Today’s meal plan')
  const time = getCompleteRecipeTime(personal?.prepTime || recipe.prepTime, personal?.cookTime || recipe.cookTime)
  return <div className="tonight-feature">
    <RecipeImage src={personal?.imageURL || recipe.imageURL} alt="" recipeID={id}
      category={personal?.category ?? recipe.category} className="tonight-image" />
    <div className="tonight-copy">
      <strong><Sunset size={18} /> Tonight</strong>
      <Link href={`/recipes/${id}`}>{title}</Link>
      {time && <p><Clock size={16} /> {time.display}</p>}
    </div>
    <Link className="tonight-start" href={`/recipes/${id}#cook`}><ChefHat size={19} /> Start cooking</Link>
  </div>
}
