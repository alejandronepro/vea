import { useEffect, useState } from 'react';
import { History, X } from 'lucide-react';
import { useOutput } from '../state/outputStore';
import { usePlayback } from '../state/playbackStore';
import { clearSession, useResume } from '../state/session';
import { resumeService } from '../state/actions';
import { Button, IconButton } from '../ui';
import { getLanguage, t } from '../lib/i18n';

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(getLanguage(), { hour: 'numeric', minute: '2-digit', hour12: true });
}

/**
 * "Seguir donde quedó", above the monitor after Vea closed mid-service.
 *
 * Amber, because it is something waiting to go back on the screen. It stays
 * until answered, or until anything else goes on the screen, which answers it.
 */
export function ResumeCard() {
  const offer = useResume((s) => s.offer);
  const dismiss = useResume((s) => s.dismiss);
  const onScreen = useOutput((s) => s.live.slide.kind !== 'blank');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (offer && onScreen && !busy) dismiss();
  }, [offer, onScreen, busy, dismiss]);

  if (!offer) return null;

  const resume = async () => {
    setBusy(true);
    try {
      if (offer.serviceId) await resumeService(offer.serviceId, offer.cueIndex, offer.slideIndex);
      else if (offer.cue) await usePlayback.getState().quickSend(offer.cue, offer.slideIndex);
    } finally {
      setBusy(false);
      dismiss();
    }
  };

  return (
    <div
      data-resume-card
      role="region"
      aria-label={t('resume.title')}
      className="rise mx-3 mt-3 shrink-0 rounded-float border border-stage-edge bg-stage-soft px-3 py-2.5"
    >
      <div className="flex items-start gap-2.5">
        <History size={16} className="mt-0.5 shrink-0 text-stage" />
        <div className="min-w-0 flex-1">
          <p className="text-small font-medium text-stage">
            {t('resume.title')} {t('resume.at')} {clock(offer.savedAt)}
          </p>
          <p data-resume-label className="mt-0.5 truncate text-base font-semibold text-bone" title={offer.label}>
            {offer.label}
          </p>
          {offer.serviceName && (
            <p className="truncate text-small text-bone-dim">
              {t('resume.inProgram')} {offer.serviceName}
            </p>
          )}
        </div>
        <IconButton
          label={t('resume.dismiss')}
          size="sm"
          onClick={() => {
            clearSession();
            dismiss();
          }}
        >
          <X size={13} />
        </IconButton>
      </div>
      <div className="mt-2 flex gap-1.5 pl-[26px]">
        <Button tone="stage" size="sm" disabled={busy} data-resume-go onClick={() => void resume()}>
          {t('resume.go')}
        </Button>
        <Button
          tone="quiet"
          size="sm"
          onClick={() => {
            clearSession();
            dismiss();
          }}
        >
          {t('resume.dismiss')}
        </Button>
      </div>
    </div>
  );
}
