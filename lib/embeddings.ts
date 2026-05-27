import OpenAI from 'openai'
import { createHash } from 'crypto'

if (!process.env.OPENAI_API_KEY) throw new Error('Missing OPENAI_API_KEY')

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY })

export const EMBEDDING_MODEL = 'text-embedding-3-small'
export const EMBEDDING_DIMENSIONS = 1536

// In-memory cache (replace with Redis in production)
const embeddingCache = new Map<string, number[]>()

/**
 * Embed a single piece of text. Caches by SHA-256 of the input.
 */
export async function embedText(text: string): Promise<number[]> {
  const hash = createHash('sha256').update(text).digest('hex')

  if (embeddingCache.has(hash)) {
    return embeddingCache.get(hash)!
  }

  const response = await openai.embeddings.create({
    model: EMBEDDING_MODEL,
    input: text.slice(0, 8191), // hard limit
  })

  const embedding = response.data[0].embedding
  embeddingCache.set(hash, embedding)
  return embedding
}

/**
 * Batch embed up to 2048 strings in a single API call.
 * More efficient than calling embedText() in a loop.
 */
export async function embedBatch(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return []

  // OpenAI allows max 2048 inputs per call
  const BATCH_SIZE = 2048
  const results: number[][] = []

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE).map((t) => t.slice(0, 8191))

    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
    })

    // Responses are returned in the same order as input
    for (const item of response.data) {
      results.push(item.embedding)
    }
  }

  return results
}

/**
 * Cosine similarity between two vectors (range: -1 to 1).
 * Higher = more similar.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0
  let normA = 0
  let normB = 0
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }
  if (normA === 0 || normB === 0) return 0
  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}
