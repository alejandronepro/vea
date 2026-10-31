import { useEffect, useState } from 'react';
import type { UpdateStatus } from '../../shared/ipc';

/**
 * The updater's status, live. The update itself is never installed from here:
 * the notice only tells the operator a version is waiting, so nothing on the
 * control screen or the output changes mid-service.
 */
export function useUpdateStatus(): UpdateStatus | null {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    void window.vea.updateStatus().then(setStatus);
    return window.vea.onUpdateStatus(setStatus);
  }, []);
  return status;
}
