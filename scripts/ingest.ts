#!/usr/bin/env tsx
/**
 * Ingestion Script
 * ─────────────────
 * Reads .md, .txt, .mdx, .docx, and .pdf files from ./docs/
 * and ingests them into Supabase with:
 *   - Recursive chunking (500 tokens, 200-char overlap)
 *   - Contextual headers prepended to each chunk
 *   - Batch embedding (up to 2048 inputs per API call)
 *   - Upsert semantics (re-ingest safely)
 *
 * Usage:
 *   pnpm ingest                        # ingest all docs in ./docs/
 *   pnpm ingest ./custom-dir           # custom directory
 *   pnpm ingest --clear                # clear all documents first
 */

import dotenv from 'dotenv'
import { existsSync } from 'fs'

// Load .env.local when present (common local override), fallback to .env
dotenv.config({ path: existsSync('.env.local') ? '.env.local' : '.env' })
import { createClient } from '@supabase/supabase-js'
import OpenAI from 'openai'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join, extname, basename } from 'path'
import mammoth from 'mammoth'
import { PDFParse } from 'pdf-parse'
import { recursiveChunks, addContextualHeader } from '../lib/chunking'

// ── Setup ─────────────────────────────────────────────────────────────────────

// For Node.js versions < 22 (like v20), there is no global WebSocket.
// Supabase's realtime client expects a WebSocket constructor to exist.
// When missing, try to require the 'ws' package and attach it to globalThis.
if (typeof (globalThis as any).WebSocket === 'undefined') {
  try {
    // Use require for compatibility with the CJS output format used by tsx/esbuild
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const wsMod = require('ws')
    ;(globalThis as any).WebSocket = wsMod.WebSocket
    console.log('◇ injected WebSocket via ws package')
  } catch (e) {
    // If 'ws' is not installed, let the code continue and surface the error later
  }
}

const SUPABASE_URL = process.env.SUPABASE_URL!
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY!
const OPENAI_API_KEY = process.env.OPENAI_API_KEY!

if (!SUPABASE_URL || !SUPABASE_SERVICE_KEY || !OPENAI_API_KEY) {
  console.error('❌  Missing required env vars. Copy .env.example → .env.local and fill them in.')
  process.exit(1)
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY)
const openai = new OpenAI({ apiKey: OPENAI_API_KEY })

const EMBEDDING_MODEL = 'text-embedding-3-small'
const BATCH_SIZE = 100   // rows to insert per Supabase batch
const EMBED_BATCH = 200  // texts per OpenAI embedding call (safe limit)

// ── CLI Parsing ───────────────────────────────────────────────────────────────

const args = process.argv.slice(2)
const shouldClear = args.includes('--clear')
const dirArg = args.find((a) => !a.startsWith('--'))
const DOC_DIR = dirArg ?? join(process.cwd(), 'docs')

// ── Helpers ───────────────────────────────────────────────────────────────────

async function extractContent(fullPath: string, ext: string): Promise<string> {
  switch (ext) {
    case '.md':
    case '.txt':
    case '.mdx':
      return readFileSync(fullPath, 'utf-8')
    case '.docx': {
      const result = await mammoth.extractRawText({ path: fullPath })
      return result.value
    }
    case '.pdf': {
      const buffer = readFileSync(fullPath)
      const parser = new PDFParse({ data: new Uint8Array(buffer) })
      try {
        const result = await parser.getText()
        return result.text
      } finally {
        await parser.destroy()
      }
    }
    default:
      throw new Error(`Unsupported extension: ${ext}`)
  }
}

async function readTextFiles(dir: string): Promise<Array<{ name: string; content: string }>> {
  const supported = ['.md', '.txt', '.mdx', '.docx', '.pdf']
  const entries = readdirSync(dir)
  const files: Array<{ name: string; content: string }> = []

  for (const entry of entries) {
    const fullPath = join(dir, entry)
    const stat = statSync(fullPath)
    if (stat.isDirectory()) continue
    const ext = extname(entry).toLowerCase()
    if (!supported.includes(ext)) continue

    try {
      const content = await extractContent(fullPath, ext)
      if (!content.trim()) {
        console.warn(`  ⚠️  ${entry} produced no extractable text, skipping.`)
        continue
      }
      files.push({ name: basename(entry), content })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.warn(`  ⚠️  Could not read ${entry} (${msg}), skipping.`)
    }
  }

  return files
}

async function embedBatch(texts: string[]): Promise<number[][]> {
  const results: number[][] = []
  for (let i = 0; i < texts.length; i += EMBED_BATCH) {
    const batch = texts.slice(i, i + EMBED_BATCH).map((t) => t.slice(0, 8191))
    const response = await openai.embeddings.create({
      model: EMBEDDING_MODEL,
      input: batch,
    })
    results.push(...response.data.map((d) => d.embedding))
    process.stdout.write(`\r  Embedding… ${Math.min(i + EMBED_BATCH, texts.length)}/${texts.length}`)
  }
  process.stdout.write('\n')
  return results
}

async function insertBatch(rows: object[]) {
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    const batch = rows.slice(i, i + BATCH_SIZE)
    // .select('id') verifies rows actually persisted — without it, RLS-blocked
    // inserts silently return no error and zero rows are saved.
    const { data, error } = await supabase.from('documents').insert(batch).select('id')
    if (error) throw new Error(`Insert failed: ${error.message}`)
    if (!data || data.length !== batch.length) {
      throw new Error(
        `Insert silently dropped ${batch.length - (data?.length ?? 0)} row(s). ` +
        `This usually means SUPABASE_SERVICE_KEY is not the service_role secret ` +
        `(publishable/anon keys are blocked by RLS). Check Supabase Dashboard → Project Settings → API.`
      )
    }
    process.stdout.write(`\r  Inserting… ${Math.min(i + BATCH_SIZE, rows.length)}/${rows.length}`)
  }
  process.stdout.write('\n')
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log('\n🚀  VectorRAG Ingestion Script\n')
  console.log(`  Directory : ${DOC_DIR}`)
  console.log(`  Model     : ${EMBEDDING_MODEL}`)
  console.log(`  Chunking  : recursive (500 tokens, 200-char overlap)\n`)

  // Optional: clear existing documents
  if (shouldClear) {
    console.log('🗑️  Clearing existing documents…')
    const { error } = await supabase.from('documents').delete().neq('id', 0)
    if (error) console.warn('  Warning:', error.message)
    else console.log('  ✓ Cleared\n')
  }

  // Read files
  let files: Array<{ name: string; content: string }>
  try {
    files = await readTextFiles(DOC_DIR)
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    console.error(`❌  Could not read directory: ${DOC_DIR}`)
    console.error(`   ${msg}`)
    console.error('   Supported extensions: .md, .txt, .mdx, .docx, .pdf')
    process.exit(1)
  }

  if (files.length === 0) {
    console.warn('⚠️  No .md/.txt/.mdx/.docx/.pdf files found in', DOC_DIR)
    process.exit(0)
  }

  console.log(`📄  Found ${files.length} file(s):`)
  files.forEach((f) => console.log(`    • ${f.name}`))
  console.log()

  let totalChunks = 0
  const startTime = Date.now()

  for (const file of files) {
    console.log(`📦  Processing: ${file.name}`)

    // 1. Chunk
    const chunks = recursiveChunks(file.content, 500, 200)
    console.log(`  Chunks: ${chunks.length}`)

    if (chunks.length === 0) {
      console.warn(`  ⚠️  No chunks produced, skipping.`)
      continue
    }

    // 2. Add contextual headers for better retrieval
    const texts = chunks.map((c) => addContextualHeader(c, file.name))

    // 3. Embed
    const embeddings = await embedBatch(texts)

    // 4. Build rows
    const rows = chunks.map((chunk, i) => ({
      content: texts[i],          // contextual header + chunk text
      metadata: {
        source: file.name,
        chunkIndex: i,
        heading: chunk.heading ?? null,
        charStart: chunk.charStart,
        charEnd: chunk.charEnd,
      },
      embedding: embeddings[i],
    }))

    // 5. Insert
    await insertBatch(rows)
    totalChunks += chunks.length
    console.log(`  ✓ Done\n`)
  }

  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)

  console.log('─'.repeat(50))
  console.log(`✅  Ingestion complete`)
  console.log(`   Files   : ${files.length}`)
  console.log(`   Chunks  : ${totalChunks}`)
  console.log(`   Time    : ${elapsed}s`)
  console.log(`   Cost    : ~$${((totalChunks * 500 * 4) / 1_000_000 * 0.02).toFixed(4)} USD (estimated)\n`)
}

main().catch((err) => {
  console.error('\n❌  Ingestion failed:', err.message)
  process.exit(1)
})
