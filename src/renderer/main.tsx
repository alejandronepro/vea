import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { OutputScreen } from './output/OutputScreen';
import { ErrorBoundary } from './app/ErrorBoundary';
import { Splash } from './app/Splash';
import { useLibrary } from './state/libraryStore';
import { useSettings } from './state/settingsStore';
import { useTiming } from './state/timingStore';
import { useUi } from './state/uiStore';
import { useDownloads } from './state/downloadStore';
import { applyHouseBackground } from './state/actions';
import './styles/base.css';

/**
 * Both windows load this bundle; the hash decides which surface mounts.
 * The output window deliberately loads no stores — it receives whole state over
 * IPC, so it cannot diverge from what the control window believes is on screen.
 */
const isOutput = window.location.hash.startsWith('#/output');

const root = createRoot(document.getElementById('root')!);

if (isOutput) {
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <OutputScreen />
      </ErrorBoundary>
    </React.StrictMode>,
  );
} else {
  // Settings first: the library's "which service opens" logic and every store
  // that reads the theme depend on settings already being present.
  void useSettings
    .getState()
    .init()
    .then(() =>
      Promise.all([
        useLibrary.getState().init(),
        useUi.getState().initPanels(),
        useTiming.getState().init(),
      ]),
    )
    // The projector opens on the house background rather than on black.
    .then(() => applyHouseBackground())
    // After the library, which finished downloads are added to.
    .then(() => useDownloads.getState().init())
    .catch((error) => {
      console.error('[vea] startup failed', error);
      window.vea?.reportError('startup failed', String(error));
    });

  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <Splash />
    </React.StrictMode>,
  );
}
