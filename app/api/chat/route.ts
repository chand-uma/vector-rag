import { openai } from '@ai-sdk/openai'
import { streamText } from 'ai'
import { retrieve, formatContext } from '@/lib/retrieval'

export const runtime = 'nodejs'
export const maxDuration = 60

const SYSTEM_PROMPT = `You are a helpful AI assistant that answers questions using the provided document context.

Rules:
1. Base your answer ONLY on the provided context. Do not use outside knowledge.
2. If the context doesn't contain enough information to answer, say so clearly.
3. When citing information, reference the source document (e.g. "According to [source name]...").
4. Be concise but complete. Use bullet points or numbered lists when it aids clarity.
5. If asked something subjective or off-topic, politely redirect to the available documents.`

export async function POST(req: Request) {
  const { messages, topK = 5, hybrid = true } = await req.json()

  if (!messages || !Array.isArray(messages)) {
    return new Response('Invalid request: messages array required', { status: 400 })
  }

  // Use the last user message as the query for retrieval
  const lastUserMessage = [...messages].reverse().find((m) => m.role === 'user')
  if (!lastUserMessage) {
    return new Response('No user message found', { status: 400 })
  }

  // Step 1: Retrieve relevant chunks
  let context = ''
  let sources: string[] = []

  try {
    const chunks = await retrieve(lastUserMessage.content, { topK, hybrid })
    context = formatContext(chunks)
    sources = [...new Set(chunks.map((c) => c.metadata?.source).filter(Boolean))]
  } catch (err) {
    console.error('Retrieval error:', err)
    context = 'Retrieval unavailable — answering from general knowledge only.'
  }

  // Step 2: Build the augmented system prompt
  const augmentedSystem = `${SYSTEM_PROMPT}

---
CONTEXT FROM DOCUMENTS:

${context}
---

Sources available: ${sources.length > 0 ? sources.join(', ') : 'none'}`

  // Step 3: Stream the LLM response
  const result = streamText({
    model: openai('gpt-4o-mini'), // Use gpt-4o for better quality, gpt-4o-mini for cost
    system: augmentedSystem,
    messages,
    temperature: 0.2, // Low temperature for factual grounding
  })

  return result.toDataStreamResponse()
}
