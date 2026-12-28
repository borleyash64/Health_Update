import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('Application ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      let friendlyMessage = this.state.message;
      if (friendlyMessage.startsWith('{')) {
        try {
          const parsed = JSON.parse(friendlyMessage);
          if (String(parsed?.error || '').includes('PERMISSION_DENIED')) {
            friendlyMessage =
              'You do not have permission to access this record. Please make sure you are signed in with a verified account.';
          } else {
            friendlyMessage = parsed?.error || 'A data sync error occurred. Please try again.';
          }
        } catch {
          friendlyMessage = 'An unexpected error occurred. Please reload the app.';
        }
      }

      return (
        <div className="min-h-screen page-bg flex items-center justify-center p-6">
          <div className="glass-card max-w-md w-full rounded-3xl p-8 text-center space-y-5 shadow-xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center border border-rose-100">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">Something went wrong</h2>
              <p className="text-sm text-slate-600 mt-2 leading-relaxed">{friendlyMessage}</p>
            </div>
            <button
              onClick={() => {
                this.setState({ hasError: false, message: '' });
                window.location.reload();
              }}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
              Reload App
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
