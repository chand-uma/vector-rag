# Getting Started with VectorRAG

## What is VectorRAG?

VectorRAG is a production-ready Retrieval-Augmented Generation (RAG) system built with Next.js, OpenAI, and Supabase. It allows you to ask natural language questions about any set of documents.

## How It Works

When you ask a question, the system:

1. **Embeds your query** using OpenAI's `text-embedding-3-small` model (1,536 dimensions)
2. **Searches your documents** using hybrid search — combining vector similarity and BM25 keyword matching
3. **Fuses results** with Reciprocal Rank Fusion (RRF) for best-of-both ranking
4. **Generates an answer** using `gpt-4o-mini` grounded only in the retrieved context

## Ingesting Documents

To add documents to the knowledge base, place `.md` or `.txt` files in the `./docs/` folder and run:

```bash
pnpm ingest
```

The ingestion script will:
- Split each document into recursive chunks (~500 tokens)
- Prepend contextual headers to each chunk for better retrieval
- Embed all chunks in batches using the OpenAI API
- Store vectors in Supabase with pgvector

## Search Modes

### Hybrid Search (recommended)

Combines semantic vector search with BM25 keyword matching. Best for most real-world queries — handles both "how does authentication work?" (semantic) and "error code E-1042" (exact match) accurately.

### Vector-Only Search

Pure cosine similarity between your query embedding and stored document embeddings. Faster and cheaper, but misses exact-match queries.

## Adjusting Settings

Click the gear icon in the top right to adjust:

- **Results per query** — How many document chunks to retrieve (1–10). More chunks = richer context but higher token cost.
- **Min similarity** — Threshold below which results are filtered out. Lower values include more results; higher values are stricter.

## Cost Estimates

At OpenAI's current pricing:
- Embedding 10,000 chunks (~500 tokens each) costs roughly **$0.10**
- Running 1,000 queries per day costs roughly **$0.04/month** in embeddings
- The main cost driver is GPT-4o-mini generation (~$0.15/1M input tokens)

## Architecture

```
User Question
    │
    ▼
Embed Query (text-embedding-3-small)
    │
    ├── Vector Search (pgvector HNSW)
    └── BM25 Search  (pg_trgm / tsvector)
           │
           ▼
    RRF Fusion (ranked merge)
           │
           ▼
    Top-K Chunks → LLM Prompt
           │
           ▼
    Streamed Response (gpt-4o-mini)
```

## Tech Stack

- **Framework**: Next.js 15 (App Router)
- **AI SDK**: Vercel AI SDK v4
- **Embeddings**: OpenAI text-embedding-3-small
- **LLM**: gpt-4o-mini (configurable)
- **Vector DB**: pgvector on Supabase
- **Language**: TypeScript
