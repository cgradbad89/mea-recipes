import { displayRecipeTitle } from '@/lib/utils'
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { Recipe } from '@/types/recipe'
import { type indexRecipes, searchRecipes } from '@/lib/recipeSearch'
import { resolveRecipeRole } from '@/lib/userdata'

type Props = {
  label: string
  index: ReturnType<typeof indexRecipes>
  selected?: Recipe
  exclude: string
  sidesFirst: boolean
  open: boolean
  onOpen: () => void
  onSelect: (id: string, fromPointer?: boolean) => void
}

export default function DishPicker({ label, index, selected, exclude, sidesFirst, open, onOpen, onSelect }: Props) {
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(-1)
  const { sides, others, options } = useMemo(() => {
    const sides: Recipe[] = [], others: Recipe[] = []
    if (open) {
      for (const recipe of searchRecipes(index, query, true)) {
        if (recipe.id === exclude) continue
        if (sidesFirst && resolveRecipeRole(recipe) === 'side') sides.push(recipe)
        else others.push(recipe)
      }
    }
    return { sides, others, options: [...sides, ...others] }
  }, [open, index, query, exclude, sidesFirst])
  const activeId = options[active] ? id + '-' + active : undefined

  useLayoutEffect(() => {
    if (!open) {
      if (input.current === document.activeElement) input.current?.select()
      return
    }
    function reveal() {
      list.current?.parentElement?.scrollIntoView?.({ block: 'nearest' })
    }
    reveal()
    window.visualViewport?.addEventListener('resize', reveal)
    return () => window.visualViewport?.removeEventListener('resize', reveal)
  }, [open])

  useLayoutEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' })
    else if (list.current) list.current.scrollTop = 0
  }, [activeId, query])

  function search(value: string) {
    setQuery(value)
    setActive(-1)
    onOpen()
  }

  function group(rows: Recipe[], offset: number, heading?: string) {
    if (!rows.length) return null
    return <div role={heading ? 'group' : 'presentation'} aria-label={heading}>
      {heading && <h3>{heading}</h3>}
      {rows.map((recipe, i) => <div key={recipe.id} id={id + '-' + (offset + i)}
        role="option" aria-selected={recipe.id === selected?.id} data-active={active === offset + i}
        onMouseDown={e => e.preventDefault()} onClick={() => onSelect(recipe.id, true)}>
        {displayRecipeTitle(recipe.title)}
      </div>)}
    </div>
  }

  return <div className="dish-picker">
    <label htmlFor={id}>{label}</label>
    <div className="dish-input">
      <input ref={input} id={id} role="combobox" aria-autocomplete="list" autoComplete="off"
        aria-expanded={open} aria-controls={id + '-list'} aria-activedescendant={activeId}
        placeholder="Choose a recipe" value={open ? query : displayRecipeTitle(selected?.title ?? '')}
        onFocus={e => e.currentTarget.select()}
        onClick={() => { if (!open) search('') }}
        onChange={e => search(e.target.value)}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            if (!open) search('')
            const count = open ? options.length : index.filter(row => row.recipe.id !== exclude).length
            if (!count) return
            const current = open ? active : -1
            if (e.key === 'ArrowDown') setActive((current + 1) % count)
            else setActive(current <= 0 ? count - 1 : current - 1)
          } else if (e.key === 'Enter' && open) {
            e.preventDefault()
            const choice = options[active < 0 ? 0 : active]
            if (choice) onSelect(choice.id)
          }
        }} />
      {selected && <button type="button" aria-label={'Clear ' + label.toLowerCase()}
        onClick={() => { onSelect(''); search(''); input.current?.focus() }}>Clear</button>}
    </div>
    <div ref={list} role="listbox" tabIndex={-1} id={id + '-list'} aria-label={label + ' recipes'} hidden={!open}>
      {group(sides, 0, 'Sides')}
      {group(others, sides.length, sidesFirst ? 'Other recipes' : undefined)}
    </div>
    {open && !options.length && <p role="status">No matching recipes</p>}
  </div>
}
