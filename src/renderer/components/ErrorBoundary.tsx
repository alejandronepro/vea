import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export default class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: { componentStack: string }) {
    console.error('[Vea] Uncaught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        this.props.fallback ?? (
          <div className="flex h-screen w-screen flex-col items-center justify-center bg-vea-bg p-8 text-center text-vea-text">
            <p className="mb-2 text-lg font-semibold text-red-400">Something went wrong</p>
            <p className="mb-6 text-sm text-vea-muted">{this.state.error?.message}</p>
            <button
              className="rounded-lg bg-vea-accent px-4 py-2 text-sm font-medium text-white"
              onClick={() => this.setState({ hasError: false, error: null })}
            >
              Try again
            </button>
          </div>
        )
      );
    }
    return this.props.children;
  }
}
