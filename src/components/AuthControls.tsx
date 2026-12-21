import { Cloud, CloudOff, LogIn, LogOut, Moon, Sun, Upload } from 'lucide-react';
import type { User } from 'firebase/auth';

interface AuthControlsProps {
  user: User | null;
  authReady: boolean;
  syncing: boolean;
  syncError: string | null;
  showImportPrompt: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onImportLocal: () => void;
}

export function AuthControls({
  user,
  authReady,
  syncing,
  syncError,
  showImportPrompt,
  isDark,
  onToggleTheme,
  onSignIn,
  onSignOut,
  onImportLocal,
}: AuthControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {showImportPrompt && user ? (
        <button
          type="button"
          onClick={onImportLocal}
          disabled={syncing}
          className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-emerald-800 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 rounded-lg transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <Upload className="w-3.5 h-3.5" />
          Import local planner
        </button>
      ) : null}

      {syncError ? (
        <span className="text-xs text-rose-600 dark:text-rose-400" role="alert">
          {syncError}
        </span>
      ) : null}

      {authReady ? (
        user ? (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-[#8B949E] whitespace-nowrap">
              <Cloud className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              {syncing ? 'Syncing…' : user.displayName || user.email || 'Synced'}
            </span>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 h-8 px-2.5 text-xs font-medium text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6] hover:bg-slate-100 dark:hover:bg-[#21262D] border border-slate-200 dark:border-[#38332C] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-[#8B949E] whitespace-nowrap">
              <CloudOff className="w-3.5 h-3.5" />
              Saved locally
            </span>
            <button
              type="button"
              onClick={onSignIn}
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-slate-700 dark:text-[#F4EFE6] bg-white dark:bg-[#201E1B] hover:bg-slate-50 dark:hover:bg-[#21262D] border border-slate-200 dark:border-[#38332C] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sync with Google
            </button>
          </div>
        )
      ) : null}

      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
        className="w-8 h-8 flex items-center justify-center text-slate-600 dark:text-[#8B949E] hover:text-slate-900 dark:hover:text-[#F4EFE6] bg-white dark:bg-[#201E1B] hover:bg-slate-50 dark:hover:bg-[#21262D] border border-slate-200 dark:border-[#38332C] rounded-lg transition-colors shrink-0"
      >
        {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
      </button>
    </div>
  );
}
