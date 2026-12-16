import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { LogoMark } from '../components/Logo'
import { ShortcutHint, useCommandPalette } from '../components/CommandPalette'
import { categoryIcons, StarIcon } from '../components/icons'
import { toggleFavourite, useFavourites } from '../lib/favourites'
import { categories, getCategory, getTool, isReady, toolsIn } from '../tools/registry'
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
    <div className="flex min-h-screen flex-col md:flex-row">
      <nav
        aria-label="Tool categories"
        className="flex shrink-0 items-center gap-2.5 overflow-x-auto border-line px-4 py-3 max-md:border-b md:w-[76px] md:flex-col md:border-r md:px-0 md:py-5"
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
        <header className="flex flex-wrap items-center gap-4 border-b border-line px-6 py-4 md:px-8">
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
