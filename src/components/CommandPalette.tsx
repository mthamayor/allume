import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Command } from 'cmdk'
import { useNavigate } from 'react-router'
import { getCategory, isReady, searchTools } from '../tools/registry'
import { categoryIcons, SearchIcon, StarIcon } from './icons'
import { useFavourites } from '../lib/favourites'

interface PaletteApi {
  open: (initialQuery?: string) => void
}

const PaletteContext = createContext<PaletteApi>({ open: () => {} })

export const useCommandPalette = () => useContext(PaletteContext)

const isApple = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)

/** The keyboard hint for opening search, e.g. "⌘ K" on a Mac. Hidden on phones, which have no shortcut. */
export function ShortcutHint({ className = '' }: { className?: string }) {
  return (
    <kbd
      className={`hidden rounded-md border border-edge-strong px-1.5 py-0.5 text-xs font-semibold sm:inline ${className}`}
    >
      {isApple ? '⌘ K' : 'Ctrl K'}
    </kbd>
  )
}

/** Provides the ⌘K / Ctrl+K tool search everywhere in the app. */
export function CommandPaletteProvider({ children }: { children: ReactNode }) {
  const [isOpen, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const navigate = useNavigate()

  const open = useCallback((initialQuery = '') => {
    setQuery(initialQuery)
    setOpen(true)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)) {
        e.preventDefault()
        setOpen((o) => !o)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const favourites = useFavourites()
  // With nothing typed, pinned tools come first.
  const results = useMemo(() => {
    const found = searchTools(query)
    if (query.trim()) return found
    const rank = (id: string) => (favourites.includes(id) ? favourites.indexOf(id) : favourites.length)
    return [...found].sort((a, b) => rank(a.id) - rank(b.id))
  }, [query, favourites])
  const api = useMemo(() => ({ open }), [open])

  return (
    <PaletteContext.Provider value={api}>
      {children}
      <Command.Dialog
        open={isOpen}
        onOpenChange={setOpen}
        label="Search tools"
        shouldFilter={false}
        overlayClassName="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
        contentClassName="fixed left-1/2 top-[12vh] z-50 w-[min(640px,calc(100vw-32px))] -translate-x-1/2 overflow-hidden rounded-[28px] border border-edge bg-ink shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line px-6">
          <SearchIcon className="text-muted" />
          <Command.Input
            value={query}
            onValueChange={setQuery}
            placeholder="What do you need to do?"
            className="h-16 flex-1 bg-transparent text-lg font-medium outline-none placeholder:text-muted"
          />
          <kbd className="rounded-md border border-edge-strong px-2 py-1 text-xs font-semibold text-muted">
            esc
          </kbd>
        </div>
        <Command.List className="max-h-[60vh] overflow-y-auto p-3">
          <Command.Empty className="px-4 py-10 text-center text-muted">No tool for that yet.</Command.Empty>
          {results.map((tool) => {
            const cat = getCategory(tool.category)
            const Icon = categoryIcons[cat.id]
            const ready = isReady(tool)
            return (
              <Command.Item
                key={tool.id}
                value={tool.id}
                disabled={!ready}
                onSelect={() => {
                  setOpen(false)
                  navigate(`/tools/${tool.id}`)
                }}
                className="flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl px-3 py-2 data-[disabled=true]:cursor-default data-[disabled=true]:opacity-55 data-[selected=true]:bg-surface"
              >
                <span
                  className="grid size-10 shrink-0 place-items-center rounded-xl"
                  style={{
                    background: `var(--color-${cat.color})`,
                    color: cat.darkText ? '#0A0A0B' : '#fff',
                  }}
                >
                  <Icon size={20} />
                </span>
                <span className="flex-1">
                  <span className="block font-semibold">{tool.name}</span>
                  <span className="block text-sm text-muted">{tool.description}</span>
                </span>
                {favourites.includes(tool.id) && (
                  <StarIcon
                    size={16}
                    filled
                    className="text-image"
                    aria-label="Pinned"
                    role="img"
                    aria-hidden={undefined}
                  />
                )}
                {!ready && (
                  <span className="rounded-full border border-edge-strong px-2.5 py-1 text-xs font-semibold text-muted">
                    Soon
                  </span>
                )}
              </Command.Item>
            )
          })}
        </Command.List>
      </Command.Dialog>
    </PaletteContext.Provider>
  )
}
