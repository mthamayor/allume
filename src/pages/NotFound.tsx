import { Link } from 'react-router'
import { Logo } from '../components/Logo'

export function NotFound() {
  return (
    <main className="mx-auto flex min-h-screen max-w-[1360px] flex-col gap-10 px-6 py-6 sm:px-10">
      <Logo />
      <div className="my-auto">
        <h1 className="display text-[clamp(56px,10vw,128px)] leading-[0.9]">Nothing here.</h1>
        <p className="mt-6 max-w-md text-lg text-muted">
          That page doesn't exist, or the tool isn't built yet.
        </p>
        <Link to="/" className="mt-8 inline-block rounded-full bg-paper px-6 py-3.5 font-semibold text-ink">
          Back to all tools
        </Link>
      </div>
    </main>
  )
}
