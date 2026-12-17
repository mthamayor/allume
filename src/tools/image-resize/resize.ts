export type OutputFormat = 'image/jpeg' | 'image/png' | 'image/webp'

export const FORMATS: { id: OutputFormat; label: string; ext: string; lossy: boolean }[] = [
  { id: 'image/jpeg', label: 'JPG', ext: 'jpg', lossy: true },
  { id: 'image/png', label: 'PNG', ext: 'png', lossy: false },
  { id: 'image/webp', label: 'WebP', ext: 'webp', lossy: true },
]

/** Browsers cap canvas size; 16,384 px a side works everywhere (iOS Safari also limits total pixels). */
export const MAX_SIDE = 16_384
export const MAX_PIXELS = 16_777_216

/** New size when one side is set: with the aspect ratio locked, the other side follows. Always ≥ 1 px. */
export function fitSize(
  source: { width: number; height: number },
  target: { width?: number; height?: number },
  lockAspect: boolean,
): { width: number; height: number } {
  const ratio = source.width / source.height
  let w = target.width ?? (target.height !== undefined && lockAspect ? target.height * ratio : source.width)
  let h = target.height ?? (target.width !== undefined && lockAspect ? target.width / ratio : source.height)
  if (lockAspect && target.width !== undefined && target.height !== undefined) h = target.width / ratio
  w = Math.max(1, Math.round(w))
  h = Math.max(1, Math.round(h))
  // Stay inside what browsers can draw.
  const scale = Math.min(1, MAX_SIDE / w, MAX_SIDE / h, Math.sqrt(MAX_PIXELS / (w * h)))
  return { width: Math.max(1, Math.floor(w * scale)), height: Math.max(1, Math.floor(h * scale)) }
}

/**
 * Sizes to draw through when shrinking. Halving step by step until the last step is under 2× keeps
 * detail that a single big jump loses (the browser's smoothing only samples a few source pixels).
 */
export function downscaleSteps(
  from: { width: number; height: number },
  to: { width: number; height: number },
): { width: number; height: number }[] {
  const steps: { width: number; height: number }[] = []
  let { width, height } = from
  while (width / 2 >= to.width && height / 2 >= to.height) {
    width = Math.round(width / 2)
    height = Math.round(height / 2)
    if (width === to.width && height === to.height) break
    steps.push({ width, height })
  }
  steps.push(to)
  return steps
}

/** "holiday.heic" + JPG → "holiday-1200x800.jpg" */
export function outputName(name: string, size: { width: number; height: number }, ext: string) {
  const base = name.replace(/\.[^.]+$/, '') || 'image'
  return `${base}-${size.width}x${size.height}.${ext}`
}
