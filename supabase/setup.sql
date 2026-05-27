-- ============================================================
-- VectorRAG — Supabase / pgvector Setup
-- ============================================================
-- Run this in the Supabase SQL Editor (project → SQL Editor → New query)
--
-- Includes:
--   1. pgvector extension
--   2. documents table with HNSW index
--   3. match_documents() — pure vector similarity search
--   4. hybrid_search()  — vector + BM25 with RRF fusion
-- ============================================================

-- ── 1. Enable pgvector ────────────────────────────────────────────────────────
CREATE EXTENSION IF NOT EXISTS vector;

-- ── 2. Documents table ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS documents (
  id        BIGSERIAL PRIMARY KEY,
  content   TEXT        NOT NULL,
  metadata  JSONB       DEFAULT '{}',
  embedding VECTOR(1536)          -- text-embedding-3-small dimensions
);

-- HNSW index for approximate nearest-neighbor search.
-- m=16, ef_construction=64 are well-tested defaults.
-- Higher m → better recall, more memory.
-- Higher ef_construction → better index quality, slower build.
CREATE INDEX IF NOT EXISTS documents_embedding_idx
  ON documents
  USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

-- GIN index for full-text / BM25 keyword search
CREATE INDEX IF NOT EXISTS documents_fts_idx
  ON documents
  USING gin (to_tsvector('english', content));

-- ── 3. Vector similarity search ───────────────────────────────────────────────
-- Returns documents whose cosine similarity to query_embedding exceeds
-- match_threshold, ordered by similarity descending.
--
-- Called from TypeScript via: supabase.rpc('match_documents', { ... })
CREATE OR REPLACE FUNCTION match_documents(
  query_embedding   VECTOR(1536),
  match_threshold   FLOAT   DEFAULT 0.70,
  match_count       INT     DEFAULT 5
)
RETURNS TABLE (
  id          BIGINT,
  content     TEXT,
  metadata    JSONB,
  similarity  FLOAT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    documents.id,
    documents.content,
    documents.metadata,
    -- Convert cosine distance (lower = closer) to similarity (higher = closer)
    1 - (documents.embedding <=> query_embedding) AS similarity
  FROM documents
  WHERE
    1 - (documents.embedding <=> query_embedding) > match_threshold
  ORDER BY
    documents.embedding <=> query_embedding  -- ascending distance = descending similarity
  LIMIT match_count;
$$;

-- ── 4. Hybrid search with Reciprocal Rank Fusion ──────────────────────────────
-- Runs semantic vector search AND BM25 keyword search in parallel,
-- then fuses the ranked lists with RRF:
--
--   score = semantic_weight / rank_semantic + keyword_weight / rank_keyword
--
-- This handles both "How does authentication work?" (semantic) and
-- "error code E-1042" (exact match) in the same query.
CREATE OR REPLACE FUNCTION hybrid_search(
  query_text        TEXT,
  query_embedding   VECTOR(1536),
  match_count       INT     DEFAULT 5,
  semantic_weight   FLOAT   DEFAULT 0.7,
  keyword_weight    FLOAT   DEFAULT 0.3,
  match_threshold   FLOAT   DEFAULT 0.0
)
RETURNS TABLE (
  id        BIGINT,
  content   TEXT,
  metadata  JSONB,
  score     FLOAT
)
LANGUAGE sql
STABLE
AS $$
  WITH

  -- Semantic arm: top 2×K by vector distance
  semantic AS (
    SELECT
      id, content, metadata,
      1 - (embedding <=> query_embedding)       AS similarity,
      ROW_NUMBER() OVER (ORDER BY embedding <=> query_embedding) AS rank
    FROM documents
    ORDER BY embedding <=> query_embedding
    LIMIT match_count * 2
  ),

  -- Keyword arm: BM25 via PostgreSQL full-text search
  keyword AS (
    SELECT
      id, content, metadata,
      ts_rank(
        to_tsvector('english', content),
        plainto_tsquery('english', query_text)
      )                                          AS rank_score,
      ROW_NUMBER() OVER (
        ORDER BY ts_rank(
          to_tsvector('english', content),
          plainto_tsquery('english', query_text)
        ) DESC
      )                                          AS rank
    FROM documents
    WHERE to_tsvector('english', content) @@ plainto_tsquery('english', query_text)
    LIMIT match_count * 2
  ),

  -- RRF fusion: merge both arms on id
  fused AS (
    SELECT
      COALESCE(s.id, k.id)             AS id,
      COALESCE(s.content, k.content)   AS content,
      COALESCE(s.metadata, k.metadata) AS metadata,
      -- Reciprocal Rank Fusion score (k=60 is the standard constant)
      COALESCE(semantic_weight / (60.0 + s.rank), 0) +
      COALESCE(keyword_weight  / (60.0 + k.rank), 0) AS score
    FROM semantic s
    FULL OUTER JOIN keyword k ON s.id = k.id
  )

  SELECT id, content, metadata, score
  FROM fused
  WHERE score > match_threshold
  ORDER BY score DESC
  LIMIT match_count;
$$;

-- ── 5. Convenience: count documents per source ────────────────────────────────
CREATE OR REPLACE VIEW document_stats AS
  SELECT
    metadata->>'source'  AS source,
    COUNT(*)             AS chunk_count,
    MAX(id)              AS last_ingested_id
  FROM documents
  GROUP BY metadata->>'source'
  ORDER BY chunk_count DESC;

-- ── Done ──────────────────────────────────────────────────────────────────────
-- Verify setup:
--   SELECT * FROM document_stats;
--   SELECT COUNT(*) FROM documents;
