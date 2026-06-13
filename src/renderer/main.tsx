import React from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route } from 'react-router-dom';
import { ThemeProvider } from './context/ThemeContext';
import { SettingsProvider } from './context/SettingsContext';
import { ViewsProvider } from './context/ViewsContext';
import App from './App';
import PresentationScreen from './screens/PresentationScreen';
import ErrorBoundary from './components/ErrorBoundary';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <SettingsProvider>
          <ViewsProvider>
            <HashRouter>
              <Routes>
                {/* Control Panel — primary display */}
                <Route path="/*" element={<App />} />
                {/* Presentation Output — external display */}
                <Route path="/presentation" element={<PresentationScreen />} />
              </Routes>
            </HashRouter>
          </ViewsProvider>
        </SettingsProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>,
);
