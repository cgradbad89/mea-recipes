'use client'

import { useCallback, type KeyboardEvent, type SyntheticEvent } from 'react'

const controls = 'button:enabled, input:enabled:not([type="hidden"]), select:enabled, textarea:enabled, a[href], [tabindex="0"]'

/** Open on mount, even for a conditionally rendered sheet. Keep the ref stable
 * across edits so a new close handler never restarts the modal or moves focus. */
export function useDialogFocus(onClose: () => void) {
  const ref = useCallback((dialog: HTMLDialogElement | null) => {
    if (!dialog) return
    const previous = document.activeElement
    if (dialog.showModal) dialog.showModal()
    else dialog.open = true
    dialog.querySelector<HTMLElement>(controls)?.focus({ preventScroll: true })
    return () => {
      dialog.close?.()
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])

  function onCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault()
    onClose()
  }

  function onKeyDown(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key === 'Escape') return onCancel(event)
    if (event.key !== 'Tab') return
    const items = event.currentTarget.querySelectorAll<HTMLElement>(controls)
    const first = items[0], last = items[items.length - 1]
    if (!first) return
    if (document.activeElement === (event.shiftKey ? first : last)) {
      event.preventDefault()
      const next = event.shiftKey ? last : first
      next.focus()
    }
  }

  return { ref, onCancel, onKeyDown }
}
