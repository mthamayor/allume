import { Link } from 'react-router'
import { Logo } from '../components/Logo'
import { ShortcutHint, useCommandPalette } from '../components/CommandPalette'
import { categoryIcons, CloseIcon, SearchIcon, ShareIcon, StarIcon } from '../components/icons'
import { FileDrop } from '../components/FileDrop'
import { RecentWork } from '../components/RecentWork'
import { useFavourites } from '../lib/favourites'
import { useInstallPrompt, useIosInstallHint } from '../lib/pwa'
import { categories, getCategory, getTool, isReady, tools, toolsIn, type Category } from '../tools/registry'

const readyCount = tools.filter(isReady).length

const principles = [
  { title: 'Local‑first', body: 'Files are processed on your own device. Nothing gets uploaded.' },
  { title: 'Free', body: 'No server bills to pass on, so the tools stay free.' },
  { title: 'No sign‑up', body: 'Open a tool and use it. No account, no email, no waiting.' },
  { title: 'Fast', body: 'WebAssembly runs on your hardware, so there are no queues.' },
]

export function Home() {
  const palette = useCommandPalette()
  const install = useInstallPrompt()

  return (
    <div className="min-h-screen">
      <header className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-7 px-6 py-5 sm:px-10">
        <Logo />
        <nav aria-label="Main" className="flex flex-wrap gap-6 text-[15px] font-medium text-soft">
          <a href="#tools" className="hover:text-paper">
            Tools
          </a>
          <a href="#why" className="hover:text-paper">
            Why Allume
          </a>
        </nav>
        <div className="flex-1" />
        {install && (
          <button
            type="button"
            onClick={install}
            className="min-h-11 rounded-full bg-paper px-5 text-[15px] font-semibold text-ink"
          >
            Install app
          </button>
        )}
      </header>

      <IosInstallHint />

      <main>
        <section className="mx-auto max-w-[1360px] px-6 pt-16 pb-14 sm:px-10 sm:pt-20">
          <p className="mb-5 text-[15px] font-semibold tracking-[0.02em] text-image">
            {readyCount} tools live · {tools.length - readyCount} on the way · 0 uploads
          </p>
          <h1 className="display text-[clamp(64px,10vw,148px)] leading-[0.88] tracking-[-0.055em]">
            Every tool.
            <br />
            One tab.
          </h1>
          <div className="mt-10 flex flex-wrap items-end gap-10">
            <p className="max-w-[480px] text-xl leading-[1.45] text-[#B4B4BA]">
              Convert, trim, measure, merge and resize without hunting for another sketchy website. Everything
              runs in your browser, so your files stay yours.
            </p>
            <button
              type="button"
              onClick={() => palette.open()}
              className="flex min-h-16 flex-[1_1_420px] items-center gap-3.5 rounded-full border border-edge bg-surface py-2 pr-2 pl-6 text-left text-lg font-medium text-muted transition-colors hover:border-edge-strong"
            >
              <SearchIcon />
              <span className="flex-1">What do you need to do? e.g. “mp4 to gif”</span>
              <ShortcutHint className="rounded-lg px-2.5 py-1.5 text-[13px]" />
            </button>
          </div>
          <div className="mt-4 flex justify-end">
            <FileDrop />
          </div>
          <PinnedTools />
        </section>

        <section id="tools" aria-label="Tools" className="mx-auto max-w-[1360px] px-6 pb-24 sm:px-10">
          <div className="grid auto-rows-[260px] grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            {categories.map((cat, i) => (
              <CategoryTile key={cat.id} category={cat} index={i} big={i < 2} />
            ))}
          </div>
        </section>

        <RecentWork />

        <section id="why" className="border-t border-line">
          <div className="mx-auto max-w-[1360px] px-6 py-20 sm:px-10">
            <h2 className="display mb-12 text-[clamp(44px,6vw,72px)] leading-[0.95]">
              The no‑install standard
            </h2>
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-8">
              {principles.map((p, i) => (
                <div key={p.title}>
                  <p className="mb-3 text-sm font-semibold text-image">
                    {i + 1}/{principles.length}
                  </p>
                  <h3 className="mb-2 text-[22px] font-semibold">{p.title}</h3>
                  <p className="leading-normal text-muted">{p.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-[1360px] flex-wrap items-center gap-6 px-6 pt-6 pb-14 text-sm text-muted sm:px-10">
        <span className="display text-xl tracking-[-0.04em] text-paper">allume</span>
        <span>Stop downloading apps for one job.</span>
      </footer>
    </div>
  )
}

/** iPhone/iPad only: iOS has no install button for websites, so explain Share → Add to Home Screen. */
function IosInstallHint() {
  const { show, dismiss } = useIosInstallHint()
  if (!show) return null
  return (
    <aside
      aria-label="Install Allume"
      className="mx-auto mt-2 flex max-w-[1360px] items-start gap-3 px-6 sm:px-10"
    >
      <div className="flex flex-1 items-start gap-3 rounded-2xl border border-edge bg-surface py-3 pr-2 pl-4">
        <ShareIcon size={20} className="mt-0.5 shrink-0 text-image" />
        <p className="flex-1 text-[15px] leading-snug text-soft">
          <span className="font-semibold text-paper">Install Allume:</span> tap{' '}
          <span className="font-semibold text-paper">Share</span>, then{' '}
          <span className="font-semibold text-paper">Add to Home Screen</span>. It opens like an app and works
          offline.
        </p>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss"
          className="grid size-11 shrink-0 place-items-center rounded-full text-muted hover:text-paper"
        >
          <CloseIcon size={18} />
        </button>
      </div>
    </aside>
  )
}

/** "Your tools": tools pinned with the star in a tool's header. */
function PinnedTools() {
  const favourites = useFavourites()
  const pinned = favourites.map(getTool).filter((t) => t !== undefined && isReady(t))
  if (!pinned.length) return null
  return (
    <nav aria-label="Your tools" className="mt-10 flex flex-wrap items-center gap-3">
      <span className="mr-1 flex items-center gap-2 text-sm font-semibold text-muted">
        <StarIcon size={16} filled className="text-image" /> Your tools
      </span>
      {pinned.map((tool) => {
        const cat = getCategory(tool!.category)
        const Icon = categoryIcons[cat.id]
        return (
          <Link
            key={tool!.id}
            to={`/tools/${tool!.id}`}
            className="flex min-h-11 items-center gap-2.5 rounded-full py-1.5 pr-4 pl-1.5 font-semibold"
            style={{ background: `var(--color-${cat.color})`, color: cat.darkText ? '#0A0A0B' : '#fff' }}
          >
            <span className="grid size-8 place-items-center rounded-full bg-black/15">
              <Icon size={16} />
            </span>
            {tool!.name}
          </Link>
        )
      })}
    </nav>
  )
}

function CategoryTile({ category, index, big }: { category: Category; index: number; big: boolean }) {
  const catTools = toolsIn(category.id)
  const first = catTools.find(isReady)
  const textColor = category.darkText ? 'text-ink' : 'text-white'
  const chipBg = category.darkText ? 'bg-ink/12' : 'bg-white/18'
  const number = String(index + 1).padStart(2, '0')

  return (
    <div
      className={`relative flex flex-col overflow-hidden rounded-[28px] transition-transform hover:-translate-y-1 ${textColor} ${
        big ? 'p-8 sm:p-9 md:col-span-2 md:row-span-2' : 'p-7'
      }`}
      style={{ background: `var(--color-${category.color})` }}
    >
      <span className="text-sm font-semibold">
        {number} / {category.name}
      </span>
      {first ? (
        <Link
          to={`/tools/${first.id}`}
          className={`display mt-3 leading-[0.95] after:absolute after:inset-0 after:content-[''] ${
            big ? 'text-[clamp(48px,6vw,72px)]' : 'mt-auto text-[40px] leading-none tracking-[-0.04em]'
          }`}
        >
          {category.tagline}
        </Link>
      ) : (
        <span
          className={`display leading-none tracking-[-0.04em] ${big ? 'mt-3 text-[72px]' : 'mt-auto text-[40px]'}`}
        >
          {category.tagline}
        </span>
      )}
      <span className={`flex flex-wrap gap-2 ${big ? 'mt-6' : 'mt-3'}`}>
        {catTools.map((tool) =>
          isReady(tool) ? (
            <Link
              key={tool.id}
              to={`/tools/${tool.id}`}
              className={`relative z-10 rounded-full px-3.5 py-2 text-sm font-semibold ${chipBg} hover:underline`}
            >
              {tool.name}
            </Link>
          ) : big ? (
            <span
              key={tool.id}
              className={`rounded-full px-3.5 py-2 text-sm font-semibold opacity-75 ${chipBg}`}
            >
              {tool.name} · soon
            </span>
          ) : null,
        )}
        {!first && (
          <span className="text-[15px]">{catTools.map((t) => t.name).join(' · ')} · coming soon</span>
        )}
        {first && !big && catTools.some((t) => !isReady(t)) && (
          <span className="self-center text-[13px] font-medium opacity-75">
            {catTools
              .filter((t) => !isReady(t))
              .map((t) => t.name)
              .join(' · ')}{' '}
            soon
          </span>
        )}
      </span>
      {big && <TileArt category={category.id} />}
    </div>
  )
}

function TileArt({ category }: { category: Category['id'] }) {
  if (category === 'video') {
    return (
      <svg
        viewBox="0 0 400 220"
        className="pointer-events-none absolute -right-7 -bottom-5 w-[62%]"
        aria-hidden="true"
      >
        <rect
          x="20"
          y="40"
          width="120"
          height="150"
          rx="14"
          fill="var(--color-image)"
          transform="rotate(-8 80 115)"
        />
        <rect
          x="130"
          y="30"
          width="120"
          height="150"
          rx="14"
          fill="var(--color-text)"
          transform="rotate(4 190 105)"
        />
        <rect
          x="240"
          y="44"
          width="120"
          height="150"
          rx="14"
          fill="var(--color-maps)"
          transform="rotate(12 300 120)"
        />
        <circle cx="190" cy="105" r="28" fill="var(--color-ink)" />
        <path d="M182 92v26l22-13z" fill="var(--color-text)" />
      </svg>
    )
  }
  return (
    <svg
      viewBox="0 0 400 220"
      className="pointer-events-none absolute -right-2.5 -bottom-2.5 w-[60%]"
      aria-hidden="true"
    >
      <polygon
        points="90,60 250,30 330,140 200,200 70,160"
        fill="var(--color-image)"
        fillOpacity=".85"
        stroke="var(--color-ink)"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      {[
        [90, 60],
        [250, 30],
        [330, 140],
        [200, 200],
        [70, 160],
      ].map(([x, y]) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r="10"
          fill="#fff"
          stroke="var(--color-ink)"
          strokeWidth="4"
        />
      ))}
    </svg>
  )
}
