/**
 * Chunking strategies for document ingestion.
 *
 * Recommended baseline (from guide benchmarks):
 *   - Recursive chunking at 500 tokens / 10% overlap
 *   - Preserves markdown heading structure
 *   - 69% accuracy vs 54% for pure semantic chunking on academic papers
 */

export interface Chunk {
  text: string
  heading?: string // nearest section heading above this chunk
  charStart: number
  charEnd: number
}

// Rough characters-per-token estimate for English text
const CHARS_PER_TOKEN = 4

/**
 * Fixed-size chunking with overlap.
 * Simple and surprisingly effective — good starting default.
 *
 * @param text       Source text
 * @param maxTokens  Target max tokens per chunk (default: 500)
 * @param overlap    Overlap in tokens between adjacent chunks (default: 50)
 */
export function fixedSizeChunks(
  text: string,
  maxTokens = 500,
  overlap = 50
): Chunk[] {
  const words = text.split(/\s+/)
  const chunkWords = Math.floor(maxTokens * 0.75) // word ≈ 1.33 tokens
  const overlapWords = Math.floor(overlap * 0.75)
  const chunks: Chunk[] = []

  for (let i = 0; i < words.length; i += chunkWords - overlapWords) {
    const slice = words.slice(i, i + chunkWords)
    if (slice.length === 0) break
    chunks.push({
      text: slice.join(' '),
      charStart: i,
      charEnd: i + slice.length,
    })
  }
  return chunks
}

/**
 * Recursive/hierarchical chunking.
 * Splits by markdown headings → paragraphs → sentences → words.
 * Preserves semantic structure of the document.
 *
 * @param text       Source markdown/plain text
 * @param maxTokens  Max tokens per chunk (default: 500)
 * @param overlap    Overlap in characters (default: 200)
 */
export function recursiveChunks(
  text: string,
  maxTokens = 500,
  overlap = 200
): Chunk[] {
  const maxChars = maxTokens * CHARS_PER_TOKEN
  const chunks: Chunk[] = []

  // Extract headings with positions for metadata tagging
  const headingRegex = /^(#{1,6})\s+(.+)$/gm
  const headings: Array<{ pos: number; text: string }> = []
  let m: RegExpExecArray | null
  while ((m = headingRegex.exec(text)) !== null) {
    headings.push({ pos: m.index, text: m[2].trim() })
  }

  function nearestHeading(pos: number): string | undefined {
    let heading: string | undefined
    for (const h of headings) {
      if (h.pos <= pos) heading = h.text
      else break
    }
    return heading
  }

  function splitAndAdd(segment: string, startChar: number) {
    if (segment.trim().length === 0) return

    // Fits within limit — add as-is
    if (segment.length <= maxChars) {
      chunks.push({
        text: segment.trim(),
        heading: nearestHeading(startChar),
        charStart: startChar,
        charEnd: startChar + segment.length,
      })
      return
    }

    // Try splitting by double newline (paragraph boundary)
    const parts = segment.split(/\n\n+/)
    if (parts.length > 1) {
      let pos = startChar
      for (const part of parts) {
        splitAndAdd(part, pos)
        pos += part.length + 2
      }
      return
    }

    // Try splitting by single newline
    const lines = segment.split(/\n/)
    if (lines.length > 1) {
      let pos = startChar
      for (const line of lines) {
        splitAndAdd(line, pos)
        pos += line.length + 1
      }
      return
    }

    // Try splitting by sentence
    const sentences = segment.match(/[^.!?]+[.!?]+/g) ?? [segment]
    let current = ''
    let currentStart = startChar
    for (const sentence of sentences) {
      if ((current + sentence).length > maxChars && current.length > 0) {
        chunks.push({
          text: current.trim(),
          heading: nearestHeading(currentStart),
          charStart: currentStart,
          charEnd: currentStart + current.length,
        })
        // Overlap: keep last `overlap` chars of current chunk
        const overlapText = current.slice(-overlap)
        current = overlapText + sentence
        currentStart = currentStart + current.length - overlapText.length - sentence.length
      } else {
        current += sentence
      }
    }
    if (current.trim()) {
      chunks.push({
        text: current.trim(),
        heading: nearestHeading(currentStart),
        charStart: currentStart,
        charEnd: currentStart + current.length,
      })
    }
  }

  // Split by top-level markdown headings first
  const sections = text.split(/(?=^#{1,3}\s)/m)
  let pos = 0
  for (const section of sections) {
    splitAndAdd(section, pos)
    pos += section.length
  }

  return chunks
}

/**
 * Prepend a contextual header to each chunk for better retrieval accuracy.
 * Follows the "Contextual Summaries" pattern from the adaptive RAG guide.
 *
 * @param chunk   Chunk to annotate
 * @param source  Filename or document title
 */
export function addContextualHeader(chunk: Chunk, source: string): string {
  const parts: string[] = []
  if (source) parts.push(`Source: ${source}`)
  if (chunk.heading) parts.push(`Section: ${chunk.heading}`)
  if (parts.length === 0) return chunk.text
  return `[${parts.join(' | ')}]\n\n${chunk.text}`
}
