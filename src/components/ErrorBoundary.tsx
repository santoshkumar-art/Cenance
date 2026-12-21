import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    let readable = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string };
      if (parsed.error && parsed.operationType) {
        readable = `Could not complete ${parsed.operationType}: ${parsed.error}`;
      }
    } catch {
      // Keep original error message.
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Uncaught application error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#0D1117] px-6">
          <div className="max-w-md w-full bg-white dark:bg-[#161B22] border border-slate-200 dark:border-[#30363D] rounded-xl p-6 space-y-4">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-[#E6EDF3]">
              Something went wrong
            </h1>
            <p className="text-sm text-slate-600 dark:text-[#8B949E] leading-relaxed">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg transition-colors"
            >
              Reload Cadence
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
