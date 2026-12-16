/**
 * Passing a file into a tool: from another tool's output ("Then send it to…") or from a file dropped on
 * the home page. Kept in memory only, for the one navigation; nothing is uploaded or stored.
 */
import { isReady, tools, type Tool } from '../tools/registry'

let pending: { toolId: string; file: File } | null = null

export function handOff(toolId: string, file: File) {
  pending = { toolId, file }
}

/**
 * The file waiting for this tool, without removing it. Safe to call from a useState initializer
 * (React may run those twice); call clearHandOff once the tool has mounted.
 */
export function peekHandOff(toolId: string): File | null {
  return pending?.toolId === toolId ? pending.file : null
}

export function clearHandOff(toolId: string) {
  if (pending?.toolId === toolId) pending = null
}

/** Returns the file waiting for this tool, once. */
export function takeHandOff(toolId: string): File | null {
  if (pending?.toolId !== toolId) return null
  const { file } = pending
  pending = null
  return file
}

/** Does a MIME type match a pattern like "video/*" or "image/gif"? Falls back to the file extension. */
export function matchesType(pattern: string, file: { type: string; name: string }) {
  if (pattern.startsWith('.')) return file.name.toLowerCase().endsWith(pattern)
  if (!file.type) return false
  if (pattern.endsWith('/*')) return file.type.startsWith(pattern.slice(0, -1))
  return file.type === pattern
}

/** Ready tools that can open this file, optionally excluding one (the tool it came from). */
export function toolsAccepting(file: { type: string; name: string }, exceptToolId?: string): Tool[] {
  return tools.filter(
    (t) => isReady(t) && t.id !== exceptToolId && (t.accepts ?? []).some((p) => matchesType(p, file)),
  )
}
