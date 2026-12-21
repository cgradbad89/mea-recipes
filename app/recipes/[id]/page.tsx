'use client'

import PrivateComments from '@/components/PrivateComments'

import { useState, useEffect, useLayoutEffect, useRef } from 'react'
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
} from 'lucide-react'
import {
  getRecipeById,
  parseRecipeContent,
  deleteRecipe,
  getCompleteRecipeTime,
  detectIngredientHeader,
  setRecipeDefaultRole,
} from '@/lib/recipes'
import {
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
}: {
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

  useLayoutEffect(() => () => pending.current?.abort(), [])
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

  async function send(text: string) {
    const content = text.trim()
    if (!user || pending.current || !content || saving || blocked) return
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
      setInput(content)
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
      aria-labelledby="assistant-title"
      aria-modal="true"
      onCancel={(event) => {
        event.preventDefault()
        close()
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault()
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
        <h2 id="assistant-title">Recipe assistant</h2>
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
            <p>AI suggestions can be wrong. Check them before cooking.</p>
            <div className="assistant-options">
              {starters.map((label) => (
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
            {last && !loading && messages.at(-2)?.content === starters[0] && (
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
              <button disabled={blocked || saving} className="btn-ghost" onClick={() => send(failed)}>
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
  const { user } = useAuth()
  const [arrivalOwner] = useState(user?.uid)
  useLayoutEffect(() => {
    if (user?.uid !== arrivalOwner && location.hash === '#cook' && location.pathname === `/recipes/${id}`) {
      history.replaceState(history.state, '', location.pathname + location.search)
    }
  }, [arrivalOwner, user?.uid, id])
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

  if (loading) {
    return (
      <div className="app-loading" role="status" aria-busy="true" aria-label="Loading recipe">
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
      <LoadingErrorRetry
        loading={false}
        error={recipeError}
        retry={() => setRecipeLoadAttempt((attempt) => attempt + 1)}
        errorPrefix="Couldn’t load this recipe."
        className="max-w-3xl mx-auto mt-6"
      >
        {null}
      </LoadingErrorRetry>
    )
  }

  if (!recipe) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="font-display text-3xl text-faint">Recipe not found</p>
        <button onClick={() => router.back()} className="btn-ghost">
          Go back
        </button>
      </div>
    )
  }

  return <RecipeDetail key={user?.uid} id={id} initial={recipe} />
}

function RecipeDetail({ id, initial }: { id: string; initial: Recipe }) {
  const router = useRouter()
  const { user } = useAuth()
  const {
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
  const [showCookingMode, setShowCookingMode] = useState(false)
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
  const displayRecipe = {
    ...recipe,
    title: meta?.overrides?.title || recipe.title,
    cuisine: meta?.overrides?.cuisine || recipe.cuisine,
    category:
      normalizeRecipeCategory(meta?.overrides?.category ?? recipe.category, recipe.id) ??
      meta?.overrides?.category ??
      recipe.category,
    content: meta?.overrides?.content || recipe.content,
    imageURL: meta?.overrides?.imageURL || recipe.imageURL,
    prepTime: meta?.overrides?.prepTime || recipe.prepTime || '',
    cookTime: meta?.overrides?.cookTime || recipe.cookTime || '',
  }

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

  const { ingredients, instructions, description } = parseRecipeContent(displayRecipe.content)
  const canCook = ingredients.length > 0 || instructions.length > 0
  useEffect(() => {
    if (!user || deleted || metasLoading || metasError || !canCook || recipe.id !== id) return
    if (location.hash !== '#cook' || location.pathname !== `/recipes/${id}`) return
    history.replaceState(history.state, '', location.pathname + location.search)
    setShowCookingMode(true)
  }, [user, deleted, metasLoading, metasError, canCook, recipe.id, id])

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
    <LoadingErrorRetry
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
              <div className="detail-actions">
                {canCook && (
                  <button onClick={() => setShowCookingMode(true)} className="btn-primary">
                    <ChefHat size={18} /> Start cooking
                  </button>
                )}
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
            recipe={context}
            image={displayRecipe.imageURL}
            yieldCount={original}
            trigger={trigger}
            close={() => setTrigger(null)}
            save={(reply) => handleSaveNote(note ? note + '\n\n' + reply : reply, true)}
            saving={savingNote}
            saveError={saveError}
            dirty={notesDirty}
            blocked={!!metasLoading || !!metasError}
            refresh={noteRefreshPending ? handleRetryNoteRefresh : undefined}
          />
        </div>

        {showCookingMode && (
          <CookingMode
            title={displayRecipe.title}
            ingredients={ingredients}
            instructions={instructions}
            persistedMap={recipe.cookingStepIngredientMap}
            sourceURL={displayRecipe.sourceURL}
            onClose={() => setShowCookingMode(false)}
            onMarkCooked={
              user
                ? async (servingsEaten: number) => {
                    // One shared cooked-capture pathway with the plan page checkmark:
                    // updates this week's plan + writes a single is_cook_event log entry.
                    await logCookEvent(user.uid, {
                      recipeId: displayRecipe.id,
                      recipeName: displayRecipe.title,
                      // Log the macros THIS user sees — derived from their effective
                      // serving size (override ?? shared default), not the shared default.
                      perServing: perServingForViewer(recipe.nutrition, meta?.overrides?.servings),
                      servingsEaten,
                      role: resolveRecipeRole({ ...recipe, category: displayRecipe.category }),
                    })
                  }
                : undefined
            }
          />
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
    </LoadingErrorRetry>
  )
}
