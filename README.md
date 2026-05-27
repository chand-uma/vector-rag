# VectorRAG

A production-ready **Retrieval-Augmented Generation (RAG)** system. Ask natural language questions about your own documents and get accurate, grounded answers — no hallucinations, with source attribution.

Built with **Next.js 15**, **Vercel AI SDK**, **OpenAI**, and **pgvector on Supabase**.

![VectorRAG screenshot](public/screenshot.png)

---

## Features

- **Hybrid Search** — Vector similarity + BM25 keyword matching fused with Reciprocal Rank Fusion (RRF). Handles both semantic queries and exact-match lookups.
- **Recursive Chunking** — Hierarchical document splitting that respects markdown structure: headings → paragraphs → sentences. Contextual headers prepended to every chunk for better retrieval.
- **Streaming Chat UI** — Real-time token streaming with a polished dark-mode interface. Suggested prompts, markdown rendering, typing indicator.
- **Configurable Search** — Adjust `topK`, similarity threshold, and hybrid vs. vector-only mode without redeploying.
- **Batch Ingestion** — Single command ingests an entire directory of `.md`, `.txt`, `.mdx`, `.docx`, and `.pdf` files. Batches embedding calls for cost efficiency (~$0.10 per 10k chunks).
- **Source Attribution** — Retrieved chunks labeled with source file and section heading so the model can cite references.

---

## Architecture

```
User Question
      │
      ▼
Embed Query  ────────────────────────────────────────────┐
(text-embedding-3-small)                                  │
      │                                                   │
      ├── Vector Search ──────────────────────────────┐   │
      │   pgvector HNSW cosine similarity             │   │
      │                                               ├── RRF Fusion ──► Top-K Chunks
      └── BM25 Keyword Search ─────────────────────────┘              │
          PostgreSQL tsvector / plainto_tsquery                        │
                                                                       ▼
                                                              Augmented LLM Prompt
                                                              (gpt-4o-mini, temp=0.2)
                                                                       │
                                                                       ▼
                                                              Streamed Response
```

### Key design decisions

| Decision | Choice | Rationale |
|---|---|---|
| Chunking | Recursive, 500 tokens | 69% accuracy vs 54% for semantic chunking on benchmarks |
| Retrieval | Hybrid (vector + BM25) | Best of both: semantic range + exact-match precision |
| Fusion | RRF (k=60) | Standard constant; robust across query types |
| Embedding | text-embedding-3-small | Best cost-to-quality ratio at $0.02/1M tokens |
| LLM | gpt-4o-mini | Cheap for RAG; model quality matters less when context is good |
| Vector DB | pgvector / Supabase | No second infrastructure to manage; ACID transactions |

---

## Quick Start

### 1. Clone & install

```bash
git clone https://github.com/chand-uma/vector-rag.git
cd vector-rag
pnpm install
```

### 2. Set up Supabase

1. Create a free project at [supabase.com](https://supabase.com)
2. Open **SQL Editor** → **New query**
3. Paste and run the contents of [`supabase/setup.sql`](./supabase/setup.sql)
user: vector
pwd: ddgQkL0D39iOo70y

This creates:
- `documents` table with `VECTOR(1536)` column
- HNSW index for sub-millisecond approximate search
- GIN index for BM25 full-text search
- `match_documents()` — pure vector search RPC
- `hybrid_search()` — hybrid search with RRF fusion RPC
- `document_stats` view

### 3. Configure environment

```bash
cp .env.example .env.local
```

Fill in `.env.local`:

```env
OPENAI_API_KEY=sk-...
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_KEY=eyJ...    # service_role key, not anon
```

### 4. Ingest documents

Put any `.md`, `.txt`, `.mdx`, `.docx`, or `.pdf` files in `./docs/` and run:

```bash
pnpm ingest
```

Options:
```bash
pnpm ingest ./my-docs-dir      # custom directory
pnpm ingest --clear            # delete all existing docs first
```

The script will print progress, chunk count, and estimated cost.

### 5. Run the dev server

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) — start asking questions.

---

## Project Structure

```
vector-rag/
├── app/
│   ├── api/chat/route.ts     # Streaming chat API with RAG context injection
│   ├── page.tsx              # Chat UI (client component)
│   ├── layout.tsx
│   └── globals.css
├── components/
│   ├── MessageBubble.tsx     # Message renderer with inline markdown
│   └── SettingsPanel.tsx     # Slide-out settings drawer
├── lib/
│   ├── supabase.ts           # Supabase client singleton
│   ├── embeddings.ts         # OpenAI embed utilities + cache
│   ├── chunking.ts           # Fixed-size and recursive chunking
│   └── retrieval.ts          # Vector search, hybrid search, context formatter
├── scripts/
│   └── ingest.ts             # Document ingestion CLI
├── supabase/
│   └── setup.sql             # Database schema, indexes, RPC functions
├── docs/                     # Drop your documents here
│   └── getting-started.md    # Sample document
└── .env.example
```

---

## Customization

### Switch to a different LLM

In `app/api/chat/route.ts`:
```ts
model: openai('gpt-4o'),         // better quality
model: openai('gpt-4o-mini'),    // default, cheaper
```

### Change embedding dimensions

If you switch to `text-embedding-3-large` (3072 dims) or another model:
1. Update `EMBEDDING_DIMENSIONS` in `lib/embeddings.ts`
2. Update `EMBEDDING_MODEL` in `lib/embeddings.ts` and `scripts/ingest.ts`
3. Re-run `supabase/setup.sql` with `VECTOR(3072)` instead of `VECTOR(1536)`
4. Re-ingest all documents

### Tune chunking

In `scripts/ingest.ts`:
```ts
const chunks = recursiveChunks(file.content, 500, 200)
//                                            ^^^  ^^^
//                                         maxTokens  overlap (chars)
```

### Adjust retrieval

In `lib/retrieval.ts`, the defaults:
```ts
topK: 5          // chunks to retrieve
threshold: 0.7   // minimum similarity score
hybrid: true     // use hybrid search
semanticWeight: 0.7   // weight for vector arm in RRF
keywordWeight: 0.3    // weight for BM25 arm in RRF
```

---

## Deployment

### Vercel (recommended)

```bash
pnpm add -g vercel
vercel
```

Add environment variables in the Vercel dashboard:
- `OPENAI_API_KEY`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_KEY`

The `app/api/chat/route.ts` is a standard Next.js API route — it runs on Vercel's Node.js runtime.

---

## Cost Reference

| Operation | Model | Price | Example |
|---|---|---|---|
| Embedding | text-embedding-3-small | $0.02 / 1M tokens | 10k chunks (~500 tok each) = **$0.10** |
| Generation | gpt-4o-mini | $0.15 / 1M input, $0.60 / 1M output | 1k queries/day = ~**$1.50/mo** |
| Vector DB | Supabase free tier | $0 | Up to 500MB, 2 CPU |

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | Next.js 15 (App Router) |
| AI SDK | Vercel AI SDK v4 |
| Embeddings | OpenAI text-embedding-3-small |
| LLM | gpt-4o-mini |
| Vector Database | pgvector on Supabase |
| Language | TypeScript |
| Styling | Tailwind CSS |

---

## License

MIT
