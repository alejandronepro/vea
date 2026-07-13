import { useState, useEffect, useRef } from 'react';
import {
  FaClock,
  FaPlay,
  FaPause,
  FaRotateLeft,
  FaXmark,
} from 'react-icons/fa6';
import { useSettings } from '../context/SettingsContext';
import { useViews } from '../context/ViewsContext';
import { sendToScreen } from '../utils/presentationBus';
import { tr } from '../utils/i18n';
import PanelHeader from '../components/PanelHeader';

export default function CountdownPanel() {
  const { logAction, settings } = useSettings();
  const { activeViewId, addItem } = useViews();
  const lang = settings.appLanguage;

  const [countdown, setCountdown] = useState(5);
  const [countdownActive, setCountdownActive] = useState(false);
  const [countdownPaused, setCountdownPaused] = useState(false);

  // Mirror the live countdown in the panel
  const [secondsLeft, setSecondsLeft] = useState(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const clearTimer = () => {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  };

  const startTimer = (initialSeconds: number) => {
    clearTimer();
    setSecondsLeft(initialSeconds);
    intervalRef.current = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) { clearTimer(); return 0; }
        return s - 1;
      });
    }, 1000);
  };

  useEffect(() => () => clearTimer(), []);

  const handleClearPresentation = () => {
    sendToScreen({ type: 'clear', data: null });
    setCountdownActive(false);
    setCountdownPaused(false);
    clearTimer();
    setSecondsLeft(0);
    logAction('presentation:clear', 'Cleared presentation screen');
  };

  const handleStartCountdown = () => {
    sendToScreen({ type: 'countdown', data: { minutes: countdown, _ts: Date.now() } });
    setCountdownActive(true);
    setCountdownPaused(false);
    startTimer(countdown * 60);
    logAction('countdown:start', `Started ${countdown}-min countdown`);
  };

  const handlePauseCountdown = () => {
    sendToScreen({ type: 'countdown', data: { minutes: countdown, action: 'pause', _ts: Date.now() } });
    setCountdownPaused(true);
    clearTimer();
  };

  const handleResumeCountdown = () => {
    sendToScreen({ type: 'countdown', data: { minutes: countdown, action: 'resume', _ts: Date.now() } });
    setCountdownPaused(false);
    startTimer(secondsLeft);
  };

  const handleResetCountdown = () => {
    sendToScreen({ type: 'countdown', data: { minutes: countdown, action: 'reset', _ts: Date.now() } });
    setCountdownPaused(false);
    startTimer(countdown * 60);
  };

  const displayMins = Math.floor(secondsLeft / 60);
  const displaySecs = secondsLeft % 60;
  const progress = countdownActive ? secondsLeft / (countdown * 60) : 1;

  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PanelHeader
        icon={FaClock}
        title={tr('countdown.title', lang)}
        subtitle={lang === 'es' ? 'Temporizador para el servicio' : 'Service countdown timer'}
        accent="text-orange-400"
        iconBg="bg-orange-500/15"
      />

      <div className="rounded-xl border border-vea-border bg-vea-surface p-6">
        {/* Live countdown display */}
        {countdownActive && (
          <div className="mb-6 text-center">
            <div className={`text-7xl font-bold tabular-nums tracking-wide ${secondsLeft <= 60 && secondsLeft > 0 ? 'text-red-400' : 'text-vea-text'}`}>
              {String(displayMins).padStart(2, '0')}:{String(displaySecs).padStart(2, '0')}
            </div>
            {countdownPaused && (
              <p className="mt-1 text-sm font-medium text-amber-400">{tr('common.paused', lang)}</p>
            )}
            {secondsLeft === 0 && (
              <p className="mt-1 text-sm font-medium text-indigo-400">Service begins now</p>
            )}
            {/* Progress bar */}
            <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-vea-border">
              <div
                className={`h-full rounded-full transition-all duration-1000 ${secondsLeft <= 60 ? 'bg-red-500' : 'bg-vea-accent'}`}
                style={{ width: `${progress * 100}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex items-center gap-3">
          <input
            type="number"
            min={1}
            max={60}
            value={countdown}
            onChange={(e) => setCountdown(Number(e.target.value))}
            disabled={countdownActive}
            className="w-20 rounded-lg border border-vea-border bg-vea-bg px-3 py-2 text-center text-vea-text outline-none focus:border-vea-accent disabled:opacity-50"
          />
          <span className="text-sm text-vea-muted">{tr('countdown.minutes', lang)}</span>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {!countdownActive ? (
            <div className="flex items-center gap-2">
              <button
                onClick={handleStartCountdown}
                className="flex items-center gap-1.5 rounded-lg bg-vea-accent px-5 py-2 text-sm font-medium text-white hover:bg-vea-accent-hover"
              >
                <FaPlay size={10} /> {tr('countdown.start', lang)}
              </button>
              {/* Draggable + add-to-schedule */}
              <div
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.effectAllowed = 'copy';
                  e.dataTransfer.setData('application/vea-item', JSON.stringify({
                    type: 'countdown',
                    label: `${countdown} min countdown`,
                    ref: String(countdown),
                    displayName: `${countdown} min countdown`,
                  }));
                }}
                onClick={() => {
                  if (!activeViewId) return;
                  addItem(activeViewId, {
                    type: 'countdown',
                    label: `${countdown} min countdown`,
                    ref: String(countdown),
                    displayName: `${countdown} min countdown`,
                  });
                }}
                title="Drag to schedule or click to add"
                className="flex cursor-grab items-center gap-1.5 rounded-lg border border-vea-border px-3 py-2 text-sm text-vea-muted hover:border-vea-accent/40 hover:text-vea-text active:cursor-grabbing"
              >
                + Schedule
              </div>
            </div>
          ) : (
            <>
              {!countdownPaused ? (
                <button
                  onClick={handlePauseCountdown}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-500/20 px-4 py-2 text-sm font-medium text-amber-400 hover:bg-amber-500/30"
                >
                  <FaPause size={10} /> {tr('countdown.pause', lang)}
                </button>
              ) : (
                <button
                  onClick={handleResumeCountdown}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500/20 px-4 py-2 text-sm font-medium text-emerald-400 hover:bg-emerald-500/30"
                >
                  <FaPlay size={10} /> {tr('countdown.resume', lang)}
                </button>
              )}
              <button
                onClick={handleResetCountdown}
                className="flex items-center gap-1.5 rounded-lg border border-vea-border px-4 py-2 text-sm text-vea-muted hover:text-vea-text"
              >
                <FaRotateLeft size={10} /> {tr('countdown.reset', lang)}
              </button>
              <button
                onClick={handleClearPresentation}
                className="flex items-center gap-1.5 rounded-lg border border-red-500/40 px-4 py-2 text-sm text-red-400 hover:bg-red-500/10"
              >
                <FaXmark size={10} /> Stop
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
