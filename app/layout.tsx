import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'VectorRAG — Document Q&A',
  description: 'Ask questions about your documents using hybrid semantic search and AI.',
}

export default function RootLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-surface text-slate-200 antialiased">
        {children}
      </body>
    </html>
  )
}
