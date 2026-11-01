import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUi } from '../../state/uiStore';
import { t } from '../../lib/i18n';
import { StreamControls } from './StreamPanel';

/** The name main recognises, so this is the one window the control window may open. */
export const STREAM_WINDOW_NAME = 'vea-stream';

/** Keys a clicker or the operator's hands send, which should still drive the slides from here. */
function isTyping(node: EventTarget | null): boolean {
  const el = node as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable;
}

/**
 * The Transmisión controls in a window of their own.
 *
 * The window is a blank page this one opens and renders into, not a second
 * copy of the app: the scenes, the lower thirds and the OBS link stay one set
 * of state, so the tab and the window can never disagree. Closing the window
 * puts the controls back on the tab.
 */
export function StreamWindow() {
  const open = useUi((s) => s.streamWindowOpen);
  const focus = useUi((s) => s.streamWindowFocus);
  const setOpen = useUi((s) => s.setStreamWindowOpen);
  const [host, setHost] = useState<HTMLElement | null>(null);
  const win = useRef<Window | null>(null);

  useEffect(() => {
    if (!open) return;
    const child = window.open('about:blank', STREAM_WINDOW_NAME, 'width=1040,height=760');
    if (!child) {
      setOpen(false);
      useUi.getState().toast(t('obs.window.blocked'), { tone: 'warn' });
      return;
    }
    win.current = child;
    const doc = child.document;
    doc.title = t('obs.window.title');

    // The same stylesheets, and the same attributes on <html> (theme, scale).
    for (const node of document.head.querySelectorAll('link[rel="stylesheet"], style')) {
      const copy = node.cloneNode(true) as HTMLElement;
      if (node instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = node.href;
      doc.head.appendChild(copy);
    }
    const syncRoot = () => {
      for (const attr of Array.from(document.documentElement.attributes)) {
        doc.documentElement.setAttribute(attr.name, attr.value);
      }
      doc.body.className = document.body.className;
    };
    syncRoot();
    const watchRoot = new MutationObserver(syncRoot);
    watchRoot.observe(document.documentElement, { attributes: true });

    const root = doc.createElement('div');
    root.id = 'root';
    doc.body.appendChild(root);
    setHost(root);

    // A clicker sends its keys to the window with focus; the slides still follow.
    const forward = (event: KeyboardEvent) => {
      if (isTyping(event.target)) return;
      if (event.metaKey || event.ctrlKey) return;
      const copy = new KeyboardEvent('keydown', {
        key: event.key,
        code: event.code,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        cancelable: true,
      });
      window.dispatchEvent(copy);
      if (copy.defaultPrevented) event.preventDefault();
    };
    child.addEventListener('keydown', forward);

    // Closed by its own close button: dock back.
    const closed = () => setOpen(false);
    child.addEventListener('pagehide', closed);
    const poll = setInterval(() => child.closed && closed(), 500);

    return () => {
      clearInterval(poll);
      watchRoot.disconnect();
      child.removeEventListener('pagehide', closed);
      child.removeEventListener('keydown', forward);
      setHost(null);
      win.current = null;
      if (!child.closed) child.close();
    };
  }, [open, setOpen]);

  useEffect(() => {
    if (focus) win.current?.focus();
  }, [focus]);

  if (!host) return null;
  return createPortal(
    <div className="h-full bg-ink-900">
      <StreamControls inWindow />
    </div>,
    host,
  );
}
