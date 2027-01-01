'use client'

import { displayRecipeTitle } from '@/lib/utils'
import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { ChefHat, Clock, Sparkles, Sunset } from 'lucide-react'
import { useAuth } from '@/lib/AuthContext'
import { subscribeWeekPlan, type WeekPlan } from '@/lib/userdata'
import { normalizePlanned } from '@/lib/weekPlanNormalize'
import { localDateISO, weekIDFromDate } from '@/lib/weekDates'
import { useCookingSession } from './CookingSessionProvider'
import type { ActiveSession } from '@/lib/serveTogether'
import { computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import { detectIngredientHeader, getCompleteRecipeTime, parseRecipeContent } from '@/lib/recipes'
import { useAppData } from './AppDataProvider'
import LoadingErrorRetry from './LoadingErrorRetry'
import RecipeImage from './RecipeImage'

export default function Tonight() {
  const cooking = useCookingSession()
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
  if (cooking && !cooking.ready) return <p role="status" data-checking-cook>Checking cooking progress…</p>
  if (cooking?.session?.ownerUid === user.uid) {
    return <Resume key={cooking.session.sessionId} session={cooking.session} end={cooking.end}
      storageAvailable={cooking.storageAvailable} />
  }
  const week = weekIDFromDate(new Date(today + 'T12:00:00'))
  // An empty catalog is explained once, by the listing's first-use state (R10-10). Keep the
  // banner for a failed load, where today's plan remains the useful destination.
  if (!recipes.length && !recipesLoading && !recipesError) return null
  if (!recipes.length && !recipesLoading) {
    return <section className="tonight" aria-label="Tonight">
      <div className="tonight-summary">
        <Sunset /><strong>Recipe details unavailable</strong>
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
  if (entries.length > 1) return <div className="tonight-summary">
    <Sunset /><strong>{entries.length} recipes planned today</strong>
    <Link href={`/plan?week=${week}#plan-day-${today}`}>View today’s plan</Link>
    {entries.length === 2 && <p className="tonight-hint">Cooking both together? Open either recipe and choose Serve together.</p>}
  </div>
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
      <Link href={`/recipes/${id}`}>{displayRecipeTitle(title)}</Link>
      {time && <p><Clock size={16} /> {time.display}</p>}
    </div>
    <Link className="tonight-start" href={`/recipes/${id}#cook`}><ChefHat size={19} /> Start cooking</Link>
  </div>
}

function countdown(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
}

function Resume({ session, end, storageAvailable }: {
  session: ActiveSession
  end: (id: string) => void
  storageAvailable: boolean
}) {
  const { recipes, recipesLoading, recipesError, metas, metasError, metasLoading, refetchMetas, refetchRecipes } = useAppData()
  const runtime = useCookingSession()
  const status = runtime?.pairStatus
  const current = session.version === 2 ? session.dishes[session.active] : session
  const { recipeId, stepIndex, checkedIndices } = current
  const timers = session.version === 1 ? session.timers : session.dishes.flatMap((dish, i) =>
    dish.timers.map(timer => ({ ...timer, label: 'Dish ' + (i + 1) + ' · ' + timer.label })))
  const recipe = recipes.find(row => row.id === recipeId)
  const personal = metas[recipeId]?.overrides
  const content = recipe && (personal?.content || recipe.content)
  const parsed = useMemo(() => content ? parseRecipeContent(content) : null, [content])
  const [verified, setVerified] = useState<{ parsed: typeof parsed, hash: string | null }>()
  const [attempt, retry] = useState(0)
  const dialog = useRef<HTMLDialogElement>(null)
  const opener = useRef<HTMLButtonElement>(null)
  const [now, setNow] = useState(() => Date.now())
  const running = timers.some(t => t.status === 'running')
  useEffect(() => {
    if (!running) return
    const tick = () => setNow(Date.now())
    const interval = setInterval(tick, 500)
    window.addEventListener('focus', tick)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      window.removeEventListener('focus', tick)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [running])
  useEffect(() => {
    if (!parsed) return
    let active = true
    computeCookingMappingSourceHash(parsed.ingredients, parsed.instructions).catch(() => null).then(hash => {
      if (active) setVerified({ parsed, hash })
    })
    return () => { active = false }
  }, [parsed, attempt])
  const href = '/recipes/' + encodeURIComponent(recipeId)
  const pending = !!(status === 'checking' || recipesLoading || metasLoading || (parsed && verified?.parsed !== parsed))
  const unavailable = status === 'unavailable' || status === 'missing' || status === 'denied' || recipesError || metasError || !recipe || !parsed || !verified?.hash
  const valid = !pending && !unavailable && (session.version === 1 || status === 'verified') && verified.hash === current.sourceHash &&
    !!(parsed.ingredients.length || parsed.instructions.length) &&
    stepIndex < Math.max(1, parsed.instructions.length) &&
    checkedIndices.every(i => i < parsed.ingredients.length && !detectIngredientHeader(parsed.ingredients[i]).isHeader)
  function cancel() {
    dialog.current?.close?.()
    dialog.current?.removeAttribute('open')
    opener.current?.focus()
  }

  return <section className="tonight" aria-label="Cooking now" data-checking-cook={pending || undefined}>
    <div className={valid ? 'tonight-feature' : 'tonight-summary'}>
      {valid && <RecipeImage src={personal?.imageURL || recipe.imageURL} alt="" recipeID={recipeId}
        category={personal?.category ?? recipe.category} className="tonight-image" />}
      <div className="tonight-copy">
        <strong><ChefHat size={18} />Cooking now</strong>
        {valid ? <>
          <Link href={href}>{displayRecipeTitle(personal?.title || recipe.title)}</Link>
          {session.version === 2 && <p>Serve together · {session.dishes.map(d =>
            displayRecipeTitle(metas[d.recipeId]?.overrides?.title || recipes.find(r => r.id === d.recipeId)?.title || '')).join(' + ')}</p>}
          {!!parsed.instructions.length && <p>Step {stepIndex + 1} of {parsed.instructions.length}</p>}
          {timers.map(t => <p key={t.id}>{t.label} · {t.endsAt === null
            ? t.status === 'paused' ? countdown(t.remainingMs) + ' paused' : 'Done!'
            : countdown(t.endsAt - now)}</p>)}
        </> : <p role="status">{pending ? 'Checking recipe…' : status === 'missing' ? 'A dish is missing. Progress kept.' :
          status === 'denied' ? 'Permission denied. Check access to both dishes.' : unavailable
          ? 'Recipe unavailable. Your cooking progress is still here.'
          : 'Recipe changed. Review it before restarting.'}</p>}
        <p>{storageAvailable ? 'This tab only' : 'Memory only. Reloading loses progress.'}</p>
      </div>
      <div className="cook-resume">
        {valid ? <Link href={href + '#resume'} className="tonight-start" data-resume={recipeId}>
          <ChefHat size={19} /> Resume cooking</Link> : !pending && <>
          <Link href={href}>Review recipe</Link>
          {unavailable && <button onClick={() => {
            runtime?.retryPair?.()
            retry(n => n + 1)
            void Promise.allSettled([refetchRecipes(), refetchMetas()])
          }}>Retry</button>}
        </>}
        <button ref={opener} onClick={() => {
          const node = dialog.current!
          if (node.showModal) node.showModal()
          else node.setAttribute('open', '')
          node.querySelector('button')?.focus()
        }}>End session</button>
      </div>
    </div>
    <dialog className="cook-sheet" ref={dialog} aria-label="End this session?"
      onCancel={e => { e.preventDefault(); cancel() }} onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); cancel() }
        if (e.key === 'Tab') {
          e.preventDefault()
          const [first, last] = e.currentTarget.querySelectorAll('button')
          if (document.activeElement === first) last.focus()
          else first.focus()
        }
      }}>
      <h2>End this session?</h2>
      <p>This clears your cooking progress and timers. Unsaved dishes won’t be marked cooked. Submitted saves may still complete.</p>
      <button onClick={cancel}>Cancel</button>
      <button className="cook-primary" onClick={() => end(session.sessionId)}>End session</button>
    </dialog>
  </section>
}
