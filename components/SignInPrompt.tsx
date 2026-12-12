import type { Ref } from 'react'
import SignInOptions from './SignInOptions'

export default function SignInPrompt({ title, message, messageRef }: {
  title: string
  message: string
  messageRef?: Ref<HTMLParagraphElement>
}) {
  return (
    <section className="warm-page mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="font-display text-3xl text-cream">{title}</h1>
      <p ref={messageRef} tabIndex={-1} className="text-muted text-sm">{message}</p>
      <SignInOptions />
    </section>
  )
}
