import { createClient } from '@supabase/supabase-js'

if (!process.env.SUPABASE_URL) throw new Error('Missing SUPABASE_URL')
if (!process.env.SUPABASE_SERVICE_KEY) throw new Error('Missing SUPABASE_SERVICE_KEY')

/**
 * Server-side Supabase client (uses service key — never expose to browser).
 * Safe to import in Next.js API routes and server components only.
 */
export const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY,
  {
    auth: { persistSession: false },
  }
)

export type Document = {
  id: number
  content: string
  metadata: {
    source: string
    chunkIndex: number
    heading?: string
    [key: string]: unknown
  }
  embedding?: number[]
  similarity?: number
}
