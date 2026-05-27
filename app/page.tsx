'use client'

import { useChat } from '@ai-sdk/react'
import { useRef, useEffect, useState } from 'react'
import { Send, Settings, Database, Sparkles, RotateCcw } from 'lucide-react'
import clsx from 'clsx'
import { MessageBubble, TypingIndicator } from '@/components/MessageBubble'
import { SettingsPanel, type SearchSettings } from '@/components/SettingsPanel'

const SUGGESTED_QUESTIONS = [
  'What are embeddings and how do they work?',
  'Compare pgvector vs Pinecone vs Weaviate',
  'What chunking strategy should I use?',
  'How does hybrid search with RRF work?',
  'What are the best practices for production RAG?',
]

export default function ChatPage() {
  const bottomRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [searchSettings, setSearchSettings] = useState<SearchSettings>({
    topK: 5,
    hybrid: true,
    threshold: 0.7,
  })

  const { messages, input, setInput, handleSubmit, isLoading, setMessages } = useChat({
    api: '/api/chat',
    body: searchSettings,
  })

  // Auto-scroll on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, isLoading])

  // Auto-resize textarea
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value)
    e.target.style.height = 'auto'
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px'
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSubmit(e as unknown as React.FormEvent<HTMLFormElement>)
    }
  }

  const handleSuggestion = (q: string) => {
    setInput(q)
    inputRef.current?.focus()
  }

  const isEmpty = messages.length === 0

  return (
    <div className="flex flex-col h-screen bg-surface">
      {/* Header */}
      <header className="flex-shrink-0 border-b border-surface-border bg-surface-raised/60 backdrop-blur-sm z-10">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center">
              <Sparkles size={14} className="text-white" />
            </div>
            <div>
              <h1 className="text-sm font-semibold text-white leading-tight">VectorRAG</h1>
              <p className="text-xs text-slate-500 leading-tight">Document Q&A</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* Search mode badge */}
            <div className={clsx(
              'hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border',
              searchSettings.hybrid
                ? 'bg-indigo-500/10 border-indigo-500/30 text-indigo-400'
                : 'bg-surface-overlay border-surface-border text-slate-400'
            )}>
              <Database size={10} />
              {searchSettings.hybrid ? 'Hybrid Search' : 'Vector Search'}
            </div>

            {messages.length > 0 && (
              <button
                onClick={() => setMessages([])}
                className="p-2 rounded-lg hover:bg-surface-overlay text-slate-400 hover:text-white transition-colors"
                title="Clear conversation"
              >
                <RotateCcw size={15} />
              </button>
            )}

            <button
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-lg hover:bg-surface-overlay text-slate-400 hover:text-white transition-colors"
              title="Settings"
            >
              <Settings size={15} />
            </button>
          </div>
        </div>
      </header>

      {/* Message area */}
      <main className="flex-1 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-6">
          {isEmpty ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center min-h-[60vh] text-center animate-fade-in">
              <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-500/20 to-violet-600/20 border border-indigo-500/20 flex items-center justify-center mb-6">
                <Sparkles size={28} className="text-indigo-400" />
              </div>
              <h2 className="text-2xl font-semibold text-white mb-2">Ask your documents</h2>
              <p className="text-slate-400 text-sm max-w-md mb-10">
                Questions are answered using hybrid semantic search across your ingested document library.
                Ingest docs with <code className="text-indigo-400 bg-surface-overlay px-1.5 py-0.5 rounded font-mono text-xs">pnpm ingest</code> first.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-2xl">
                {SUGGESTED_QUESTIONS.map((q) => (
                  <button
                    key={q}
                    onClick={() => handleSuggestion(q)}
                    className="text-left px-4 py-3 rounded-xl border border-surface-border bg-surface-raised hover:bg-surface-overlay hover:border-indigo-500/40 hover:text-white transition-all text-sm text-slate-300 leading-5"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Messages */
            <div className="space-y-5">
              {messages.map((msg) => (
                <MessageBubble key={msg.id} message={msg} />
              ))}
              {isLoading && <TypingIndicator />}
              <div ref={bottomRef} />
            </div>
          )}
        </div>
      </main>

      {/* Input */}
      <footer className="flex-shrink-0 border-t border-surface-border bg-surface-raised/80 backdrop-blur-sm">
        <div className="max-w-4xl mx-auto px-4 py-4">
          <form
            onSubmit={handleSubmit}
            className="flex items-end gap-3 bg-surface-overlay border border-surface-border rounded-2xl px-4 py-3 focus-within:border-indigo-500/50 transition-colors"
          >
            <textarea
              ref={inputRef}
              value={input}
              onChange={handleInputChange}
              onKeyDown={handleKeyDown}
              placeholder="Ask a question about your documents…"
              rows={1}
              className="flex-1 resize-none bg-transparent text-sm text-white placeholder:text-slate-500 outline-none leading-6 max-h-[200px] py-0.5"
              disabled={isLoading}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className={clsx(
                'flex-shrink-0 w-8 h-8 rounded-xl flex items-center justify-center transition-all',
                input.trim() && !isLoading
                  ? 'bg-indigo-600 hover:bg-indigo-500 text-white'
                  : 'bg-surface-border text-slate-600 cursor-not-allowed'
              )}
            >
              <Send size={14} strokeWidth={2.5} />
            </button>
          </form>
          <p className="text-center text-xs text-slate-600 mt-2">
            Enter to send · Shift+Enter for new line ·{' '}
            <span className="text-slate-500">Top-{searchSettings.topK} chunks · {searchSettings.hybrid ? 'Hybrid' : 'Vector'} search</span>
          </p>
        </div>
      </footer>

      {/* Settings panel */}
      <SettingsPanel
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={searchSettings}
        onChange={setSearchSettings}
      />
    </div>
  )
}
