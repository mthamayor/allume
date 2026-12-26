import { useEffect, useRef } from 'react'
import { renderPage } from './draw'
import { SIZES, type QuotePage, type SizeId } from './quote'

/** A live picture of a page. `width` is its sharpness in pixels; the layout decides how big it looks. */
export function PageCanvas({
  page,
  size,
  width,
  className,
  label,
  onFits,
}: {
  page: QuotePage
  size: SizeId
  width: number
  className?: string
  /** Describes the picture; leave out when it's only decoration. */
  label?: string
  onFits?: (fits: boolean) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const report = useRef(onFits)
  useEffect(() => {
    report.current = onFits
  })
  useEffect(() => {
    let stale = false
    renderPage(page, size, { width, placeholder: true, canvas: ref.current!, stale: () => stale }).then(
      (r) => r && report.current?.(r.fits),
      (e: unknown) => console.error('Couldn’t draw the page', e),
    )
    return () => {
      stale = true
    }
  }, [page, size, width])
  const { w, h } = SIZES[size]
  return (
    <canvas
      ref={ref}
      className={className}
      style={{ aspectRatio: `${w} / ${h}` }}
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
    />
  )
}
