'use client'

import PrivateComments from '@/components/PrivateComments'

import { createPortal } from 'react-dom'
import { useCookingSession } from '@/components/CookingSessionProvider'
import { computeCookingMappingSourceHash } from '@/lib/cookingStepMapping'
import { useId, useEffectEvent, useMemo, useState, useEffect, useLayoutEffect, useRef } from 'react'
import { useParams, useRouter } from 'next/navigation'
import {
  ArrowLeft,
  Heart,
  ExternalLink,
  ChefHat,
  Minus,
  Plus,
  X,
  Users,
  Star,
  Bookmark,
  BookmarkCheck,
  Calendar,
  Loader2,
  Pencil,
  Trash2,
  Clock,
  Sparkles,
  Send,
  ShoppingCart,
  Check,
  Layers,
} from 'lucide-react'
import {
  invalidateRecipeCache,
  getRecipeById,
  parseRecipeContent,
  deleteRecipe,
  getCompleteRecipeTime,
  detectIngredientHeader,
  setRecipeDefaultRole,
} from '@/lib/recipes'
import {
  getRecipeMeta,
  saveRecipeMeta,
  setServingsOverride,
  addRecipeToWeekPlan,
  addRecipeIngredientsToGrocery,
  weekIDFromDate,
  resolveRecipeRole,
  type PlannedRole,
} from '@/lib/userdata'
import { logCookEvent } from '@/lib/consumptionLog'
import { perServingForViewer } from '@/lib/nutrition'
import { useAppData } from '@/components/AppDataProvider'
import { useAuth } from '@/lib/AuthContext'
import RecipeEditModal from '@/components/RecipeEditModal'
import { COOKING_METHOD_LABELS, resolveCookingMethods } from '@/lib/cookingMethods'
import { ServeTogether } from '@/components/ServeTogether'
import type { PairDraft, PairedSession, Slot, Dish } from '@/lib/serveTogether'
import CookingMode from '@/components/CookingMode'
import StarRating from '@/components/StarRating'
import NutritionSection from '@/components/NutritionSection'
import RecipeImage from '@/components/RecipeImage'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import type { Recipe, RecipeNutrition } from '@/types/recipe'
import type { RecipeMeta } from '@/lib/userdata'
import { hasAdminAccessClaims } from '@/lib/admin'
import { normalizeRecipeCategory } from '@/lib/recipeCategories'

function formatWeekLabel(weekID: string): string {
  const start = new Date(weekID + 'T12:00:00')
  const end = new Date(weekID + 'T12:00:00')
  end.setDate(end.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
  return `${fmt(start)} – ${fmt(end)}`
}

function getWeekOptions(): { weekID: string; label: string }[] {
  const now = new Date()
  return [0, 1, 2, 3, 4].map((offset) => {
    const d = new Date(now)
    d.setDate(d.getDate() + offset * 7)
    const wid = weekIDFromDate(d)
    return { weekID: wid, label: formatWeekLabel(wid) }
  })
}

type AssistantMessage = { role: 'user' | 'assistant'; content: string }
type AssistantRecipe = { title: string; cuisine: string; category: string; ingredients: string[]; instructions: string[] }
type RecipeAssistantRequest = { recipe: AssistantRecipe; messages: AssistantMessage[] }

function requestError({ recipe, messages }: RecipeAssistantRequest, body: string) {
  if (recipe.ingredients.length > 200 || recipe.instructions.length > 150)
    return 'The assistant supports up to 200 ingredients and 150 instructions.'
  const parts = [recipe.title, recipe.category, recipe.cuisine, ...recipe.ingredients, ...recipe.instructions]
  if (parts.reduce((n, part) => n + part.length, 0) > 16_000) return 'The recipe exceeds the 16,000 character limit.'
  if (messages.some((m) => m.content.length > 8_000))
    return 'Each message must be at most 8,000 characters. Shorten your question or clear the conversation.'
  if (messages.length > 40 || messages.reduce((n, m) => n + m.content.length, 0) > 64_000)
    return 'Clear the conversation to continue. The limit is 40 messages or 64,000 characters.'
  if (new TextEncoder().encode(body).length > 256_000)
    return 'The request exceeds 256,000 bytes. Shorten your question or clear the conversation.'
  return ''
}

const starters = ["I'm missing an ingredient", 'Make it healthier', 'Make it vegetarian', 'Scale the servings']

function RecipeAssistant({
  recipe,
  image,
  yieldCount,
  trigger,
  close,
  save,
  saving,
  saveError,
  refresh,
  blocked,
  dirty,
  stepIndex,
}: {
  stepIndex?: number
  recipe: AssistantRecipe
  image: string
  yieldCount?: number
  trigger: HTMLButtonElement | null
  close: () => void
  save: (reply: string) => Promise<boolean>
  saving: boolean
  saveError: string
  refresh?: () => Promise<void>
  blocked: boolean
  dirty: boolean
}) {
  const { user, signIn } = useAuth()
  const assistantTitle = useId()
  const activeSession = useCookingSession()?.session
  const activeId = activeSession?.sessionId
  const activeDish = activeSession?.version === 2 ? activeSession.active : undefined
  const returnFocus = useRef<HTMLButtonElement | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const pending = useRef<AbortController | null>(null)
  const [messages, setMessages] = useState<AssistantMessage[]>([])
  const [input, setInput] = useState('')
  const [question, setQuestion] = useState('')
  const loading = !!question
  const [error, setError] = useState('')
  const [failed, setFailed] = useState('')
  const [saved, setSaved] = useState(false)
  const last = messages.at(-1)

  useLayoutEffect(() => {
    // Keep completed turns for this recipe, but never carry a pending action
    // from a previous cooking session into its replacement.
    if (pending.current?.signal.aborted) {
      pending.current = null
      setQuestion('')
    }
    return () => pending.current?.abort()
  }, [activeId, activeDish])
  useLayoutEffect(() => {
    const panel = dialog.current
    if (!panel) return
    if (!trigger) {
      returnFocus.current?.focus()
      returnFocus.current = null
      return
    }
    returnFocus.current = trigger
    if (panel.showModal) panel.showModal()
    else panel.setAttribute('open', '')
    panel.querySelector('button')?.focus()
    // The visual viewport contracts independently of dvh on mobile keyboards.
    const viewport = window.visualViewport
    function resize() {
      if (!viewport || !panel) return
      panel.style.setProperty('--visible-height', viewport.height + 'px')
      panel.style.setProperty('--visible-top', viewport.offsetTop + 'px')
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
      if (panel.close) panel.close()
      else panel.removeAttribute('open')
    }
  }, [trigger])
  useLayoutEffect(() => {
    const body = bodyRef.current
    if (body && trigger) body.scrollTop = body.scrollHeight
  }, [trigger, messages, loading, error, saveError, saved])

  const step = stepIndex === undefined ? '' : `Step ${stepIndex + 1} of ${recipe.instructions.length}`
  const prompts = step ? [
    'How do I do this step?', 'What can I substitute?', 'How do I know when it’s done?', 'How long should this take?',
    ...starters,
  ] : starters

  async function send(text: string, retry = false) {
    if (!user || pending.current || !text.trim() || saving || blocked) return
    const content = step && !retry ? `I’m on ${step.toLowerCase()}. ${text.trim()}` : text.trim()
    const next: AssistantMessage[] = [...messages, { role: 'user', content }]
    const request = { recipe, messages: next }
    const body = JSON.stringify(request)
    const invalid = requestError(request, body)
    setFailed('')
    setError(invalid)
    if (invalid) return
    const controller = new AbortController()
    pending.current = controller
    setQuestion(content)
    setInput('')
    let failure = 'Couldn’t sign in to the assistant. Sign in again and retry.'
    try {
      const token = await user.getIdToken()
      if (controller.signal.aborted) return
      if (!token) throw new Error()
      failure = 'Couldn’t reach the assistant. Check your connection and retry.'
      const response = await fetch('/api/recipe-assistant', {
        method: 'POST',
        signal: controller.signal,
        body,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      })
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) failure = 'Sign in again to continue.'
        else if (response.status === 429) failure = 'Too many requests. Wait a moment and retry.'
        else if (response.status === 400 || response.status === 413)
          failure = 'The request was rejected. Check the recipe and question.'
        else failure = 'The assistant is unavailable. Please retry.'
        throw new Error()
      }
      failure = 'The assistant returned an invalid reply. Please retry.'
      const result = await response.json()
      if (typeof result?.reply !== 'string' || !result.reply.trim()) throw new Error()
      if (controller.signal.aborted) return
      setMessages([...next, { role: 'assistant', content: result.reply }])
      setSaved(false)
    } catch {
      if (controller.signal.aborted) return
      setError(failure)
      setFailed(content)
      setInput(text.replace(/^I’m on step [0-9]+ of [0-9]+[.] /, ''))
    } finally {
      if (!controller.signal.aborted) {
        pending.current = null
        setQuestion('')
      }
    }
  }

  return (
    <dialog
      ref={dialog}
      className="detail-assistant"
      aria-labelledby={assistantTitle}
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
          event.stopPropagation()
          close()
        }
        if (event.key !== 'Tab') return
        const controls = event.currentTarget.querySelectorAll<HTMLElement>('button:enabled,input:enabled')
        const first = controls[0],
          end = controls[controls.length - 1]
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault()
          end.focus()
        } else if (!event.shiftKey && document.activeElement === end) {
          event.preventDefault()
          first.focus()
        }
      }}
    >
      <header className="detail-row">
        <h2 id={assistantTitle}>Recipe assistant{step && ` · ${step}`}</h2>
        <button aria-label="Close" onClick={close}>
          <X />
        </button>
      </header>
      <div className="assistant-body" ref={bodyRef}>
        <div className="detail-row">
          <RecipeImage src={image} alt="" category={recipe.category} className="w-[52px] h-[52px] rounded-xl shrink-0" />
          <div className="flex-1">
            <strong>{recipe.title}</strong>
            {yieldCount && <p>{yieldCount} servings</p>}
          </div>
          {!!messages.length && (
            <button
              disabled={loading || saving}
              onClick={() => {
                setMessages([])
                setFailed('')
                setError('')
                setSaved(false)
              }}
            >
              Clear
            </button>
          )}
        </div>
        {!user ? (
          <>
            <p>Sign in to ask about this recipe.</p>
            <button
              className="btn-primary"
              onClick={() => {
                close()
                void signIn()
              }}
            >
              Sign in with Google
            </button>
          </>
        ) : (
          <>
            {stepIndex !== undefined && <p>{recipe.instructions[stepIndex]}</p>}
            <p>AI suggestions can be wrong. Check them before cooking.</p>
            <div className="assistant-options">
              {prompts.map((label) => (
                <button key={label} disabled={loading || saving || blocked} onClick={() => send(label)}>
                  {label}
                </button>
              ))}
            </div>
            <div role="log" aria-label="Conversation">
              {messages.map((message, index) => (
                <p key={index} className={message.role}>
                  <span className="sr-only">{message.role === 'user' ? 'You' : 'Assistant'}</span>
                  {message.content}
                </p>
              ))}
              {loading && <p className="user">{question}</p>}
            </div>
            {last && !loading && messages.at(-2)?.content.endsWith(starters[0]) && (
              <div className="assistant-options">
                {recipe.ingredients.map(
                  (line, i) =>
                    !detectIngredientHeader(line).isHeader && (
                      <button
                        key={i}
                        disabled={saving || blocked}
                        onClick={() => send(`What can I use instead of ${line}?`)}
                      >
                        {line}
                      </button>
                    ),
                )}
              </div>
            )}
            {last && !loading && (
              <>
                {saved ? (
                  <p role="status">Saved in My Notes.</p>
                ) : (
                  <>
                    {dirty && <p>Saving includes your current note draft and rating.</p>}
                    <button
                      disabled={saving || blocked || !!refresh}
                      className="btn-ghost"
                      onClick={async () => {
                        if (await save(last.content)) setSaved(true)
                      }}
                    >
                      {saving ? 'Saving…' : 'Save to my notes'}
                    </button>
                  </>
                )}

                {saveError && <p role="alert">{saveError}</p>}
                {refresh && (
                  <button disabled={saving} onClick={refresh}>
                    Retry refresh
                  </button>
                )}
              </>
            )}
            {blocked && !refresh && !saving && (
              <p>Wait for your private recipe data to load or retry from the recipe page.</p>
            )}
            <p role="status">{loading ? 'Asking…' : ''}</p>
            {error && <p role="alert">{error}</p>}
            {failed && (
              <button disabled={blocked || saving} className="btn-ghost" onClick={() => send(failed, true)}>
                Retry
              </button>
            )}
          </>
        )}
      </div>
      {user && (
        <footer className="detail-row">
          <input
            className="input-field"
            aria-label="Ask the recipe assistant"
            value={input}
            readOnly={loading}
            placeholder={last ? 'Ask a follow-up…' : 'Ask about this recipe…'}
            onChange={(event) => {
              setInput(event.target.value)
              setError('')
              setFailed('')
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault()
                void send(input)
              }
            }}
          />
          <button
            className="btn-primary"
            aria-label="Send"
            disabled={!input.trim() || loading || saving || blocked}
            onClick={() => send(input)}
          >
            <Send size={18} />
          </button>
        </footer>
      )}
    </dialog>
  )
}

// Accept one exact leading amount only. Reject ambiguous ranges, alternative
// measures and package sizes for the entire batch rather than scaling part of it.
function ingredientAmount(line: string) {
  const normalized = line.replace(
    /^([0-9]*)\s*([¼½¾⅐-⅞])(?=\s)/u,
    (_, whole, fraction) => (whole ? whole + ' ' : '') + fraction.normalize('NFKC').replace('⁄', '/'),
  )
  const match = /^(?:(?:(\d+)\s+)?(\d+)\/(\d+)|(\d+)(?:\.(\d+))?)(\s+\p{L}.*)$/u.exec(normalized)
  if (!match) return null
  const [, whole, num, den, integer, decimal = '', tail] = match
  if (
    /[\d¼½¾⅐-⅞]/u.test(tail) ||
    /^\s+(?:to|or|x|by|through)\b/i.test(tail) ||
    /\b(?:cans?|jars?|packets?|packages?|box(?:es)?|bottles?|plus)\b/i.test(tail)
  )
    return null
  const denominator = den ? Number(den) : 10 ** decimal.length
  const numerator = den ? Number(whole || 0) * denominator + Number(num) : Number(integer + decimal)
  if (![numerator, denominator].every((n) => Number.isSafeInteger(n * 20) && n > 0)) return null
  return { numerator, denominator, tail }
}

function scaledAmount(amount: NonNullable<ReturnType<typeof ingredientAmount>>, target: number, original: number) {
  const n = amount.numerator * target,
    d = amount.denominator * original
  let a = n,
    b = d
  while (b) [a, b] = [b, a % b]
  const whole = Math.floor(n / d)
  const fraction = n % d ? `${(n % d) / a}/${d / a}` : ''
  return [whole || '', fraction].filter(Boolean).join(' ') + amount.tail
}

// The parser omits short lines. Restore only explicit section markers directly
// preceding a parsed instruction. Mapping indices and request arrays stay intact.
function presentationSteps(content: string, instructions: string[]) {
  const lines = content
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const start =
    lines.findIndex((line) => /^(instructions|preparation|directions|method|steps|how to make):?$/i.test(line)) + 1
  let cursor = start
  let number = 0
  return instructions.flatMap((step) => {
    const rows: { step: string; number?: number }[] = []
    if (cursor) {
      while (cursor < lines.length && lines[cursor].replace(/^Step\s+\d+\s*/i, '') !== step) cursor++
      let previous = cursor - 1
      if (/^Step\s+\d+$/i.test(lines[previous])) previous--
      const label = lines[previous]
      if (
        cursor < lines.length &&
        previous >= start &&
        label.length <= 10 &&
        /[:*]$/.test(label) &&
        detectIngredientHeader(label).isHeader
      )
        rows.push({ step: label })
      cursor++
    }
    rows.push(detectIngredientHeader(step).isHeader ? { step } : { step, number: ++number })
    return rows
  })
}

function IngredientList({ lines, original }: { lines: string[]; original?: number }) {
  const [checked, setChecked] = useState(() => new Set<number>())
  const [target, setTarget] = useState<number | null>(null)
  const items = lines.map((line) => ({ line, ...detectIngredientHeader(line), amount: ingredientAmount(line) }))
  const canScale =
    original && original <= 20 && items.some((item) => !item.isHeader) && items.every((item) => item.isHeader || item.amount)
  const count = target ?? original
  function adjust(next: number) {
    setTarget(next === original ? null : next)
  }
  return (
    <>
      {canScale && count ? (
        <>
          <div className="detail-row detail-portions">
            <div>
              <strong>Cook for {count}</strong>
              <p>Original yield · {original} servings</p>
            </div>
            <div className="detail-row">
              <button aria-label="Decrease cooking portions" disabled={count <= 1} onClick={() => adjust(count - 1)}>
                <Minus size={18} />
              </button>
              <b>{count}</b>
              <button aria-label="Increase cooking portions" disabled={count >= 20} onClick={() => adjust(count + 1)}>
                <Plus size={18} />
              </button>
            </div>
          </div>
          <p className="detail-hint">
            Ingredient preview only. Groceries, Cooking Mode and nutrition use the original amounts.
          </p>
        </>
      ) : (
        <p className="detail-hint">Original amounts shown. For scaling help, choose Ask AI and “Scale the servings”.</p>
      )}
      <ul>
        {items.map(({ line, isHeader, amount }, i) => (
          <li key={i}>
            {isHeader ? (
              <h3>{line}</h3>
            ) : (
              <label className="detail-check">
                <input
                  type="checkbox"
                  checked={checked.has(i)}
                  onChange={() =>
                    setChecked((previous) => {
                      const next = new Set(previous)
                      if (next.has(i)) next.delete(i)
                      else next.add(i)
                      return next
                    })
                  }
                />
                <span>{target && original && amount ? scaledAmount(amount, target, original) : line}</span>
              </label>
            )}
          </li>
        ))}
      </ul>
    </>
  )
}

export default function RecipeDetailPage() {
  const { id } = useParams<{ id: string }>()
  return <RecipeLoader key={id} id={id} />
}

function RecipeLoader({ id }: { id: string }) {
  const router = useRouter()
  const { user, loading: authLoading } = useAuth()
  const cooking = useCookingSession()
  const [intent, setIntent] = useState<{ owner: string, resume: boolean, expected: string | null }>()
  const arrival = useRef(user?.uid)
  useLayoutEffect(() => {
    if (authLoading || cooking?.ready === false) return
    function readIntent() {
      const intended = location.hash === '#cook' || location.hash === '#resume'
      if (!intended || location.pathname !== `/recipes/${encodeURIComponent(id)}`) return
      const resume = location.hash === '#resume'
      history.replaceState(history.state, '', location.pathname + location.search)
      if (user && (!arrival.current || arrival.current === user.uid)) {
        setIntent({ owner: user.uid, resume, expected: cooking?.session?.sessionId ?? null })
      }
    }
    readIntent()
    // Fragment-only navigation can leave the current recipe mounted.
    window.addEventListener('hashchange', readIntent)
    return () => window.removeEventListener('hashchange', readIntent)
  }, [authLoading, user, cooking, id])
  useLayoutEffect(() => {
    if (!authLoading && intent && (user?.uid !== intent.owner || (cooking?.session?.sessionId ?? null) !== intent.expected)) {
      setIntent(undefined)
    }
  }, [authLoading, user, cooking, intent])
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [loading, setLoading] = useState(true)
  const [recipeError, setRecipeError] = useState('')
  const [recipeLoadAttempt, setRecipeLoadAttempt] = useState(0)
  useEffect(() => {
    if (!id) return
    let active = true
    setLoading(true)
    setRecipeError('')
    getRecipeById(id)
      .then((result) => {
        if (active) setRecipe(result)
      })
      .catch((error) => {
        if (active) setRecipeError(error instanceof Error ? error.message : 'Failed to load recipe')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id, recipeLoadAttempt])

  const current = cooking?.session
  const exit = (current?.version === 2 ? current.dishes.some(d => d.recipeId === id) : current?.recipeId === id) && <div className="detail-content"><EndCooking /></div>
  if (loading) {
    return (
      <div className="app-loading" role="status" aria-busy="true" aria-label="Loading recipe">
        {exit}
        <div className="max-w-3xl mx-auto px-4 py-6 animate-fade-in">
          {/* Back placeholder */}
          <div className="h-4 w-16 skeleton rounded mb-6" />
          {/* Hero image */}
          <div className="aspect-video rounded-2xl skeleton mb-6" />
          {/* Title */}
          <div className="h-10 skeleton rounded-lg w-2/3 mb-4" />
          {/* Tags */}
          <div className="flex gap-2 mb-8">
            <div className="h-6 w-20 skeleton rounded-lg" />
            <div className="h-6 w-24 skeleton rounded-lg" />
            <div className="h-6 w-16 skeleton rounded-lg" />
          </div>
          {/* Ingredient lines */}
          <div className="h-6 w-40 skeleton rounded mb-4" />
          <div className="space-y-3">
            {[90, 75, 82, 68, 78].map((w, i) => (
              <div key={i} className="h-4 skeleton rounded" style={{ width: `${w}%` }} />
            ))}
          </div>
        </div>
      </div>
    )
  }

  if (recipeError) {
    return (
      <>{exit}<LoadingErrorRetry
        loading={false}
        error={recipeError}
        retry={() => setRecipeLoadAttempt((attempt) => attempt + 1)}
        errorPrefix="Couldn’t load this recipe."
        className="max-w-3xl mx-auto mt-6"
      >
        {null}
      </LoadingErrorRetry></>
    )
  }

  if (!recipe || recipe.id !== id) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="font-display text-3xl text-faint">Recipe not found</p>
        {exit}
        <button onClick={() => setRecipeLoadAttempt(n => n + 1)}>Retry</button>
        <button onClick={() => router.back()} className="btn-ghost">
          Go back
        </button>
      </div>
    )
  }

  return <RecipeDetail key={user?.uid} id={id} initial={recipe}
    intent={intent?.owner === user?.uid ? intent : undefined} consume={() => setIntent(undefined)} />
}

function EndCooking() {
  const cooking = useCookingSession()
  const session = cooking?.session
  const [expected, confirm] = useState<string>()
  if (!session) return null
  return <>
    <button className="btn-ghost" onClick={() => confirm(session.sessionId)}>End session</button>
    {expected === session.sessionId && <CookingPrompt title="End this session?" close={() => confirm(undefined)}>
      <p>This clears your cooking progress and timers. Unsaved dishes won’t be marked cooked. Submitted saves may still complete.</p>
      <button className="cook-primary" onClick={() => cooking.end(expected)}>End session</button>
    </CookingPrompt>}
  </>
}

function CookingPrompt({ title, close, children }: {
  title: string, close: () => void, children: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const node = ref.current!
    const opener = document.activeElement
    if (node.showModal) node.showModal()
    else node.setAttribute('open', '')
    node.querySelector('button')?.focus()
    return () => {
      node.close?.()
      if (opener instanceof HTMLElement) opener.focus()
    }
  }, [])
  return <dialog ref={ref} className="cook-sheet" aria-label={title}
    onCancel={e => { e.preventDefault(); close() }}
    onKeyDown={e => {
      if (e.key === 'Escape') { e.preventDefault(); close() }
      if (e.key !== 'Tab') return
      const items = e.currentTarget.querySelectorAll('button')
      const first = items[0], last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
      if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
    }}>
    <h2>{title}</h2>
    <button onClick={close}>Cancel</button>
    {children}
  </dialog>
}

function CookingPhoto({ src }: { src: string }) {
  const [slot, setSlot] = useState<Element | null>(null)
  useLayoutEffect(() => { setSlot(document.querySelector('.cooking-mode .cook-photo')) }, [])
  return slot && src ? createPortal(<RecipeImage src={src} alt="" className="cook-thumb" />, slot) : null
}

// Provider operations are stable only for a single settled owner. A pending
// confirmation can outlive the detail route, including across local midnight.
type Occurrence = { session?: string, date: Date, pending?: Promise<unknown> }
const confirmations = new WeakMap<NonNullable<ReturnType<typeof useCookingSession>>['start'], Occurrence>()

type PairRecipes = [Recipe, Recipe]
type Runtime = NonNullable<ReturnType<typeof useCookingSession>>
const pairWrites = new WeakMap<Runtime['start'], Map<string, Promise<void>>>()

function effective(recipe: Recipe, meta?: RecipeMeta | null): Recipe {
  const own = meta?.overrides
  return {
    ...recipe,
    title: own?.title || recipe.title,
    cuisine: own?.cuisine || recipe.cuisine,
    category: normalizeRecipeCategory(own?.category ?? recipe.category, recipe.id) ?? own?.category ?? recipe.category,
    content: own?.content || recipe.content,
    imageURL: own?.imageURL || recipe.imageURL,
    prepTime: own?.prepTime || recipe.prepTime || '',
    cookTime: own?.cookTime || recipe.cookTime || '',
  }
}

function sourceError(message: string) {
  return Object.assign(new Error(message), { code: 'source' })
}

// Compare both fresh documents and viewer overrides to the reviewed snapshots.
// Refuse to use a new recipe's indices or a changed nutrition divisor.
async function readPair(expected: PairRecipes, uid: string | undefined, metas: Record<string, RecipeMeta>) {
  return Promise.all(expected.map(async before => {
    const [raw, meta] = await Promise.all([getRecipeById(before.id), uid ? getRecipeMeta(uid, before.id) : null])
    if (!raw || raw.id !== before.id) throw sourceError('A dish is missing. Refresh recipes before trying again.')
    const recipe = effective(raw, meta)
    const { ingredients, instructions } = parseRecipeContent(recipe.content)
    const divisor = meta?.overrides?.servings
    if (!instructions.length || recipe.content !== before.content || recipe.title !== before.title ||
        recipe.category !== before.category || recipe.cuisine !== before.cuisine ||
        recipe.defaultRole !== before.defaultRole || divisor !== metas[before.id]?.overrides?.servings ||
        JSON.stringify(recipe.nutrition) !== JSON.stringify(before.nutrition)) {
      throw sourceError('A dish changed. Refresh recipes and review both dishes.')
    }
    const hash = await computeCookingMappingSourceHash(ingredients, instructions).catch(() => '')
    return { hash, recipe, divisor, count: instructions.length }
  }))
}

function RecipeDetail({ id, initial, intent, consume }: {
  id: string
  initial: Recipe
  intent?: { resume: boolean, expected: string | null }
  consume: () => void
}) {
  const router = useRouter()
  const { user } = useAuth()
  const {
    recipes = [],
    recipesLoading, recipesError,
    metas,
    metasLoading,
    metasError,
    favoritesError,
    toggleFavorite: toggle,
    isFavorite,
    toggleWantToTry,
    isWantToTry,
    refetchMetas,
    refetchFavorites,
    refetchRecipes,
    refetchCookingHistory,
  } = useAppData()

  const [recipe, setRecipe] = useState(initial)
  const meta = metas[id] ?? null
  const [noteDraft, setNote] = useState<string | null>(null)
  const [ratingDraft, setRating] = useState<number | null>(null)
  const note = noteDraft ?? meta?.note ?? ''
  const rating = ratingDraft ?? meta?.rating ?? 0
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null)
  const [roleError, setRoleError] = useState('')
  const [savingNote, setSavingNote] = useState(false)
  const [showPlanPicker, setShowPlanPicker] = useState(false)
  const planButtonRef = useRef<HTMLButtonElement>(null)
  const [selectedWeek, setSelectedWeek] = useState('')
  const [addingToPlan, setAddingToPlan] = useState(false)
  const [planAddedLabel, setPlanAddedLabel] = useState('')
  const [planAddError, setPlanAddError] = useState('')
  const [showEdit, setShowEdit] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [canDelete, setCanDelete] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [saveSuccess, setSaveSuccess] = useState(false)
  const [noteRefreshPending, setNoteRefreshPending] = useState(false)
  const [servingsError, setServingsError] = useState('')
  const detailScope = `${user?.uid ?? ''}:${id}`
  const detailScopeRef = useRef<string | null>(detailScope)
  useLayoutEffect(() => {
    detailScopeRef.current = detailScope
    return () => {
      detailScopeRef.current = null
    }
  }, [detailScope])
  const [showUnsavedBanner, setShowUnsavedBanner] = useState(false)
  const cooking = useCookingSession()
  const session = cooking?.session
  const [open, setOpen] = useState<{ id?: string, source: string }>()
  const [questionStep, setQuestionStep] = useState<number>()
  const [replacement, setReplacement] = useState<{ expected: string, source: string, draft?: PairDraft, snapshot?: PairRecipes }>()
  const [setup, setSetup] = useState(false)
  const setupOpener = useRef<HTMLButtonElement>(null)
  const serveHintId = useId()
  const [pairOpen, setPairOpen] = useState<{ id: string, recipes: PairRecipes }>()
  const [checkingPair, setCheckingPair] = useState(false)
  const attempt = useRef(0)
  const [hashAttempt, retryHash] = useState(0)
  const [verified, setVerified] = useState<{ source: string, hash: string | null, attempt: number }>()
  const [intentError, setIntentError] = useState('')
  const startButton = useRef<HTMLButtonElement>(null)
  const occurrence = useRef<Occurrence | null>(null)
  const [savingDefaultRole, setSavingDefaultRole] = useState(false)
  const [addingGrocery, setAddingGrocery] = useState(false)
  const [groceryAddedCount, setGroceryAddedCount] = useState<number | null>(null)
  const [groceryError, setGroceryError] = useState('')

  useEffect(() => {
    if (!saveSuccess) return
    const timer = setTimeout(() => setSaveSuccess(false), 2000)
    return () => clearTimeout(timer)
  }, [saveSuccess])

  useEffect(() => {
    let active = true
    if (!user) {
      setCanDelete(false)
      return () => {
        active = false
      }
    }

    const verifiedEmailAdmin = hasAdminAccessClaims({
      email: user.email,
      email_verified: user.emailVerified,
    })
    if (verifiedEmailAdmin) {
      setCanDelete(true)
      return () => {
        active = false
      }
    }

    setCanDelete(false)
    user
      .getIdTokenResult()
      .then((result) => {
        if (active) {
          setCanDelete(
            hasAdminAccessClaims({
              admin: result.claims.admin,
              email: result.claims.email,
              email_verified: result.claims.email_verified,
            }),
          )
        }
      })
      .catch(() => {
        if (active) setCanDelete(false)
      })
    return () => {
      active = false
    }
  }, [user])

  // Warn on tab close if notes are unsaved
  const notesDirty = note !== (meta?.note || '') || rating !== (meta?.rating || 0)
  useEffect(() => {
    if (!notesDirty || noteRefreshPending) return
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', handler)
    return () => window.removeEventListener('beforeunload', handler)
  }, [notesDirty, noteRefreshPending])

  const handleBack = () => {
    if (notesDirty && !noteRefreshPending) {
      setShowUnsavedBanner(true)
      return
    }
    router.back()
  }

  const cookingMethods = resolveCookingMethods(recipe, meta?.overrides)
  const source = meta?.overrides?.content || recipe.content
  const displayRecipe = effective(recipe, meta)

  const handleSaveNote = async (nextNote = note, appendReply = false) => {
    if (!user || !id || savingNote || noteRefreshPending || metasLoading || metasError) return false
    setSavingNote(true)
    setSaveError('')
    setSaveSuccess(false)
    let persisted = false
    try {
      await saveRecipeMeta(user.uid, id, { note: nextNote, rating })
      setNote(nextNote)
      persisted = true
      if (detailScopeRef.current !== detailScope) return false
      await refetchMetas()
      if (detailScopeRef.current !== detailScope) return false
      setNoteRefreshPending(false)
      setNote(null)
      setRating(null)
      setShowUnsavedBanner(false)
      setSaveSuccess(true)
      return true
    } catch (e: any) {
      if (detailScopeRef.current !== detailScope) return false
      setNoteRefreshPending(persisted)
      setSaveError(
        persisted
          ? 'Saved, but couldn’t refresh the latest recipe data. Retry the refresh.'
          : e?.message || 'Failed to save notes',
      )
      // Appends must not be repeated after a successful write. Back still waits for readback.
      return persisted && appendReply
    } finally {
      if (detailScopeRef.current === detailScope) setSavingNote(false)
    }
  }

  const handleRetryNoteRefresh = async () => {
    setSavingNote(true)
    setSaveError('')
    try {
      await refetchMetas()
      if (detailScopeRef.current !== detailScope) return
      setNoteRefreshPending(false)
      setNote(null)
      setRating(null)
      setShowUnsavedBanner(false)
      setSaveSuccess(true)
    } catch {
      if (detailScopeRef.current === detailScope) {
        setSaveError('Saved, but couldn’t refresh the latest recipe data. Retry the refresh.')
      }
    } finally {
      if (detailScopeRef.current === detailScope) setSavingNote(false)
    }
  }

  // Per-user servings override (Batch 3): writes THIS user's meta.overrides.servings,
  // never the shared recipe doc. Optimistically reflected so the per-serving macros
  // (and any cooked-capture below) recompute live from the shared nutrition.total.
  const handleSetServings = async (servings: number | null) => {
    if (!user || !id) return
    setServingsError('')
    let persisted = false
    try {
      await setServingsOverride(user.uid, id, servings)
      persisted = true
      if (detailScopeRef.current !== detailScope) return
      await refetchMetas()
    } catch {
      if (detailScopeRef.current !== detailScope) return
      setServingsError(
        persisted
          ? 'Serving size saved, but couldn’t refresh the latest recipe data.'
          : 'Couldn’t save your serving size. Please try again.',
      )
    }
  }

  const handleOpenPlanPicker = () => {
    const weeks = getWeekOptions()
    setSelectedWeek(weeks[1]?.weekID || weeks[0].weekID) // default to next week
    setShowPlanPicker(true)
    setPlanAddedLabel('')
    setPlanAddError('')
  }

  const handleConfirmAddToPlan = async () => {
    if (!user || !selectedWeek || addingToPlan) return
    setAddingToPlan(true)
    setPlanAddError('')
    try {
      await addRecipeToWeekPlan(
        user.uid,
        selectedWeek,
        recipe.id,
        resolveRecipeRole({ ...recipe, category: displayRecipe.category }),
      )
      if (detailScopeRef.current !== detailScope) return
      await refetchCookingHistory()
      setPlanAddedLabel(formatWeekLabel(selectedWeek))
      setTimeout(() => {
        setShowPlanPicker(false)
        setPlanAddedLabel('')
      }, 2000)
    } catch (e: any) {
      setPlanAddError(e?.message || 'Failed to add to plan')
    } finally {
      setAddingToPlan(false)
    }
  }

  // Set this recipe's explicit default main/side role on the SHARED doc. Optimistic;
  // changing it never rewrites roles on entries already in any week plan (future adds only).
  const handleSetDefaultRole = async (role: PlannedRole) => {
    if (!user || savingDefaultRole) return
    setRoleError('')
    setSavingDefaultRole(true)
    setRecipe((prev) => ({ ...prev, defaultRole: role }))
    try {
      await setRecipeDefaultRole(recipe.id, role)
      try {
        await refetchRecipes()
      } catch {
        setRoleError('Saved, but couldn’t refresh recipes.')
      }
    } catch {
      setRecipe((current) => ({ ...current, defaultRole: recipe.defaultRole }))
      setRoleError('Couldn’t change the shared role. Check your permissions and retry.')
    } finally {
      setSavingDefaultRole(false)
    }
  }

  const handleDelete = async () => {
    if (!user || deleting) return
    if (!canDelete) {
      setConfirmDelete(false)
      setDeleteError('Only a verified administrator can delete shared recipes.')
      return
    }
    setDeleting(true)
    setDeleteError('')
    try {
      if (!deleted) {
        await deleteRecipe(recipe.id)
        setDeleted(true)
        setConfirmDelete(false)
      }
      if (detailScopeRef.current !== detailScope) return
      try {
        await refetchRecipes()
      } catch {
        setDeleteError('Recipe deleted, but the list couldn’t refresh.')
        return
      }
      if (detailScopeRef.current !== detailScope) return
      router.push('/recipes')
    } catch (e: any) {
      setDeleteError(e?.message || 'Failed to delete recipe')
    } finally {
      setDeleting(false)
    }
  }

  const { ingredients, instructions, description } = useMemo(() => parseRecipeContent(source), [source])
  const canCook = ingredients.length > 0 || instructions.length > 0
  const managed = !!user && !!cooking
  const ready = !deleted && cooking?.ready !== false && (!user || (!metasLoading && !metasError && !favoritesError))
  useEffect(() => {
    if (!managed || !canCook || !ready) return
    let active = true
    computeCookingMappingSourceHash(ingredients, instructions).catch(() => null).then(hash => {
      if (active) setVerified({ source, hash, attempt: hashAttempt })
    })
    return () => { active = false }
  }, [managed, canCook, ready, source, ingredients, instructions, hashAttempt])

  const hash = verified?.source === source && verified.attempt === hashAttempt ? verified.hash : undefined
  const paired = session?.version === 2 ? session : null
  const member = session?.version === 1 ? session : paired?.dishes.find(d => d.recipeId === id)
  const matching = member?.recipeId === id
  const previousId = session?.version === 1 ? session.recipeId : paired?.dishes[paired.active].recipeId
  const previousTitle = previousId && (metas[previousId]?.overrides?.title || recipes.find(row => row.id === previousId)?.title)
  const pairWaiting = !!paired && cooking?.pairStatus === 'checking'
  const pairUnavailable = !!paired && (cooking?.pairStatus === 'unavailable' ||
    cooking?.pairStatus === 'missing' || cooking?.pairStatus === 'denied')
  const valid = matching && hash === member.sourceHash && canCook &&
    (!paired || cooking?.pairStatus === 'verified') &&
    member.stepIndex < Math.max(instructions.length, 1) &&
    member.checkedIndices.every(i => i < ingredients.length && !detectIngredientHeader(ingredients[i]).isHeader)
  const eligible = ready && canCook && (!managed || hash !== undefined) && !checkingPair &&
    !(matching && (pairWaiting || pairUnavailable))
  const catalogReady = ready && !recipesLoading && !recipesError
  const needCatalog = !!(setup || checkingPair || replacement?.draft || paired)
  const catalog = useMemo(() => needCatalog ? recipes.map(row => effective(row, metas[row.id])) : [],
    [needCatalog, recipes, metas])
  const pairVisible = paired && pairOpen?.id === paired.sessionId && cooking?.pairStatus === 'verified' &&
    catalogReady && pairOpen.recipes.every(dish => catalog.some(row => row.id === dish.id &&
      row.content === dish.content && row.title === dish.title && row.cuisine === dish.cuisine && row.category === dish.category))
  const catalogKey = useMemo(() => JSON.stringify([catalogReady, session?.sessionId,
    catalog.map(r => [r.id, r.content, r.title, metas[r.id]?.overrides?.servings])]), [catalogReady, session?.sessionId, catalog, metas])
  useLayoutEffect(() => {
    setCheckingPair(false)
    const counter = attempt
    return () => { counter.current++ }
  }, [catalogKey])
  const temporaryId = cooking?.temporary ? paired?.sessionId : undefined
  const retire = cooking?.end
  useLayoutEffect(() => () => { if (temporaryId) retire?.(temporaryId) }, [temporaryId, retire])

  async function openPair(expected: string | null, draft?: PairDraft, replacingPair = false, reviewed?: PairRecipes) {
    if (!catalogReady || !cooking?.isCurrent?.(expected) || checkingPair) return
    const ids = draft?.ids ?? paired?.dishes.map(d => d.recipeId)
    if (!ids || ids[0] === ids[1]) return
    const first = catalog.find(r => r.id === ids[0]), second = catalog.find(r => r.id === ids[1])
    if (!first || !second) return setIntentError('A dish is missing. Refresh recipes and retry.')
    const snapshot: PairRecipes = reviewed ?? [first, second]
    setSetup(false)
    setIntentError('')
    if (draft && expected && !replacingPair) return setReplacement({ expected, source, draft, snapshot })
    setReplacement(undefined)
    const request = ++attempt.current
    const current = () => request === attempt.current && detailScopeRef.current === detailScope && cooking.isCurrent?.(expected)
    setCheckingPair(true)
    try {
      const results = await readPair(snapshot, user?.uid, metas)
      if (!current()) return
      const recipes: PairRecipes = [results[0].recipe, results[1].recipe]
      if (!draft && paired) {
        if (results.some((r, i) => r.hash !== paired.dishes[i].sourceHash)) throw sourceError('Recipe changed. Review it before restarting.')
        cooking.update(paired.sessionId, s => s.version === 2 ? { ...s, active: s.dishes[0].recipeId === id ? 0 : 1 } : s)
        setPairOpen({ id: paired.sessionId, recipes })
        return
      }
      if (!draft || !(draft.serveAt > Date.now()) || results.some((r, i) => r.count !== draft.times[i].length)) {
        throw sourceError('Review both recipes and choose a future serving time.')
      }
      const dish = (slot: Slot): Dish => ({
        recipeId: draft.ids[slot], sourceHash: results[slot].hash, stepIndex: 0, checkedIndices: [],
        timers: [], times: draft.times[slot], saved: false, occurredAt: null,
      })
      const next: PairedSession = {
        version: 2, sessionId: globalThis.crypto?.randomUUID?.() ?? Date.now() + '-' + Math.random(),
        ownerUid: user?.uid ?? '', active: 0, dishes: [dish(0), dish(1)],
        largeText: false, updatedAt: Date.now(), serveAt: draft.serveAt,
      }
      const temporary = !user || results.some(r => !r.hash)
      const started = temporary ? !expected && cooking.startTemporary?.(next) : cooking.start(next, expected)
      if (started) setPairOpen({ id: next.sessionId, recipes })
      else setIntentError('Couldn’t verify the new session. End any existing session before cooking in memory.')
    } catch (error) {
      if (current()) setIntentError((error as { code?: string }).code === 'source' ? (error as Error).message :
        (error as { code?: string }).code === 'permission-denied' ? 'Permission denied for a dish. Check access and retry.' :
        'Couldn’t read both recipes. Check your connection and retry.')
    } finally {
      if (request === attempt.current) setCheckingPair(false)
    }
  }
  const showing = open?.source === source && (open.id ? valid && open.id === session?.sessionId : !session)
  const replacing = replacement && replacement.expected === session?.sessionId && replacement.source === source
  function launch(expected: string | null, replace = false) {
    if (!eligible || (session?.sessionId ?? null) !== expected) return
    setIntentError('')
    if (valid && paired) return void openPair(expected)
    if (valid && session) return setOpen({ id: session.sessionId, source })
    if (expected && !replace) return setReplacement({ expected, source })
    if (user && cooking && hash) {
      const sessionId = crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
      if (cooking.start({
        version: 1, ownerUid: user.uid, recipeId: id, sessionId, sourceHash: hash, stepIndex: 0,
        timers: [], largeText: false, checkedIndices: [], updatedAt: Date.now(),
      }, expected)) setOpen({ id: sessionId, source })
    } else if (!expected) {
      occurrence.current = null
      setOpen({ source })
    }
    setReplacement(undefined)
  }

  const applyIntent = useEffectEvent(() => {
    if (!intent || !ready || (matching && (pairWaiting || pairUnavailable)) || (canCook && managed && hash === undefined)) return
    consume()
    if (intent.expected !== (session?.sessionId ?? null)) return
    if (intent.resume && !valid) {
      setIntentError('This cooking session can’t be resumed with the current recipe.')
      return
    }
    launch(intent.expected)
  })
  useEffect(() => { applyIntent() }, [intent, ready, canCook, managed, hash, matching, pairWaiting, pairUnavailable])

  async function markCooked(servingsEaten: number) {
    if (!ready || !user || !open || !showing || detailScopeRef.current !== detailScope) throw new Error('Recipe unavailable')
    const owner = open.id && cooking ? cooking.start : null
    const previous = owner ? confirmations.get(owner) : occurrence.current
    const event: Occurrence = previous && previous.session === open.id
      ? previous : { session: open.id, date: new Date() }
    if (event.pending) {
      await event.pending
      return
    }

    const pending = logCookEvent(user.uid, {
      occurredAt: event.date,
      recipeId: displayRecipe.id,
      recipeName: displayRecipe.title,
      perServing: perServingForViewer(recipe.nutrition, meta?.overrides?.servings),
      servingsEaten,
      role: resolveRecipeRole({ ...recipe, category: displayRecipe.category }),
    })
    const submitted = { ...event, pending }
    if (owner) confirmations.set(owner, submitted)
    else occurrence.current = submitted
    try {
      await pending
    } catch (error) {
      if (owner && confirmations.get(owner) === submitted) confirmations.set(owner, event)
      if (!owner && occurrence.current === submitted) occurrence.current = event
      throw error
    }
    // The write is acknowledged: the shared History provider cached its read
    // at sign-in, so ask it to read the server again. Refresh failures are
    // published by the provider and never turn a saved cook into a failed one.
    void refetchCookingHistory()
    // Navigation can unmount the dialog before acknowledgement. The owner
    // closure and session ID prevent a late success from ending a newer cook.
    if (open.id) cooking?.end(open.id)
  }

  function hide() {
    setOpen(undefined)
    setTrigger(null)
    setQuestionStep(undefined)
    startButton.current?.focus({ preventScroll: true })
  }
  useLayoutEffect(() => {
    if (open && !showing) hide()
    if (replacement && !replacing) setReplacement(undefined)
  }, [open, showing, replacement, replacing])

  if (deleted)
    return (
      <div className="detail-content py-10">
        <p role="status">Recipe deleted.</p>
        {deleteError && <p role="alert">{deleteError}</p>}
        <button className="btn-ghost" disabled={deleting} onClick={handleDelete}>
          Retry refresh
        </button>
        <button className="btn-ghost" onClick={() => router.push('/recipes')}>
          My recipes
        </button>
      </div>
    )

  const fav = isFavorite(displayRecipe.id)
  const wanted = isWantToTry(displayRecipe.id)
  // "edited" badge reflects content edits only — a personal servings override has
  // its own nutrition-yield UI and shouldn't read as the recipe being edited.
  const hasOverrides = !!meta?.overrides && Object.keys(meta.overrides).some((k) => k !== 'servings')
  // Share Plan's deduplication and effective lines. The preview never enters this write.
  const handleAddAllToGrocery = async () => {
    if (!user || addingGrocery) return
    setGroceryAddedCount(null)
    setAddingGrocery(true)
    setGroceryError('')
    try {
      await addRecipeIngredientsToGrocery(user.uid, recipe.id, ingredients)
      // Count human ingredient lines (excluding section headers) for the confirmation;
      // the write itself is idempotent per recipe via exact-noun matching.
      setGroceryAddedCount(ingredients.filter((l) => !detectIngredientHeader(l).isHeader).length)
    } catch (e: any) {
      setGroceryError(e?.message || 'Failed to add to grocery')
    } finally {
      setAddingGrocery(false)
    }
  }

  const { title, cuisine, category, content, prepTime, cookTime } = displayRecipe
  const total = getCompleteRecipeTime(prepTime, cookTime)
  // Use only the catalog yield, never an estimate or the viewer's nutrition divisor.
  const original =
    initial.servings && Number.isSafeInteger(initial.servings) && initial.servings > 0 ? initial.servings : undefined
  const context = { title, cuisine, category, ingredients, instructions }
  const ask = (
    <button className="btn-ghost" aria-haspopup="dialog" onClick={(e) => setTrigger(e.currentTarget)}>
      <Sparkles size={18} /> Ask AI
    </button>
  )
  const jump = (target: string, label: string) => (
    <a
      href={'#' + target}
      onClick={(event) => {
        // Don't insert a fragment history entry between the recipe and its list.
        event.preventDefault()
        const node = document.getElementById(target)
        node?.focus({ preventScroll: true })
        node?.scrollIntoView?.()
      }}
    >
      {label}
    </a>
  )
  const hasNotes = !!user || !!displayRecipe.cookNotes?.trim()
  const steps = presentationSteps(content, instructions)
  return (
    <>{favoritesError && matching && <EndCooking />}<LoadingErrorRetry
      loading={false}
      error={favoritesError}
      retry={() => {
        void Promise.allSettled([refetchMetas(), refetchFavorites()])
      }}
      errorPrefix="Couldn’t load your recipe details."
      className="max-w-3xl mx-auto mt-6"
    >
      <div className="recipe-detail-page">
        <div className="detail-content">
          <LoadingErrorRetry
            loading={false}
            error={metasError}
            retry={() => {
              void refetchMetas().catch(() => {})
            }}
            errorPrefix="Couldn’t refresh your recipe details."
            className="mb-4"
          >
            {null}
          </LoadingErrorRetry>
          {showUnsavedBanner && (
            <div className="bg-amber/10 border border-amber/20 rounded-xl p-3 mb-4 flex flex-wrap items-center justify-between gap-3 animate-fade-in">
              <p className="text-amber text-xs font-body">You have unsaved notes. Save before leaving?</p>
              <div className="flex gap-2 shrink-0">
                <button
                  disabled={savingNote || metasLoading || !!metasError}
                  onClick={async () => {
                    if (await handleSaveNote()) router.back()
                  }}
                  className="text-xs font-body text-amber font-semibold"
                >
                  Save now
                </button>
                <button
                  onClick={() => {
                    setShowUnsavedBanner(false)
                    router.back()
                  }}
                  className="text-xs font-body text-faint hover:text-cream"
                >
                  Leave anyway
                </button>
              </div>
            </div>
          )}
          <div className="detail-row detail-tools">
            <button onClick={handleBack} className="flex items-center gap-2">
              <ArrowLeft size={16} /> Back
            </button>

            <div className="flex items-center flex-wrap justify-end gap-1">
              {user && (
                <button onClick={() => setShowEdit(true)} aria-label="Edit recipe">
                  <Pencil size={18} />
                </button>
              )}
              {canDelete && !confirmDelete && (
                <button
                  onClick={() => {
                    setDeleteError('')
                    setConfirmDelete(true)
                  }}
                  aria-label="Delete recipe"
                >
                  <Trash2 size={18} />
                </button>
              )}
              {canDelete && confirmDelete && (
                <div className="flex items-center gap-2 bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2">
                  <span className="text-red-400 text-xs font-body">Delete?</span>
                  <button
                    onClick={handleDelete}
                    disabled={deleting}
                    className="text-red-400 text-xs font-body font-semibold hover:text-red-300"
                  >
                    {deleting ? <Loader2 size={12} className="animate-spin" /> : 'Yes'}
                  </button>
                  <button
                    disabled={deleting}
                    onClick={() => setConfirmDelete(false)}
                    className="text-faint text-xs font-body hover:text-cream"
                  >
                    No
                  </button>
                </div>
              )}
              <button
                onClick={() => toggle(displayRecipe.id)}
                aria-label={fav ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={fav}
              >
                <Heart size={19} fill={fav ? 'currentColor' : 'none'} />
              </button>
              <button
                onClick={() => void toggleWantToTry(displayRecipe.id)}
                aria-label={wanted ? 'Remove from Want to Try' : 'Add to Want to Try'}
                aria-pressed={wanted}
              >
                {wanted ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
              </button>
            </div>
          </div>
          {!user && <p className="text-muted text-sm mb-3">Favorites and Want to Try are saved on this device.</p>}
          {deleteError && (
            <p role="alert" className="text-red-400 text-xs font-body mb-3">
              {deleteError}
            </p>
          )}

          <div className="detail-hero">
            <div className="detail-image">
              <RecipeImage
                src={displayRecipe.imageURL}
                alt={title}
                category={category}
                recipeID={id}
                className="absolute inset-0 w-full h-full"
                emojiClassName="text-6xl"
                loading="eager"
              />
            </div>
            <div className="detail-intro">
              <div className="detail-category">
                {[category, cuisine, hasOverrides && 'edited'].filter(Boolean).join(' · ')}
              </div>
              <h1>{title}</h1>
              <div className="detail-facts">
                <span>
                  <Clock size={16} />
                  {total ? 'Total ' + total.display : 'Time unavailable'}
                </span>
                {original && (
                  <span>
                    <Users size={16} />
                    {original} servings
                  </span>
                )}
                {!!meta?.rating && (
                  <span aria-label={`Rating ${meta.rating} out of 5`}>
                    <Star size={15} fill="currentColor" />
                    {meta.rating}
                  </span>
                )}
                {typeof prepTime === 'string' && prepTime && <span>Prep {prepTime}</span>}
                {typeof cookTime === 'string' && cookTime && <span>Cook {cookTime}</span>}
              </div>
              {cookingMethods?.length ? (
                <p>{cookingMethods.map((method) => COOKING_METHOD_LABELS[method]).join(' · ')}</p>
              ) : null}
              {intentError && <p role="status">{intentError}</p>}
              {(checkingPair || recipesLoading) && <p role="status">Checking recipes…</p>}
              {(recipesError || pairUnavailable || intentError && !intentError.includes('resumed')) && <p>
                {cooking?.pairStatus === 'missing' ? 'A dish is missing.' :
                  cooking?.pairStatus === 'denied' ? 'Permission denied for a dish.' : 'Recipe details unavailable.'}
                <button onClick={() => {
                  cooking?.retryPair?.()
                  invalidateRecipeCache()
                  retryHash(n => n + 1)
                  void Promise.allSettled([refetchRecipes(), refetchMetas()])
                }}>Refresh recipes</button></p>}
              {matching && ready && !pairWaiting && !pairUnavailable && (!canCook || (hash && !valid)) &&
                <p role="alert">The recipe changed. End this session or restart to clear the previous progress and timers.</p>}
              {managed && hash === null && <p role="alert">Couldn’t verify this recipe. Cooking is available in memory only.
                <button onClick={() => retryHash(n => n + 1)}>Retry verification</button></p>}
              {matching && valid && ready && <p>Cooking now · {instructions.length > 0 && `Step ${member.stepIndex + 1} of ${instructions.length} · `}
                {cooking?.storageAvailable ? 'This tab only' : 'Memory only. Reloading loses progress.'}
                {member.timers.map(t => <span key={t.id}> · {t.label} {t.status === 'finished' ? 'Done!' : t.status}</span>)}</p>}
              {matching && !ready && <p>Progress kept while recipe details are unavailable.</p>}
              <div className="detail-actions">
                {matching && !showing && !pairVisible && <EndCooking />}
                {canCook && (
                  <button ref={startButton} disabled={!eligible || (!!session && hash === null)}
                    onClick={() => launch(session?.sessionId ?? null)} className="btn-primary">
                    <ChefHat size={18} /> {matching ? !eligible ? 'Checking recipe…' : valid ? 'Resume cooking' : 'Restart cooking' : 'Start cooking'}
                  </button>
                )}
                {/* Serve together sits beside Start cooking so the two ways to cook are chosen in one place (R10-14). */}
                {!!instructions.length && cooking && <button className="btn-ghost" aria-haspopup="dialog"
                  aria-describedby={matching ? undefined : serveHintId}
                  ref={setupOpener} disabled={!catalogReady || checkingPair} onClick={() => setSetup(true)}>
                  <Layers size={17} aria-hidden="true" />Serve together</button>}
                {user && (
                  <div
                    className="detail-plan"
                    onKeyDown={(e) => {
                      if (e.key === 'Escape' && showPlanPicker) {
                        setShowPlanPicker(false)
                        planButtonRef.current?.focus()
                      }
                    }}
                  >
                    <button
                      ref={planButtonRef}
                      disabled={addingToPlan}
                      onClick={handleOpenPlanPicker}
                      aria-expanded={showPlanPicker}
                      aria-label="Add to Plan"
                      className="btn-ghost"
                    >
                      <Calendar size={15} />
                      Plan
                    </button>

                    {showPlanPicker && (
                      <div className="mt-3 bg-surface border border-border rounded-xl shadow-lg w-full animate-fade-in">
                        {planAddedLabel ? (
                          <div className="p-4 text-center">
                            <p className="text-green-400 text-sm font-body font-medium">Added to {planAddedLabel}!</p>
                          </div>
                        ) : (
                          <>
                            <p className="text-cream text-sm font-body font-medium px-4 pt-3 pb-2">Add to meal plan</p>
                            <div className="px-2 pb-2">
                              {getWeekOptions().map((w, i) => (
                                <button
                                  key={w.weekID}
                                  disabled={addingToPlan}
                                  onClick={() => setSelectedWeek(w.weekID)}
                                  aria-pressed={selectedWeek === w.weekID}
                                  className={`w-full text-left px-3 py-2 rounded-lg text-sm font-body transition-colors flex items-center gap-2 ${
                                    selectedWeek === w.weekID
                                      ? 'bg-amber/10 text-amber'
                                      : 'text-faint hover:text-cream hover:bg-card'
                                  }`}
                                >
                                  <span
                                    className={`w-3 h-3 rounded-full border-2 shrink-0 ${
                                      selectedWeek === w.weekID ? 'border-amber bg-amber' : 'border-faint/30'
                                    }`}
                                  />
                                  {w.label}
                                  {i === 0 && <span className="text-faint/40 text-xs ml-auto">this week</span>}
                                </button>
                              ))}
                            </div>
                            {planAddError && (
                              <p role="alert" className="text-red-400 text-[11px] font-body px-4 pb-1">
                                {planAddError}
                              </p>
                            )}
                            <div className="flex gap-2 px-4 pb-3">
                              <button
                                onClick={() => {
                                  setShowPlanPicker(false)
                                  planButtonRef.current?.focus()
                                }}
                                className="btn-ghost text-xs flex-1"
                              >
                                Cancel
                              </button>
                              <button
                                onClick={handleConfirmAddToPlan}
                                disabled={addingToPlan}
                                className="btn-primary text-xs flex-1 flex items-center justify-center gap-1.5"
                              >
                                {addingToPlan ? <Loader2 size={12} className="animate-spin" /> : null}
                                Add
                              </button>
                            </div>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
              {!!instructions.length && cooking && !matching && <p id={serveHintId} className="detail-hint detail-serve-hint">
                Cooking two dishes for one meal? Serve together times both. Start cooking is for this recipe alone.</p>}
              <div className="detail-actions">
                {ask}
                {displayRecipe.sourceURL && (
                  <a href={displayRecipe.sourceURL} target="_blank" rel="noopener noreferrer">
                    <ExternalLink size={16} /> Source
                  </a>
                )}
              </div>
            </div>
          </div>
          {(ingredients.length > 0 || instructions.length > 0 || hasNotes) && (
            <nav className="detail-jumps" aria-label="On this recipe">
              {ingredients.length > 0 && jump('recipe-ingredients', 'Ingredients')}
              {instructions.length > 0 && jump('recipe-instructions', 'Steps')}
              {hasNotes && jump('recipe-notes', 'Notes')}
            </nav>
          )}
          {description &&
            !ingredients.includes(description) &&
            !instructions.includes(description) &&
            (ingredients.length > 0 || instructions.length > 0) && <p className="mb-6">{description}</p>}
          <div className="detail-pair">
            {ingredients.length > 0 && (
              <section id="recipe-ingredients" tabIndex={-1}>
                <h2>Ingredients</h2>
                <IngredientList key={content} lines={ingredients} original={original} />
                {user && (
                  <div className="flex flex-col items-stretch mt-5 gap-1">
                    <button
                      onClick={handleAddAllToGrocery}
                      disabled={addingGrocery}
                      className="btn-ghost text-xs flex items-center gap-1.5 disabled:opacity-50"
                    >
                      {addingGrocery ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : groceryAddedCount != null ? (
                        <Check size={13} />
                      ) : (
                        <ShoppingCart size={13} />
                      )}
                      {addingGrocery ? 'Adding…' : groceryAddedCount != null ? 'Add again' : 'Add all to grocery'}
                    </button>
                    {groceryAddedCount != null && (
                      <span role="status" className="text-green-400 text-[11px] font-body">
                        Added {groceryAddedCount} ingredient{groceryAddedCount !== 1 ? 's' : ''} to grocery ✓
                      </span>
                    )}
                    {groceryError && (
                      <span role="alert" className="text-red-400 text-[11px] font-body">
                        {groceryError}
                      </span>
                    )}
                  </div>
                )}
              </section>
            )}
            <div className="detail-method">
              {instructions.length > 0 && (
                <section id="recipe-instructions" tabIndex={-1}>
                  <h2>Instructions</h2>
                  <ol>
                    {steps.map(({ step, number }, i) =>
                      !number ? (
                        <li key={i}>
                          <h3>{step}</h3>
                        </li>
                      ) : (
                        <li key={i} className="detail-step">
                          <b>{number}</b>
                          <p>{step}</p>
                        </li>
                      ),
                    )}
                  </ol>
                </section>
              )}
              {!instructions.length && !ingredients.length && (
                <section>
                  <h2>Recipe</h2>
                  <pre className="whitespace-pre-wrap font-body">{content || 'No recipe text available.'}</pre>
                </section>
              )}
              <div className="detail-row detail-help">
                <div>
                  <h3>Recipe assistant</h3>
                  <p>Swap an ingredient, adapt the dish or change portions.</p>
                </div>
                {ask}
              </div>
              <div id="recipe-notes" tabIndex={-1}>
                {displayRecipe.cookNotes?.trim() && (
                  <section className="detail-section mb-8" aria-labelledby="recipe-cook-notes">
                    <h2 id="recipe-cook-notes" className="font-display text-2xl text-cream font-light mb-4">
                      Cook Notes
                    </h2>
                    <p className="text-sm font-body text-muted leading-relaxed whitespace-pre-wrap break-words">
                      {displayRecipe.cookNotes}
                    </p>
                  </section>
                )}

                {user && !!meta?.topComments?.length && (
                  <PrivateComments
                    key={user.uid + displayRecipe.id}
                    comments={meta.topComments}
                    onDelete={async () => {
                      await saveRecipeMeta(user.uid, displayRecipe.id, { topComments: [] })
                      if (detailScopeRef.current === detailScope)
                        await refetchMetas().catch(() => {
                          // The provider displays the refresh error and a read-only retry.
                        })
                    }}
                  />
                )}
                {user && (
                  <section className="detail-personal">
                    <h2 className="font-display text-xl text-cream font-light mb-4">My Notes</h2>
                    <div className="mb-4">
                      <p className="text-faint text-xs font-body uppercase tracking-widest mb-2">Rating</p>
                      <StarRating
                        value={rating}
                        onChange={(v) => {
                          if (!savingNote && !noteRefreshPending) setRating(v)
                        }}
                      />
                      {rating > 0 && (
                        <p className="text-amber text-xs font-body mt-1">
                          {rating} star{rating !== 1 ? 's' : ''}
                        </p>
                      )}
                    </div>
                    <div className="mb-4">
                      <textarea
                        disabled={savingNote || noteRefreshPending}
                        aria-label="Recipe notes"
                        value={note}
                        onChange={(e) => setNote(e.target.value)}
                        placeholder="Add your notes, modifications, tips..."
                        rows={4}
                        className="input-field resize-none"
                      />
                    </div>
                    <button
                      onClick={() => handleSaveNote()}
                      disabled={savingNote || noteRefreshPending || metasLoading || !!metasError}
                      className="btn-primary flex items-center gap-2"
                    >
                      {savingNote ? <Loader2 size={14} className="animate-spin" /> : null}
                      Save Notes
                    </button>
                    {saveSuccess && <p className="text-green-400 text-xs font-body mt-2">Saved!</p>}
                    {saveError && (
                      <p role="alert" className="text-red-400 text-xs font-body mt-2">
                        {saveError}
                      </p>
                    )}
                    {noteRefreshPending && (
                      <button onClick={handleRetryNoteRefresh} disabled={savingNote} className="btn-ghost mt-2 text-xs">
                        Retry refresh
                      </button>
                    )}
                  </section>
                )}
              </div>
              {/* Meal-plan default role (shared recipe property; distinct from the per-week
          toggle on the plan page). Shows the effective default; "from category" hints
          when not yet explicitly set. */}
              {user && (
                <div className="flex flex-wrap items-center gap-2 mb-6">
                  <span className="text-faint text-xs font-body">Shared default for future meals</span>
                  <div className="inline-flex shrink-0 rounded-lg border border-border overflow-hidden">
                    {(['main', 'side'] as const).map((r) => {
                      const active = resolveRecipeRole({ ...recipe, category: displayRecipe.category }) === r
                      return (
                        <button
                          key={r}
                          onClick={() => handleSetDefaultRole(r)}
                          disabled={savingDefaultRole}
                          className={`px-3 min-h-[44px] text-xs font-body capitalize transition-colors disabled:opacity-50 ${
                            active ? 'bg-amber/15 text-amber' : 'text-faint hover:text-cream'
                          }`}
                          aria-pressed={active}
                        >
                          {r}
                        </button>
                      )
                    })}
                  </div>
                  {recipe.defaultRole !== 'main' && recipe.defaultRole !== 'side' && (
                    <span className="text-faint text-xs font-body">from category</span>
                  )}
                </div>
              )}

              {roleError && <p role="alert">{roleError}</p>}
              <NutritionSection
                nutrition={recipe.nutrition}
                recipeId={recipe.id}
                overrideServings={meta?.overrides?.servings}
                onSetOverrideServings={handleSetServings}
                onCalculated={(nutrition: RecipeNutrition) => setRecipe((r) => ({ ...r, nutrition }))}
              />

              {servingsError && (
                <p role="alert" className="text-red-400 text-xs font-body mb-4">
                  {servingsError}
                </p>
              )}
            </div>
          </div>
          <RecipeAssistant
            key={JSON.stringify([title, cuisine, category, content])}
            stepIndex={questionStep}
            recipe={context}
            image={displayRecipe.imageURL}
            yieldCount={original}
            trigger={trigger}
            close={() => { setTrigger(null); setQuestionStep(undefined) }}
            save={(reply) => handleSaveNote(note ? note + '\n\n' + reply : reply, true)}
            saving={savingNote}
            saveError={saveError}
            dirty={notesDirty}
            blocked={!!metasLoading || !!metasError}
            refresh={noteRefreshPending ? handleRetryNoteRefresh : undefined}
          />
        </div>

        {setup && catalogReady && <ServeTogether recipes={catalog} initialId={id} onClose={() => setSetup(false)}
          onStart={draft => void openPair(session?.sessionId ?? null, draft)} />}
        {replacing && session && replacement && <CookingPrompt
          title={matching && !replacement.draft ? 'Restart this recipe?' : 'Replace this session?'} close={() => setReplacement(undefined)}>
          <p>Starting again clears progress and timers for {previousTitle || 'your previous recipe'}.</p>
          {(!matching || replacement.draft) && <button onClick={() => {
            if (notesDirty && !noteRefreshPending && !window.confirm('Leave without saving your note and rating?')) return
            setReplacement(undefined)
            if (previousId === id && valid) launch(session.sessionId)
            else router.push(`/recipes/${encodeURIComponent(previousId!)}#resume`)
          }}>Resume instead</button>}
          <button className="cook-primary" disabled={replacement.draft ? !catalogReady : !eligible || !hash}
            onClick={() => replacement.draft ? void openPair(replacement.expected, replacement.draft, true, replacement.snapshot) :
              launch(replacement.expected, true)}>
            End &amp; start new
          </button>
        </CookingPrompt>}
        {pairVisible && pairOpen && paired && cooking && <PairKitchen key={paired.sessionId}
          recipes={pairOpen.recipes} session={paired} runtime={cooking}
          detailId={id} dirty={notesDirty} saving={savingNote} error={saveError}
          refresh={noteRefreshPending ? handleRetryNoteRefresh : undefined}
          append={reply => handleSaveNote(note ? note + '\n\n' + reply : reply, true)}
          close={() => {
            if (cooking.temporary) cooking.end(paired.sessionId)
            setPairOpen(undefined)
            const opener = matching ? startButton : setupOpener
            opener.current?.focus({ preventScroll: true })
          }} />}
        {showing && open && (
          <>
            <CookingPhoto src={displayRecipe.imageURL} />
            <CookingMode
              key={open.id}
              sessionId={open.id}
              onAskStep={(step, button) => { setQuestionStep(step); setTrigger(button) }}
              onEndSession={() => {
                if (open.id) cooking?.end(open.id)
                hide()
              }}
              title={displayRecipe.title}
              ingredients={ingredients}
              instructions={instructions}
              persistedMap={recipe.cookingStepIngredientMap}
              sourceURL={displayRecipe.sourceURL}
              onClose={hide}
              onMarkCooked={user ? markCooked : undefined}
            />
          </>
        )}

        {showEdit && recipe && user && (
          <RecipeEditModal
            key={`${user.uid}:${recipe.id}`}
            recipe={recipe}
            meta={meta}
            onClose={() => setShowEdit(false)}
            onSaved={() => refetchMetas()}
            onNutritionSaved={(nutrition: RecipeNutrition) => setRecipe((r) => ({ ...r, nutrition }))}
          />
        )}
      </div>
    </LoadingErrorRetry></>
  )
}

// One verified pair owns this mounted workspace. An unmounted continuation can
// acknowledge a submitted transaction on its original runtime, never submit another.
function reviewClock() {
  // The review retains this callback across both awaits, including a midnight
  // boundary. Only dispatched dishes persist an occurrence.
  let confirmed: number | undefined
  return () => confirmed ??= Date.now()
}

function PairKitchen({ session, recipes, runtime, close, detailId, dirty, append, saving, error, refresh }: {
  session: PairedSession, recipes: PairRecipes, runtime: Runtime, close: () => void,
  detailId: string, dirty: boolean, append: (reply: string) => Promise<boolean>,
  saving: boolean, error: string, refresh?: () => Promise<void>,
}) {
  const { user } = useAuth()
  const { metas, refetchMetas, refetchCookingHistory } = useAppData()
  const live = useRef(false)
  const [ask, setAsk] = useState<{ button: HTMLButtonElement, step: number }>()
  const [writing, setWriting] = useState(false)
  const [noteError, setNoteError] = useState('')
  const [needsRefresh, setNeedsRefresh] = useState(false)
  const { active, sessionId } = session
  const dish = recipes[active]
  const { ingredients, instructions } = useMemo(() => parseRecipeContent(dish.content), [dish.content])
  useLayoutEffect(() => {
    live.current = true
    return () => { live.current = false }
  }, [])
  const current = () => live.current && runtime.isCurrent?.(sessionId) && user?.uid === session.ownerUid

  const confirmedAt = reviewClock()
  async function saveDish(slot: Slot, servings: number) {
    if (!user || !current() || !Number.isFinite(servings) || servings <= 0) throw sourceError('Unavailable')
    const prior = session.dishes[slot]
    if (prior.saved) return
    const key = sessionId + ':' + slot
    const writes = pairWrites.get(runtime.start) ?? new Map<string, Promise<void>>()
    pairWrites.set(runtime.start, writes)
    const existing = writes.get(key)
    if (existing) return existing
    const occurredAt = prior.occurredAt ?? confirmedAt()
    async function submit(uid: string) {
      const fresh = await readPair(recipes, uid, metas)
      if (!current() || fresh.some((item, i) => item.hash !== session.dishes[i].sourceHash)) throw sourceError('Unavailable')
      const { recipe, divisor } = fresh[slot]
      let accepted = false
      runtime.update(sessionId, previous => {
        if (previous.version !== 2 || previous.dishes[slot].saved) return previous
        previous.dishes[slot].occurredAt = occurredAt
        accepted = true
        return previous
      })
      if (!accepted || !current()) throw sourceError('Unavailable')
      await logCookEvent(uid, {
        recipeId: recipe.id, recipeName: recipe.title, occurredAt: new Date(occurredAt),
        role: resolveRecipeRole(recipe), perServing: perServingForViewer(recipe.nutrition, divisor), servingsEaten: servings,
      })
      runtime.update(sessionId, previous => {
        if (previous.version === 2 && previous.dishes[slot].occurredAt === occurredAt) previous.dishes[slot].saved = true
        return previous
      })
      // Only an acknowledged dish reaches this point, so a partial session
      // shows exactly the dishes the server confirmed. A failed or unconfirmed
      // save threw above and leaves History untouched.
      void refetchCookingHistory()
    }
    const pending = submit(user.uid)
    writes.set(key, pending)
    try { await pending } finally { writes.delete(key) }
  }

  async function saveReply(reply: string) {
    if (!user || !current() || writing) return false
    if (dish.id === detailId) return append(reply)
    setWriting(true)
    setNoteError('')
    let written = false
    try {
      const meta = await getRecipeMeta(user.uid, dish.id)
      if (!current()) return false
      await saveRecipeMeta(user.uid, dish.id, { note: meta?.note ? meta.note + '\n\n' + reply : reply })
      written = true
      if (!current()) return false
      await refetchMetas()
      return true
    } catch {
      if (current()) {
        setNeedsRefresh(written)
        setNoteError(written ? 'Saved, but couldn’t refresh the latest recipe data.' : 'Couldn’t save the note. Retry.')
      }
      return false
    } finally {
      if (current()) setWriting(false)
    }
  }

  return <>
    <CookingPhoto src={dish.imageURL} />
    <CookingMode title={dish.title} ingredients={ingredients} instructions={instructions}
      persistedMap={dish.cookingStepIngredientMap} sourceURL={dish.sourceURL}
      sessionId={sessionId} pair={{ recipes, onSaveDish: saveDish }}
      onAskStep={(step, button) => setAsk({ step, button })}
      onClose={close} onEndSession={() => { runtime.end(sessionId); close() }}
      onMarkCooked={user ? servings => saveDish(active, servings) : undefined} />
    <div className="detail-content contents">
      {recipes.map((row, slot) => {
        const own = row.id === detailId
        const selected = slot === active
        const parsed = parseRecipeContent(row.content)
        return <RecipeAssistant key={row.id} recipe={{ title: row.title, category: row.category,
          cuisine: row.cuisine, ingredients: parsed.ingredients, instructions: parsed.instructions }}
          image={row.imageURL} yieldCount={row.servings}
          stepIndex={selected ? ask?.step : undefined} trigger={selected ? ask?.button ?? null : null}
          close={() => setAsk(undefined)} save={saveReply} saving={own ? saving : writing}
          saveError={own ? error : noteError} dirty={own && dirty} blocked={!selected}
          refresh={own ? refresh : needsRefresh ? refetchMetas : undefined} />
      })}
    </div>
  </>
}
