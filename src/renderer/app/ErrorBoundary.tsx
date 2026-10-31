import { Component, type ErrorInfo, type ReactNode } from 'react';
import { t } from '../lib/i18n';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

/**
 * The last line of defence.
 *
 * A render crash in the control window must not take the projector with it —
 * the output window is a separate renderer process holding its own copy of the
 * last state, so it keeps showing the current slide while this panel offers a
 * reload. Saying so is the useful part of the message.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[vea] render error', error, info.componentStack);
    window.vea?.reportError(error.message, `${error.stack ?? ''}\n${info.componentStack ?? ''}`);
  }

  render(): ReactNode {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 bg-ink-900 px-8 text-center">
        <h1 className="text-lead font-semibold text-onair">{t('common.errorTitle')}</h1>
        <p className="max-w-[46ch] text-base leading-relaxed text-bone-soft">
          {t('common.errorBody')}
        </p>
        <code className="max-w-[60ch] truncate rounded-control border border-ink-600 bg-ink-850 px-2.5 py-1.5 text-small text-bone-faint">
          {error.message}
        </code>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-1 h-row rounded-control bg-signal px-3.5 text-base font-semibold text-ink-900 transition-colors hover:bg-signal-lift"
        >
          {t('common.reload')}
        </button>
      </div>
    );
  }
}
