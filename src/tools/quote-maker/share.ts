/** Whether this browser can pass files to other apps (phones mostly; also some computers). */
export const canShareFiles =
  typeof navigator.share === 'function' &&
  Boolean(navigator.canShare?.({ files: [new File(['x'], 'x.png', { type: 'image/png' })] }))

/** Opens the share menu. "tap-again": browsers only allow it soon after a tap, and making the files took longer. */
export async function shareFiles(files: File[]): Promise<'done' | 'tap-again' | 'failed'> {
  try {
    await navigator.share({ files })
    return 'done'
  } catch (e) {
    const name = e instanceof DOMException ? e.name : ''
    if (name === 'AbortError') return 'done' // closed the share menu
    if (name === 'NotAllowedError') return 'tap-again'
    console.error(e)
    return 'failed'
  }
}
