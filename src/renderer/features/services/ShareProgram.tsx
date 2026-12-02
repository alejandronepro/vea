import { useMemo, useState } from 'react';
import { Check, Copy, FileDown } from 'lucide-react';
import type { Service } from '../../../shared/types';
import { programHtml, programText } from '../../domain/programExport';
import { useLibrary } from '../../state/libraryStore';
import { useSettings } from '../../state/settingsStore';
import { toast } from '../../state/uiStore';
import { Button, Dialog } from '../../ui';
import { t } from '../../lib/i18n';

/**
 * Compartir el programa: the order of service as text for the church's
 * WhatsApp group, or as a PDF for the printed bulletin. What is shown is what
 * is copied, so the operator can check it before it goes out.
 */
export function ShareProgramDialog({ service, onClose }: { service: Service; onClose(): void }) {
  const services = useLibrary((s) => s.services);
  const language = useSettings((s) => (s.settings.language === 'en' ? 'en' : 'es'));
  const text = useMemo(() => programText(service, services, language), [service, services, language]);
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  const copy = () =>
    void navigator.clipboard.writeText(text).then(
      () => setCopied(true),
      () => toast(t('programShare.copyFailed'), { tone: 'warn' }),
    );

  const pdf = async () => {
    setSaving(true);
    try {
      const result = await window.vea.programPdf(programHtml(service, services, language), service.name);
      if (result.ok) toast(t('programShare.saved'));
      else if (result.error) toast(result.error, { tone: 'warn' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open onClose={onClose} title={t('programShare.title')} width={480}>
      <div className="flex flex-col gap-3" data-share-program>
        <p className="text-small text-bone-dim">{t('programShare.hint')}</p>
        <pre
          data-share-text
          className="max-h-[46vh] overflow-y-auto whitespace-pre-wrap rounded-control border border-ink-600 bg-ink-900 px-3 py-2.5 font-sans text-base leading-relaxed text-bone"
        >
          {text}
        </pre>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button tone="outline" icon={<FileDown size={13} />} onClick={() => void pdf()} disabled={saving}>
            {t('programShare.pdf')}
          </Button>
          <Button tone="solid" icon={copied ? <Check size={13} /> : <Copy size={13} />} onClick={copy} data-autofocus>
            {copied ? t('programShare.copied') : t('programShare.copy')}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
