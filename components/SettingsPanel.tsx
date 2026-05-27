'use client'

import { Settings, X, Layers, Search, Sliders } from 'lucide-react'
import clsx from 'clsx'

export interface SearchSettings {
  topK: number
  hybrid: boolean
  threshold: number
}

interface SettingsPanelProps {
  open: boolean
  onClose: () => void
  settings: SearchSettings
  onChange: (s: SearchSettings) => void
}

export function SettingsPanel({ open, onClose, settings, onChange }: SettingsPanelProps) {
  return (
    <>
      {/* Backdrop */}
      {open && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
          onClick={onClose}
        />
      )}

      {/* Panel */}
      <aside
        className={clsx(
          'fixed top-0 right-0 h-full w-72 bg-surface-raised border-l border-surface-border z-50',
          'transition-transform duration-300 ease-out flex flex-col',
          open ? 'translate-x-0' : 'translate-x-full'
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-surface-border">
          <div className="flex items-center gap-2 text-white font-medium">
            <Settings size={16} className="text-indigo-400" />
            Search Settings
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-surface-overlay text-slate-400 hover:text-white transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-8">
          {/* Search Mode */}
          <section>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">
              <Search size={11} />
              Search Mode
            </label>
            <div className="space-y-2">
              {[
                { id: true, label: 'Hybrid (Vector + BM25)', desc: 'Best for most queries. Combines semantic and keyword search with RRF fusion.' },
                { id: false, label: 'Vector Only', desc: 'Pure semantic similarity. Faster, no keyword matching.' },
              ].map(({ id, label, desc }) => (
                <button
                  key={String(id)}
                  onClick={() => onChange({ ...settings, hybrid: id })}
                  className={clsx(
                    'w-full text-left p-3 rounded-xl border transition-all',
                    settings.hybrid === id
                      ? 'bg-brand-glow border-brand text-white'
                      : 'bg-surface-overlay border-surface-border text-slate-300 hover:border-slate-500'
                  )}
                >
                  <div className="text-sm font-medium">{label}</div>
                  <div className="text-xs text-slate-400 mt-0.5 leading-5">{desc}</div>
                </button>
              ))}
            </div>
          </section>

          {/* Top K */}
          <section>
            <label className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">
              <span className="flex items-center gap-2"><Layers size={11} /> Results per Query</span>
              <span className="text-indigo-400 font-mono normal-case">{settings.topK}</span>
            </label>
            <input
              type="range"
              min={1}
              max={10}
              step={1}
              value={settings.topK}
              onChange={(e) => onChange({ ...settings, topK: Number(e.target.value) })}
              className="w-full accent-indigo-500 h-1.5"
            />
            <div className="flex justify-between text-xs text-slate-600 mt-1">
              <span>1</span><span>5</span><span>10</span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              More results = richer context but higher token cost.
            </p>
          </section>

          {/* Threshold */}
          <section>
            <label className="flex items-center justify-between text-xs font-semibold text-slate-400 uppercase tracking-widest mb-3">
              <span className="flex items-center gap-2"><Sliders size={11} /> Min Similarity</span>
              <span className="text-indigo-400 font-mono normal-case">{settings.threshold.toFixed(2)}</span>
            </label>
            <input
              type="range"
              min={0.3}
              max={0.95}
              step={0.05}
              value={settings.threshold}
              onChange={(e) => onChange({ ...settings, threshold: Number(e.target.value) })}
              className="w-full accent-indigo-500 h-1.5"
            />
            <div className="flex justify-between text-xs text-slate-600 mt-1">
              <span>0.30</span><span>0.65</span><span>0.95</span>
            </div>
            <p className="text-xs text-slate-500 mt-2">
              Lower = include more (possibly irrelevant) results. Higher = stricter relevance filter.
            </p>
          </section>
        </div>

        <div className="px-5 py-4 border-t border-surface-border">
          <div className="text-xs text-slate-500 space-y-1">
            <div>Model: <span className="text-slate-300">gpt-4o-mini</span></div>
            <div>Embeddings: <span className="text-slate-300">text-embedding-3-small</span></div>
            <div>Vector DB: <span className="text-slate-300">pgvector / Supabase</span></div>
          </div>
        </div>
      </aside>
    </>
  )
}
