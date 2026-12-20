'use client'

import Link from 'next/link'
import { useRef, useState } from 'react'
import { Search, X, SlidersHorizontal, Heart, Bookmark, Sparkles, ChevronDown } from 'lucide-react'
import { RECIPE_CATEGORIES } from '@/lib/recipeCategories'
import type { SourceFilter } from './RecipeFilters'
import { ActiveCookingMethods, CookingMethodFilter, type CookingMethodFilterProps } from './CookingMethodPicker'

const CUISINES = ['mexican', 'asian', 'american', 'mediterranean', 'italian', 'indian', 'middle eastern', 'greek', 'bbq', 'ethiopian', 'filipino', 'vietnamese', 'moroccan', 'french', 'japanese', 'korean', 'thai', 'spanish', 'turkish', 'lebanese', 'brazilian', 'taiwanese', 'west african']
const SORTED_CUISINES = [...CUISINES].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
type Sort = 'default' | 'rating' | 'mine' | 'az' | 'recent' | 'fastest'
type Time = 0 | 30 | 45 | 60
type Scope = 'none' | 'favorites' | 'wantToTry'
type History = 'none' | 'cookedRecently'
interface Props {
  search: string; setSearch: (value: string) => void
  cuisine: string[]; setCuisine: (value: string[]) => void
  category: string; setCategory: (value: string) => void
  minRating: number; setMinRating: (value: number) => void
  source: SourceFilter; setSource: (value: SourceFilter) => void
  sort: Sort; setSort: (value: Sort) => void
  timeFilter: Time; setTimeFilter: (value: Time) => void
  filter: Scope; setFilter: (value: Scope) => void
  history: History; setHistory: (value: History) => void
  signedIn: boolean; count: number; total: number; loading: boolean
  cookingMethodFilter: CookingMethodFilterProps
}

export default function RecipeListingControls(p: Props) {
  const [open, setOpen] = useState(false)
  const search = useRef<HTMLInputElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const original = useRef<Props | null>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  // The listing persists changes immediately. Close and Escape restore the
  // opening selection through those same setters, including stored preferences.
  function finish(apply: boolean) {
    const saved = original.current
    if (!apply && saved) {
      p.setCuisine(saved.cuisine); p.setCategory(saved.category); p.setTimeFilter(saved.timeFilter)
      if (p.signedIn) { p.setMinRating(saved.minRating); p.setSource(saved.source); p.setHistory(saved.history) }
      p.cookingMethodFilter.onChange([...saved.cookingMethodFilter.value])
    }
    original.current = null
    dialog.current?.close?.()
    setOpen(false)
    trigger.current?.focus()
  }
  const searching = Boolean(p.search.trim())
  const available = !p.loading && p.count >= 0
  const activeCount = Number(p.cuisine.length > 0) + Number(p.category !== 'All') + Number(p.minRating > 0) + Number(p.source !== 'all') + Number(p.timeFilter > 0) + Number(p.history === 'cookedRecently') + Number(p.cookingMethodFilter.value.length > 0)
  const reset = () => {
    p.setCuisine([]); p.setCategory('All'); p.setTimeFilter(0)
    if (p.signedIn) { p.setMinRating(0); p.setSource('all'); p.setHistory('none') }
    p.cookingMethodFilter.onChange([])
  }
  return <div className="listing-controls">
    <div className="listing-search">
      <div>
        <Search size={23} aria-hidden="true" />
        <input ref={search} aria-label="Search recipes and ingredients" placeholder="Search recipes or ingredients" value={p.search} onChange={e => p.setSearch(e.target.value)} />
        {p.search && <button type="button" aria-label="Clear search" onClick={() => {
          search.current?.focus()
          p.setSearch('')
        }}><X size={18} /></button>}
      </div>
      <button type="button" ref={trigger} className="listing-filter-toggle" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => { original.current = p; setOpen(true) }}>
        <SlidersHorizontal size={21} /> Filters{activeCount > 0 ? ` (${activeCount})` : ''}
      </button>
      <Link href="/discover" className="listing-filter-toggle"><Sparkles size={21} />Discover</Link>
    </div>
    <div className="listing-collections" role="group" aria-label="Recipe collections">
      {(['none', 'favorites', 'wantToTry'] as const).map(scope => {
        const label = scope === 'none' ? 'All' : scope === 'favorites' ? 'Favorites' : 'Want to Try'
        return <button key={scope} type="button" aria-label={label} aria-pressed={p.filter === scope} onClick={() => p.setFilter(scope)}>
          {scope === 'favorites' && <Heart size={19} />}{scope === 'wantToTry' && <Bookmark size={19} />}
          {scope === 'none' ? 'All recipes' : label}
          {p.filter === scope && available && <span>{p.count}</span>}
        </button>
      })}
      <span className="sr-only" aria-live="polite">{p.loading ? 'Loading recipes…' : !available ? 'Results unavailable' : p.count === p.total ? `${p.total} recipes` : `${p.count} of ${p.total} recipes`}</span>
    </div>
    <label className="listing-sort"><select aria-label="Sort recipes" value={p.sort} onChange={e => p.setSort(e.target.value as Sort)}>
      <option value="default" hidden={!searching && p.sort === 'az'}>{searching ? 'Best match' : 'Title A–Z'}</option>
      <option value="az" hidden={!searching && p.sort !== 'az'}>{searching ? 'A–Z' : 'Title A–Z'}</option>
      <option value="fastest">Fastest</option>
      <option value="rating">Top rated</option>
      <option value="mine">Mine first</option>
      <option value="recent">Recently added</option>
    </select><ChevronDown size={18} /></label>
    {open && <dialog className="mea-modal listing-filter-panel" aria-label="Filters" aria-modal="true"
      ref={el => {
        dialog.current = el
        if (!el || el.open) return
        if (el.showModal) el.showModal()
        else el.open = true
        el.querySelector('button')?.focus()
      }}
      onCancel={() => finish(false)}
      onKeyDown={e => {
        if (e.key === 'Escape') { e.preventDefault(); finish(false); return }
        if (e.key !== 'Tab') return
        const first = e.currentTarget.querySelector('button')!
        const last = e.currentTarget.querySelector<HTMLButtonElement>('[data-apply]')!
        if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus() }
        else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus() }
      }}>
      <div className="mea-modal-head"><h2>Filters</h2><button aria-label="Close" onClick={() => finish(false)}><X /></button></div>
      <div className="listing-facets">
        <fieldset><legend>Total time</legend><div className="listing-cuisines">
          {([0, 30, 45, 60] as const).map(t => <button key={t} aria-pressed={p.timeFilter === t} onClick={() => p.setTimeFilter(t)}>{t ? `Under ${t} min` : 'Any time'}</button>)}
        </div></fieldset>
        <fieldset><legend>Category</legend><div className="listing-cuisines">
          {['All', ...RECIPE_CATEGORIES].map(c => <button key={c} aria-pressed={p.category === c} onClick={() => p.setCategory(c)}>{c}</button>)}
        </div></fieldset>
        <fieldset><legend>Cuisine</legend><div className="listing-cuisines">
          <button type="button" aria-pressed={p.cuisine.length === 0} onClick={() => p.setCuisine([])}>All</button>
          {SORTED_CUISINES.map(c => <button key={c} type="button" aria-pressed={p.cuisine.includes(c)}
            onClick={() => p.setCuisine(p.cuisine.includes(c) ? p.cuisine.filter(x => x !== c) : [...p.cuisine, c])}>{c}</button>)}
        </div></fieldset>
      <div className="listing-filter-selects">
        <CookingMethodFilter {...p.cookingMethodFilter} />
        {p.signedIn && <><label>Source<select value={p.source} onChange={e => p.setSource(e.target.value as SourceFilter)}><option value="all">All recipes</option><option value="mine">Added by me</option><option value="others">Others</option></select></label>
        <label>Minimum rating<select value={p.minRating} onChange={e => p.setMinRating(Number(e.target.value))}><option value={0}>Any rating</option>{[1, 2, 3, 4, 5].map(n => <option value={n} key={n}>{n}+ stars</option>)}</select></label>
        <label>Cooking history<select value={p.history} onChange={e => p.setHistory(e.target.value as History)}><option value="none">Any time</option><option value="cookedRecently">Cooked recently</option></select></label></>}
      </div>
      </div>
      <div className="listing-filter-foot">
        <button onClick={reset} disabled={!activeCount}>Reset filters</button>
        <button data-apply className="listing-add" onClick={() => finish(true)}>{available ? `Show ${p.count} recipe${p.count === 1 ? '' : 's'}` : 'Apply filters'}</button>
      </div>
    </dialog>}
    {!open && activeCount > 0 && <div className="listing-active">
      <ActiveCookingMethods {...p.cookingMethodFilter} />
      {p.timeFilter > 0 && <button onClick={() => p.setTimeFilter(0)}><X size={16} />Under {p.timeFilter} min</button>}
      <button type="button" className="listing-reset" onClick={reset}>Reset filters</button>
    </div>}
  </div>
}
