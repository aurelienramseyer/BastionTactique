import React from 'react';

interface State {
  hasError: boolean;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.error('Application error:', error.message);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex h-screen w-screen flex-col items-center justify-center bg-[#e4ebe0] p-6 text-center text-slate-900">
          <div className="max-w-md rounded-2xl border border-slate-300 bg-[#f8faf7] p-8 shadow-lg">
            <h1 className="font-display mb-2 text-2xl font-extrabold">Bastion</h1>
            <p className="mb-6 text-sm text-slate-600">
              Une erreur inattendue est survenue. Rechargez la page pour reprendre la partie.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex h-11 items-center justify-center rounded-xl bg-blue-600 px-6 text-sm font-bold text-white hover:bg-blue-700"
            >
              Recharger
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
