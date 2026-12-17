import type { SVGProps } from 'react'
import type { CategoryId } from '../tools/registry'

type IconProps = SVGProps<SVGSVGElement> & { size?: number }

function Base({ size = 22, children, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      {children}
    </svg>
  )
}

export const SearchIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </Base>
)
export const VideoIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="5" width="14" height="14" rx="3" />
    <path d="m17 10 4-2v8l-4-2" />
  </Base>
)
export const MapIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z" />
    <path d="M9 3v15M15 6v15" />
  </Base>
)
export const ImageIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="3" width="18" height="18" rx="3" />
    <circle cx="9" cy="9" r="2" />
    <path d="m21 15-5-5L5 21" />
  </Base>
)
export const DocIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
    <path d="M14 3v6h6" />
  </Base>
)
export const CodeIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="m8 7-5 5 5 5M16 7l5 5-5 5" />
  </Base>
)
export const CalcIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="4" y="3" width="16" height="18" rx="3" />
    <path d="M8 7h8M8 12h2M14 12h2M8 16h2M14 16h2" />
  </Base>
)
export const PlayIcon = (p: IconProps) => (
  <Base {...p} fill="currentColor" stroke="none">
    <path d="M7 4v16l13-8z" />
  </Base>
)
export const PauseIcon = (p: IconProps) => (
  <Base {...p} fill="currentColor" stroke="none">
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </Base>
)
export const AreaIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 6l12-2 3 9-6 7-9-2z" />
  </Base>
)
export const RulerIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="5" cy="19" r="2" />
    <circle cx="19" cy="5" r="2" />
    <path d="M7 17 17 7" />
  </Base>
)
export const UndoIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 14 4 9l5-5" />
    <path d="M4 9h10a6 6 0 0 1 0 12h-3" />
  </Base>
)
export const TrashIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
  </Base>
)
export const UploadIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 16V4M6 10l6-6 6 6" />
    <path d="M4 20h16" />
  </Base>
)
export const DownloadIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 4v12M6 10l6 6 6-6" />
    <path d="M4 20h16" />
  </Base>
)
export const CrosshairIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 3v6M12 15v6M3 12h6M15 12h6" />
    <circle cx="12" cy="12" r="1" />
  </Base>
)
export const LocateIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Base>
)

export const StarIcon = ({ filled, ...p }: IconProps & { filled?: boolean }) => (
  <Base {...p} fill={filled ? 'currentColor' : 'none'}>
    <path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z" />
  </Base>
)
export const ChevronUpIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 15l6-6 6 6" />
  </Base>
)
export const ChevronDownIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 9l6 6 6-6" />
  </Base>
)
export const FileIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
    <path d="M14 3v6h6M12 18v-6M9 15l3 3 3-3" />
  </Base>
)
export const MoreIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="5" cy="12" r="1.2" />
    <circle cx="12" cy="12" r="1.2" />
    <circle cx="19" cy="12" r="1.2" />
  </Base>
)
export const CloseIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Base>
)

/** iOS-style Share icon (box with an arrow pointing up), as people see it in Safari. */
export const ShareIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 3v12M8 7l4-4 4 4" />
    <path d="M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2" />
  </Base>
)

export const WalkIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="13" cy="4" r="2" />
    <path d="M9 21l2-6 3 3v3M7 12l3-4 4 1 2 4 3 1M11 15l1-6" />
  </Base>
)

export const categoryIcons: Record<CategoryId, (p: IconProps) => React.JSX.Element> = {
  video: VideoIcon,
  maps: MapIcon,
  image: ImageIcon,
  pdf: DocIcon,
  text: CodeIcon,
  units: CalcIcon,
}
