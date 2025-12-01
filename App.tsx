import React, { useState } from 'react';
import { LiveSession } from './components/LiveSession';
import { CoachMode } from './types';

const App: React.FC = () => {
  const [mode, setMode] = useState<CoachMode>(CoachMode.WARMUP);

  return (
    <div className="flex flex-col h-screen w-full bg-slate-950 text-slate-100 font-sans">
      {/* Header */}
      <header className="flex-none px-6 py-4 border-b border-slate-800 bg-slate-950/80 backdrop-blur-md z-10 flex justify-between items-center">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/20">
            <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor" className="w-6 h-6 text-white">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 9l10.5-3m0 6.553v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 11-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.164zm0 0V2.25a2.25 2.25 0 00-2.25-2.25H13.5a2.25 2.25 0 00-2.25 2.25v10.5m0 0v3.75a2.25 2.25 0 01-1.632 2.163l-1.32.377a1.803 1.803 0 01-.99-3.467l2.31-.66a2.25 2.25 0 001.632-2.164z" />
            </svg>
          </div>
          <h1 className="text-xl font-bold tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-indigo-200 to-purple-200">
            VocalAI
          </h1>
        </div>
        <div className="text-xs text-slate-500 hidden sm:block">
          Powered by Gemini 2.5 Flash
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 overflow-hidden p-4 sm:p-6 w-full max-w-5xl mx-auto flex flex-col">
        {/* Mode Selector */}
        <div className="flex-none mb-6">
          <div className="grid grid-cols-3 gap-2 p-1 bg-slate-900 rounded-xl border border-slate-800">
            {[
              { id: CoachMode.WARMUP, label: 'Warm-up', icon: '🔥' },
              { id: CoachMode.PITCH_TRAINING, label: 'Pitch Training', icon: '🎯' },
              { id: CoachMode.FREE_STYLE, label: 'Free Style', icon: '🎤' },
            ].map((m) => (
              <button
                key={m.id}
                onClick={() => setMode(m.id as CoachMode)}
                className={`
                  flex items-center justify-center gap-2 py-2.5 rounded-lg text-sm font-medium transition-all
                  ${mode === m.id 
                    ? 'bg-slate-800 text-white shadow-sm ring-1 ring-slate-700' 
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                  }
                `}
              >
                <span className="text-lg">{m.icon}</span>
                <span className="hidden sm:inline">{m.label}</span>
              </button>
            ))}
          </div>
        </div>
        
        {/* Active Session View */}
        <div className="flex-1 min-h-0">
          <LiveSession mode={mode} />
        </div>
      </main>

       {/* Footer */}
       <footer className="flex-none py-4 text-center text-xs text-slate-600 border-t border-slate-900">
        &copy; {new Date().getFullYear()} VocalAI Coach. Use headphones for best experience.
      </footer>
    </div>
  );
};

export default App;