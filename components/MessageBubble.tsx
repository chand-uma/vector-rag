'use client'

import { type Message } from 'ai'
import { Bot, User } from 'lucide-react'
import clsx from 'clsx'

interface MessageBubbleProps {
  message: Message
}

/**
 * Lightweight markdown renderer — handles the most common patterns
 * without pulling in a heavy library.
 */
function renderMarkdown(text: string): React.ReactNode[] {
  const lines = text.split('\n')
  const nodes: React.ReactNode[] = []
  let i = 0

  while (i < lines.length) {
    const line = lines[i]

    // Code block
    if (line.startsWith('```')) {
      const lang = line.slice(3).trim()
      const codeLines: string[] = []
      i++
      while (i < lines.length && !lines[i].startsWith('```')) {
        codeLines.push(lines[i])
        i++
      }
      nodes.push(
        <pre key={i} className="bg-surface-overlay border border-surface-border rounded-lg p-4 overflow-x-auto my-3">
          {lang && <div className="text-xs text-slate-500 mb-2 font-mono">{lang}</div>}
          <code className="text-sm font-mono text-slate-200">{codeLines.join('\n')}</code>
        </pre>
      )
      i++
      continue
    }

    // Heading
    const headingMatch = line.match(/^(#{1,3})\s+(.+)/)
    if (headingMatch) {
      const level = headingMatch[1].length
      const text = headingMatch[2]
      const cls = level === 1 ? 'text-lg font-semibold text-white mt-4 mb-2' : level === 2 ? 'text-base font-semibold text-white mt-3 mb-1' : 'text-sm font-semibold text-slate-200 mt-2 mb-1'
      nodes.push(<div key={i} className={cls}>{text}</div>)
      i++
      continue
    }

    // Bullet list item
    if (line.match(/^[-*•]\s+/)) {
      const items: string[] = []
      while (i < lines.length && lines[i].match(/^[-*•]\s+/)) {
        items.push(lines[i].replace(/^[-*•]\s+/, ''))
        i++
      }
      nodes.push(
        <ul key={i} className="list-disc pl-5 space-y-1 my-2">
          {items.map((item, j) => <li key={j} className="text-slate-200">{inlineFormat(item)}</li>)}
        </ul>
      )
      continue
    }

    // Numbered list item
    if (line.match(/^\d+\.\s+/)) {
      const items: string[] = []
      while (i < lines.length && lines[i].match(/^\d+\.\s+/)) {
        items.push(lines[i].replace(/^\d+\.\s+/, ''))
        i++
      }
      nodes.push(
        <ol key={i} className="list-decimal pl-5 space-y-1 my-2">
          {items.map((item, j) => <li key={j} className="text-slate-200">{inlineFormat(item)}</li>)}
        </ol>
      )
      continue
    }

    // Horizontal rule
    if (line.match(/^---+$/)) {
      nodes.push(<hr key={i} className="border-surface-border my-3" />)
      i++
      continue
    }

    // Empty line → spacer
    if (line.trim() === '') {
      nodes.push(<div key={i} className="h-2" />)
      i++
      continue
    }

    // Regular paragraph
    nodes.push(
      <p key={i} className="text-slate-200 leading-7">
        {inlineFormat(line)}
      </p>
    )
    i++
  }

  return nodes
}

function inlineFormat(text: string): React.ReactNode {
  // Bold, italic, inline code, source citations like [1]
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|\[\d+\])/g)
  return parts.map((part, i) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="text-white font-semibold">{part.slice(2, -2)}</strong>
    }
    if (part.startsWith('*') && part.endsWith('*')) {
      return <em key={i} className="italic text-slate-300">{part.slice(1, -1)}</em>
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="font-mono text-sm bg-surface-overlay px-1.5 py-0.5 rounded text-indigo-300">{part.slice(1, -1)}</code>
    }
    if (part.match(/^\[\d+\]$/)) {
      return <sup key={i} className="text-indigo-400 text-xs font-semibold ml-0.5">{part}</sup>
    }
    return part
  })
}

export function MessageBubble({ message }: MessageBubbleProps) {
  const isUser = message.role === 'user'

  return (
    <div className={clsx('flex gap-3 animate-slide-up', isUser ? 'flex-row-reverse' : 'flex-row')}>
      {/* Avatar */}
      <div
        className={clsx(
          'flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5',
          isUser
            ? 'bg-indigo-600 text-white'
            : 'bg-surface-overlay border border-surface-border text-indigo-400'
        )}
      >
        {isUser ? <User size={14} strokeWidth={2.5} /> : <Bot size={14} strokeWidth={2} />}
      </div>

      {/* Bubble */}
      <div
        className={clsx(
          'max-w-[80%] rounded-2xl px-4 py-3 text-sm',
          isUser
            ? 'bg-indigo-600 text-white rounded-tr-sm'
            : 'bg-surface-raised border border-surface-border rounded-tl-sm'
        )}
      >
        {isUser ? (
          <p className="whitespace-pre-wrap leading-6">{message.content}</p>
        ) : (
          <div className="space-y-0.5">{renderMarkdown(message.content)}</div>
        )}
      </div>
    </div>
  )
}

export function TypingIndicator() {
  return (
    <div className="flex gap-3 animate-fade-in">
      <div className="flex-shrink-0 w-8 h-8 rounded-full bg-surface-overlay border border-surface-border flex items-center justify-center">
        <Bot size={14} className="text-indigo-400" />
      </div>
      <div className="bg-surface-raised border border-surface-border rounded-2xl rounded-tl-sm px-4 py-3.5 flex items-center gap-1.5">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="w-1.5 h-1.5 bg-indigo-400 rounded-full animate-pulse-dot"
            style={{ animationDelay: `${i * 0.16}s` }}
          />
        ))}
      </div>
    </div>
  )
}
