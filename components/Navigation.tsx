'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  Apple, BookOpen, CalendarDays, ChevronDown, ClipboardList, Compass, CookingPot,
  FileText, History, MoreHorizontal, ShoppingCart, Sparkles, Star, X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import AddRecipeModal from './AddRecipeModal'
import AuthButton from './AuthButton'

const primary = [
  { href: '/recipes', label: 'Recipes', icon: BookOpen },
  { href: '/plan', label: 'Plan', icon: CalendarDays },
  { href: '/grocery', label: 'Grocery', icon: ShoppingCart },
  { href: '/nutrition', label: 'Nutrition', icon: Apple },
]
const more = [
  { href: '/discover', label: 'Discover', icon: Compass },
  { href: '/discover#choose', label: 'Help me choose', icon: Sparkles },
  { href: '/queue', label: 'Review queue', icon: ClipboardList },
  { href: '/insights', label: 'Insights', icon: Star },
  { href: '/history', label: 'Cooking history', icon: History },
]

export default function Navigation() {
  const pathname = usePathname()
  const [panel, setPanel] = useState<'more' | 'add' | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const active = (href: string) => pathname === href || pathname.startsWith(href + '/')
  function close() {
    dialog.current?.close?.()
    setPanel(null)
    trigger.current?.focus()
  }

  useEffect(() => {
    if (panel !== 'more') return
    const el = dialog.current!
    if (el.showModal) el.showModal()
    else el.open = true
    el.querySelector('button')?.focus()
    function keyboard(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); close(); return }
      if (event.key !== 'Tab') return
      const controls = el.querySelectorAll<HTMLElement>('button,a[href]')
      const first = controls[0], last = controls[controls.length - 1]
      if (document.activeElement === (event.shiftKey ? first : last)) {
        event.preventDefault()
        ;(event.shiftKey ? last : first).focus()
      }
    }
    document.addEventListener('keydown', keyboard)
    return () => document.removeEventListener('keydown', keyboard)
  }, [panel])

  return <>
    {/* Keyboard and screen-reader users reach the page content without tabbing through the five destinations and Account. */}
    <a className="mea-skip" href="#mea-main" onClick={event => {
      // Never change the URL hash: Discover and other routes use it for their own state.
      event.preventDefault()
      const main = document.querySelector<HTMLElement>('main')
      if (!main) return
      if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1')
      main.focus()
      main.scrollIntoView?.({ block: 'start' })
    }}>Skip to main content</a>
    <header className="mea-header">
      <div className="mea-bar">
        <Link className="mea-brand" href="/recipes"><CookingPot /> MEA Recipes</Link>
        <nav aria-label="Main navigation">
          {primary.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}>
              <Icon size={21} />{label}
            </Link>
          ))}
          <button ref={trigger} aria-current={more.some(item => active(item.href)) ? 'page' : undefined}
            aria-haspopup="dialog" aria-expanded={panel === 'more'} onClick={() => setPanel('more')}>
            <MoreHorizontal size={21} />More<ChevronDown size={17} />
          </button>
        </nav>
        <AuthButton />
      </div>
    </header>
    {panel === 'more' && (
      <dialog ref={dialog} className="mea-modal" aria-label="More navigation" aria-modal="true"
        onCancel={close} onClick={e => { if (e.target === e.currentTarget) close() }}>
        <div className="mea-modal-head"><h2>More</h2><button aria-label="Close" onClick={close}><X /></button></div>
        <div className="mea-more">
          {more.map(({ href, label, icon: Icon }) => (
            <Link key={href} href={href} aria-current={active(href) ? 'page' : undefined}
              onClick={event => {
                close()
                // Next's same-route hash updates do not emit a native hashchange.
                if (pathname !== '/discover' || !href.startsWith('/discover') ||
                    event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
                event.preventDefault()
                window.location.hash = href === '/discover' ? 'for-you' : 'choose'
              }}>
              <Icon size={21} />{label}
            </Link>
          ))}
          <button onClick={() => { close(); setPanel('add') }}><FileText size={21} />Add recipe</button>
        </div>
      </dialog>
    )}
    {panel === 'add' && <dialog className="mea-add-layer" role="presentation"
      ref={el => { dialog.current = el; if (el && !el.open) el.showModal?.() }} onCancel={e => e.preventDefault()}>
      <AddRecipeModal onClose={close} />
    </dialog>}
  </>
}
