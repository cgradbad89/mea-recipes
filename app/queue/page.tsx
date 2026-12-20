'use client'

import SignInPrompt from '@/components/SignInPrompt'

import Link from 'next/link'
import { useState, useEffect, useCallback, useRef } from 'react'
import { useAuth } from '@/lib/AuthContext'
import { getQueue, deleteFromQueue, addToQueue, QueuedRecipe } from '@/lib/queue'
import AddRecipeModal from '@/components/AddRecipeModal'
import { Loader2, ChefHat, Plus, Compass } from 'lucide-react'
import { QueueCard } from '@/components/QueueCard'
import LoadingErrorRetry from '@/components/LoadingErrorRetry'
import { useAppData } from '@/components/AppDataProvider'
import {
  createBookmarklet,
  receiveBookmarkletCapture,
  bookmarkletIngestRequest,
  type BookmarkletCaptureV1,
} from '@/lib/bookmarklet'

function BookmarkletCopy() {
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)
  const code = createBookmarklet()
  const copy = async () => {
    setFailed(false)
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setFailed(true)
    }
  }
  return (
    <div className="space-y-2">
      {failed && <p role="alert">Couldn’t copy. Allow clipboard access and try again.</p>}
      <div className="bg-ink/60 rounded-xl p-3 overflow-x-auto">
        <code className="text-amber/80 text-xs font-mono whitespace-nowrap">{code.substring(0, 80)}...</code>
      </div>
      <button onClick={copy} className="btn-primary flex items-center gap-2 text-xs w-full sm:w-auto justify-center">
        {copied ? '✓ Copied!' : 'Copy bookmarklet code'}
      </button>
    </div>
  )
}

export default function QueuePage() {
  const { user, loading: authLoading } = useAuth()
  const [adding, setAdding] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const layer = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (adding && !layer.current?.open) layer.current?.showModal?.()
  }, [adding, authLoading, user?.uid])
  const { refetchRecipes } = useAppData()
  const [items, setItems] = useState<QueuedRecipe[]>([])
  const [itemsOwner, setItemsOwner] = useState<string | null>(null)
  const loadNumber = useRef(0)
  const [loading, setLoading] = useState(true)
  const [queueError, setQueueError] = useState('')
  const [bmIngesting, setBmIngesting] = useState(false)
  const [bmError, setBmError] = useState('')
  const [cookNotesNotice, setCookNotesNotice] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [actionError, setActionError] = useState('')
  const [capture, setCapture] = useState<BookmarkletCaptureV1 | null>(null)
  const launch = useRef<{ nonce: string; error: string } | null>(null)
  const ingestedNonce = useRef('')
  const ingestOwner = useRef<string | null>(null)

  const uid = user?.uid
  const loadQueue = useCallback(
    async (background = false) => {
      const request = ++loadNumber.current
      if (!uid) {
        setItemsOwner(null)
        setItems([])
        setLoading(false)
        return
      }
      if (!background) setLoading(true)
      setQueueError('')
      try {
        const q = await getQueue(uid)
        if (request !== loadNumber.current) return
        setItemsOwner(uid)
        setItems(q)
      } catch (error) {
        if (request !== loadNumber.current) return
        if (background) {
          setActionError('Couldn’t refresh the queue. Reload to see the latest drafts.')
          return
        }
        setItemsOwner(uid)
        setQueueError(error instanceof Error ? error.message : 'Failed to load your queue')
      } finally {
        if (request === loadNumber.current) setLoading(false)
      }
    },
    [uid],
  )

  useEffect(() => {
    setToast(null)
    setActionError('')
    setCookNotesNotice('')
    void loadQueue()
    const refresh = () => {
      void loadQueue(true)
    }
    window.addEventListener('mea:queue-added', refresh)
    return () => {
      window.removeEventListener('mea:queue-added', refresh)
    }
  }, [loadQueue])

  // Capture reception must mount even while Firebase auth is still loading.
  useEffect(() => {
    if (!launch.current) {
      const params = new URLSearchParams(window.location.search)
      if (!params.has('capture') && !params.has('ingest')) return
      launch.current = {
        nonce: params.get('nonce') || '',
        error: params.has('ingest')
          ? 'This bookmarklet is outdated. Copy the current code below and launch it again.'
          : params.get('capture') !== '1' || !/^[a-f0-9]{32}$/.test(params.get('nonce') || '')
            ? 'Invalid bookmarklet capture session.'
            : params.has('captureError')
              ? 'Bookmarklet capture timed out. Launch it again from the recipe page.'
              : '',
      }
      window.history.replaceState({}, '', '/queue')
    }
    const session = launch.current
    if (session.error) {
      setBmError(session.error)
      return
    }
    setBmIngesting(true)
    setBmError('')
    let active = true
    const receiver = receiveBookmarkletCapture(window, session.nonce)
    void receiver.promise
      .then((value) => {
        if (active) setCapture(value)
      })
      .catch((error) => {
        if (active) {
          setBmError(error.message)
          setBmIngesting(false)
        }
      })
    return () => {
      active = false
      receiver.cancel()
    }
  }, [])

  useEffect(() => {
    if (!user || authLoading || !capture) return
    if (ingestedNonce.current === capture.nonce) {
      if (ingestOwner.current !== user.uid)
        setBmError('Account changed. Check the original queue before launching again.')
      setBmIngesting(false)
      return
    }
    ingestedNonce.current = capture.nonce
    ingestOwner.current = user.uid
    let active = true
    const controller = new AbortController()
    const ingest = async () => {
      try {
        const token = await user.getIdToken()
        if (!active) return
        const response = await fetch('/api/ai-ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(bookmarkletIngestRequest(capture)),
          signal: controller.signal,
        })
        const data = await response.json()
        if (!active) return
        if (!response.ok || data.error) throw new Error(data.error || 'Recipe parsing failed')
        await addToQueue(user.uid, {
          title: data.title || 'Untitled Recipe',
          cuisine: data.cuisine || '',
          category: data.category || '',
          imageURL: data.imageURL || '',
          description: data.description || '',
          ...(capture.topComments?.length ? { topComments: capture.topComments } : {}),
          ...(data.cookNotes !== undefined ? { cookNotes: data.cookNotes } : {}),
          servings: data.servings || '',
          prepTime: data.prepTime || '',
          cookTime: data.cookTime || '',
          ...(data.sourceNutrition ? { sourceNutrition: data.sourceNutrition } : {}),
          ...(data.suggestedCookingMethods ? { suggestedCookingMethods: data.suggestedCookingMethods } : {}),
          ingredients: data.ingredients || [],
          instructions: data.instructions || [],
          sourceURL: capture.sourceURL,
        })
        if (active) {
          setCookNotesNotice(
            capture.cookNotesOmitted
              ? 'Recipe added to the queue. The source Cook Notes could not be copied. You can add them while reviewing the recipe.'
              : capture.cookNotes?.trim()
                ? ''
                : 'No tips or notes found on this page',
          )
          await loadQueue(true)
        }
      } catch (error) {
        if (active)
          setBmError(
            (error instanceof Error ? error.message : 'Couldn’t import this recipe.') +
              ' Check your queue before launching the bookmarklet again.',
          )
      } finally {
        if (active) setBmIngesting(false)
      }
    }
    void ingest()
    return () => {
      active = false
      controller.abort()
    }
  }, [user, authLoading, capture, loadQueue])

  const handleDiscard = async (id: string) => {
    if (!user) return
    const request = loadNumber.current
    setActionError('')
    try {
      await deleteFromQueue(user.uid, id)
      if (request !== loadNumber.current) return
      setItems((prev) => prev.filter((i) => i.id !== id))
      setToast('Removed from queue')
      setTimeout(() => setToast(null), 2000)
    } catch {
      if (request !== loadNumber.current) return
      setActionError('Couldn’t remove that recipe from the queue — try again.')
    }
  }

  const handlePublish = (id: string) => {
    setItems((prev) => prev.filter((i) => i.id !== id))
    setToast('Published to your recipes!')
    setTimeout(() => setToast(null), 2000)
  }

  if (authLoading)
    return (
      <p className="queue-page" role="status">
        Loading review queue…
      </p>
    )
  if (!user) {
    return <SignInPrompt title="Review queue" message="Sign in to view your queue" />
  }

  return (
    <div className="queue-page">
      {toast && (
        <div role="status" className="queue-toast">
          {toast}
        </div>
      )}
      <div className="queue-inner">
        <h1>Review queue</h1>
        <p>Check each private draft before publishing it to the shared collection.</p>
        {actionError && (
          <p
            role="alert"
            className="mb-6 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-red-400 text-sm font-body"
          >
            {actionError}
          </p>
        )}

        {bmIngesting && (
          <div role="status" className="flex items-center gap-3 mb-6 p-4 bg-amber/5 border border-amber/20 rounded-2xl">
            <Loader2 size={16} className="animate-spin text-amber" />
            <p className="text-amber text-sm font-body">Parsing recipe from bookmarklet...</p>
          </div>
        )}
        {bmError && (
          <p
            role="alert"
            className="mb-6 rounded-xl border border-red-400/20 bg-red-400/5 px-4 py-3 text-red-400 text-sm font-body"
          >
            Couldn’t import the bookmarklet recipe. {bmError}
          </p>
        )}
        {capture?.topCommentsOmitted && (
          <p role="status">Top comments could not be copied. Recipe import continues without them.</p>
        )}
        {cookNotesNotice && (
          <p
            role="status"
            className="mb-6 rounded-xl border border-amber/20 bg-amber/5 px-4 py-3 text-amber text-sm font-body"
          >
            {cookNotesNotice}
          </p>
        )}

        <LoadingErrorRetry
          loading={loading || itemsOwner !== user.uid}
          error={queueError}
          retry={() => {
            void loadQueue()
          }}
          errorPrefix="Couldn’t load your recipe queue."
        >
          {items.length === 0 ? (
            <div className="text-center py-10">
              <ChefHat size={40} className="text-faint mx-auto mb-4" />
              <p className="font-display text-2xl text-faint font-light mb-2">Queue is empty</p>
              <p className="text-faint text-sm font-body">
                Choose Add Recipe to import a URL, paste recipe text, or enter a recipe manually.
              </p>
            </div>
          ) : (
            <div className="queue-list">
              {items.map((item) => (
                <QueueCard
                  key={user.uid + item.id}
                  item={item}
                  uid={user.uid}
                  onCommitted={() => {
                    void refetchRecipes().catch(() => {})
                  }}
                  onPublish={handlePublish}
                  onDiscard={handleDiscard}
                />
              ))}
            </div>
          )}
        </LoadingErrorRetry>
        <div className="queue-links">
          <Link href="/discover" className="btn-ghost">
            <Compass size={18} />
            Find new ideas
          </Link>
          <button className="btn-primary" ref={addButton} onClick={() => setAdding(true)}>
            <Plus size={18} />
            Add recipe
          </button>
        </div>
        {adding && (
          <dialog
            className="mea-add-layer"
            role="presentation"
            ref={layer}
            onCancel={(event) => event.preventDefault()}
          >
            <AddRecipeModal
              onClose={() => {
                layer.current?.close?.()
                setAdding(false)
                addButton.current?.focus()
              }}
            />
          </dialog>
        )}
        {/* Bookmarklet setup */}
        <div id="bookmarklet" className="queue-bookmarklet">
          <h2 className="font-display text-xl text-cream font-light mb-1">Browser bookmarklet</h2>
          <p className="text-faint text-xs font-body mb-4">
            The bookmarklet works on a computer only. Open a recipe in your browser and save it here for review.
          </p>
          <div className="bg-card rounded-xl p-4 mb-4">
            <p className="text-cream text-sm font-body font-medium mb-2">Setup instructions:</p>
            <ol className="space-y-1.5 text-faint text-xs font-body">
              <li>1. Show your browser bookmarks bar (⌘+Shift+B on Mac)</li>
              <li>2. Right-click the bookmarks bar → &quot;Add page&quot; or &quot;Add bookmark&quot;</li>
              <li>3. Set the name to &quot;Save to MEA&quot;</li>
              <li>4. Paste the code below as the URL/address</li>
              <li>5. Click it on a recipe page, then check the import status here.</li>
            </ol>
          </div>
          <BookmarkletCopy />
        </div>
      </div>
    </div>
  )
}
