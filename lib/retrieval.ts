import { supabase, type Document } from './supabase'
import { embedText } from './embeddings'

export interface RetrievalOptions {
  /** Number of results to return (default: 5) */
  topK?: number
  /**
   * Minimum score threshold. Interpretation depends on search mode:
   *   - vector mode → cosine similarity (0–1). Default 0.3.
   *   - hybrid mode → RRF score, which is tiny by construction
   *     (max ≈ semantic_weight / 61 ≈ 0.011). Default 0.
   */
  threshold?: number
  /** Enable hybrid search combining vector + BM25 (default: true) */
  hybrid?: boolean
  /** Weight for semantic results in RRF fusion (default: 0.7) */
  semanticWeight?: number
  /** Weight for keyword results in RRF fusion (default: 0.3) */
  keywordWeight?: number
}

export interface RetrievedChunk {
  id: number
  content: string
  metadata: Document['metadata']
  score: number
  searchType: 'vector' | 'hybrid'
}

/**
 * Pure vector similarity search using pgvector cosine distance.
 */
export async function vectorSearch(
  query: string,
  options: RetrievalOptions = {}
): Promise<RetrievedChunk[]> {
  const { topK = 5, threshold = 0.3 } = options

  const embedding = await embedText(query)

  const { data, error } = await supabase.rpc('match_documents', {
    query_embedding: embedding,
    match_threshold: threshold,
    match_count: topK,
  })

  if (error) throw new Error(`Vector search failed: ${error.message}`)

  return (data ?? []).map((row: { id: number; content: string; metadata: Document['metadata']; similarity: number }) => ({
    id: row.id,
    content: row.content,
    metadata: row.metadata,
    score: row.similarity,
    searchType: 'vector' as const,
  }))
}

/**
 * Hybrid search: combines vector similarity with BM25 keyword matching
 * using Reciprocal Rank Fusion (RRF).
 *
 * Best for: technical docs, exact-match queries, mixed query patterns.
 */
export async function hybridSearch(
  query: string,
  options: RetrievalOptions = {}
): Promise<RetrievedChunk[]> {
  const {
    topK = 5,
    threshold = 0,
    semanticWeight = 0.7,
    keywordWeight = 0.3,
  } = options

  const embedding = await embedText(query)

  const { data, error } = await supabase.rpc('hybrid_search', {
    query_text: query,
    query_embedding: embedding,
    match_count: topK,
    semantic_weight: semanticWeight,
    keyword_weight: keywordWeight,
    match_threshold: threshold,
  })

  if (error) {
    // Fall back to pure vector search if hybrid function isn't available yet
    console.warn('Hybrid search unavailable, falling back to vector search:', error.message)
    return vectorSearch(query, { ...options, threshold: 0.3 })
  }

  return (data ?? []).map((row: { id: number; content: string; metadata: Document['metadata']; score: number }) => ({
    id: row.id,
    content: row.content,
    metadata: row.metadata,
    score: row.score,
    searchType: 'hybrid' as const,
  }))
}

/**
 * Main retrieval function. Uses hybrid by default.
 */
export async function retrieve(
  query: string,
  options: RetrievalOptions = {}
): Promise<RetrievedChunk[]> {
  const { hybrid = true } = options
  return hybrid ? hybridSearch(query, options) : vectorSearch(query, options)
}

/**
 * Format retrieved chunks into a context string for the LLM prompt.
 * Includes source attribution so the model can cite references.
 */
export function formatContext(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return 'No relevant documents found.'

  return chunks
    .map((chunk, i) => {
      const source = chunk.metadata?.source ?? 'Unknown'
      const heading = chunk.metadata?.heading ? ` › ${chunk.metadata.heading}` : ''
      const score = (chunk.score * 100).toFixed(0)
      return `[${i + 1}] ${source}${heading} (relevance: ${score}%)\n${chunk.content}`
    })
    .join('\n\n---\n\n')
}
