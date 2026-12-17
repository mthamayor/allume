import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { LogoMark } from '../components/Logo'
import { ShortcutHint, useCommandPalette } from '../components/CommandPalette'
import { categoryIcons, MoreIcon, SearchIcon, StarIcon } from '../components/icons'
import { toggleFavourite, useFavourites } from '../lib/favourites'
import { categories, getCategory, getTool, isReady, toolsIn, type Tool } from '../tools/registry'
import { NotFound } from './NotFound'

/** Shared frame around every tool: category rail, header and ⌘K button. The tool itself renders in <Outlet />. */
export function ToolLayout() {
  const toolId = useLocation().pathname.split('/')[2]
  const tool = getTool(toolId)
  const palette = useCommandPalette()
  const favourites = useFavourites()

  useEffect(() => {
    if (tool) document.title = `${tool.name} · Allume`
    return () => {
      document.title = 'Allume: every tool, one tab'
    }
  }, [tool])

  if (!tool || !isReady(tool)) return <NotFound />
  const category = getCategory(tool.category)

  return (
    <div className="flex min-h-screen flex-col lg:flex-row">
      {/* Phones: one slim bar instead of the category rail and header, so the tool gets the screen. */}
      {!tool.ownCompactHeader && (
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3 lg:hidden">
          <Link to="/" aria-label="All tools" className="grid size-10 shrink-0 place-items-center">
            <LogoMark size={24} />
          </Link>
          <h1 className="min-w-0 flex-1 truncate font-display text-lg font-extrabold tracking-[-0.03em]">
            {tool.name}
          </h1>
          <ToolMenu tool={tool} />
        </header>
      )}
      <nav
        aria-label="Tool categories"
        className="flex shrink-0 max-lg:hidden items-center gap-2.5 overflow-x-auto border-line px-4 py-3 max-md:border-b md:w-[76px] md:flex-col md:border-r md:px-0 md:py-5"
      >
        <Link
          to="/"
          aria-label="All tools"
          className="mr-2 grid size-12 shrink-0 place-items-center md:mr-0 md:mb-3.5"
        >
          <LogoMark size={30} />
        </Link>
        {categories.map((cat) => {
          const Icon = categoryIcons[cat.id]
          const target = toolsIn(cat.id).find(isReady)
          const active = cat.id === tool.category
          const base = 'grid size-12 shrink-0 place-items-center rounded-[14px]'
          if (!target)
            return (
              <span
                key={cat.id}
                title={`${cat.name}: coming soon`}
                className={`${base} text-muted opacity-40`}
              >
                <Icon />
                <span className="sr-only">{cat.name} (coming soon)</span>
              </span>
            )
          return (
            <NavLink
              key={cat.id}
              to={`/tools/${target.id}`}
              aria-label={cat.name}
              aria-current={active ? 'page' : undefined}
              className={`${base} ${active ? '' : 'text-muted hover:bg-surface hover:text-paper'}`}
              style={
                active
                  ? { background: `var(--color-${cat.color})`, color: cat.darkText ? '#0A0A0B' : '#fff' }
                  : undefined
              }
            >
              <Icon />
            </NavLink>
          )
        })}
      </nav>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center gap-4 border-b border-line px-6 py-4 max-lg:hidden md:px-8">
          <span className="text-sm text-muted">{category.name} /</span>
          <h1 className="font-display text-[22px] font-extrabold tracking-[-0.03em]">{tool.name}</h1>
          <span className="rounded-full border border-maps px-2.5 py-1 text-xs font-semibold text-maps">
            On‑device
          </span>
          <button
            type="button"
            aria-pressed={favourites.includes(tool.id)}
            aria-label={
              favourites.includes(tool.id) ? `Unpin ${tool.name}` : `Pin ${tool.name} to your tools`
            }
            title={favourites.includes(tool.id) ? 'Pinned to your tools' : 'Pin to your tools'}
            onClick={() => toggleFavourite(tool.id)}
            className={`grid size-11 place-items-center rounded-full hover:bg-surface ${favourites.includes(tool.id) ? 'text-image' : 'text-muted'}`}
          >
            <StarIcon size={20} filled={favourites.includes(tool.id)} />
          </button>
          <div className="flex-1" />
          <button
            type="button"
            onClick={() => palette.open()}
            className="flex min-h-11 items-center gap-2.5 rounded-full border border-edge bg-surface px-4 text-sm text-muted hover:border-edge-strong"
          >
            Jump to a tool
            <ShortcutHint />
          </button>
        </header>
        <Outlet />
      </div>
    </div>
  )
}

/**
 * The ⋯ menu in a tool's compact (phone) header: what the full header shows on bigger screens: pinning,
 * jumping to another tool, and the on-device note.
 */
export function ToolMenu({ tool }: { tool: Tool }) {
  const [open, setOpen] = useState(false)
  const palette = useCommandPalette()
  const favourites = useFavourites()
  const pinned = favourites.includes(tool.id)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const item =
    'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-[15px] hover:bg-surface'
  return (
    <div ref={ref} className="relative shrink-0">
      <button
        type="button"
        aria-label="Tool menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="grid size-10 place-items-center rounded-full text-soft hover:bg-surface"
      >
        <MoreIcon size={20} />
      </button>
      {open && (
        <div className="absolute top-full right-0 z-50 mt-1 w-64 rounded-2xl border border-edge bg-ink p-1.5 shadow-2xl">
          <p className="px-3 pt-2 pb-1 text-xs text-muted">
            {getCategory(tool.category).name} / <span className="font-semibold text-soft">{tool.name}</span>
          </p>
          <p className="px-3 pb-2 text-xs text-maps">On‑device: your files never leave this phone.</p>
          <button
            type="button"
            className={item}
            onClick={() => {
              setOpen(false)
              palette.open()
            }}
          >
            <SearchIcon size={18} className="text-muted" /> Jump to a tool
          </button>
          <button
            type="button"
            aria-pressed={pinned}
            className={item}
            onClick={() => toggleFavourite(tool.id)}
          >
            <StarIcon size={18} filled={pinned} className={pinned ? 'text-image' : 'text-muted'} />
            {pinned ? 'Unpin from your tools' : 'Pin to your tools'}
          </button>
          <Link to="/" className={item} onClick={() => setOpen(false)}>
            <LogoMark size={18} /> All tools
          </Link>
        </div>
      )}
    </div>
  )
}
