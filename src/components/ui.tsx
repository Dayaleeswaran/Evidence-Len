'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import type { Tone } from './client';

export function Badge({ tone, children, live }: { tone: Tone; children: ReactNode; live?: boolean }) {
  return (
    <span className={`badge ${tone}`}>
      {live !== undefined && <span className={`dot ${live ? 'live' : ''}`} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function EmptyState({ icon, title, children, actions }: { icon: ReactNode; title: string; children?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="empty">
      <span className="empty-icon">{icon}</span>
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {actions && <div className="actions">{actions}</div>}
    </div>
  );
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour shared by every modal surface: focus moves into the dialog when it opens,
 * Tab and Shift+Tab stay inside it, Escape closes it, and focus returns to the opener afterwards.
 */
export function useDialogFocus(onClose: () => void) {
  const ref = useRef<HTMLElement>(null);
  // Record the opener during the first render: by the time effects run, an autoFocus field inside
  // the dialog has already taken focus, so reading document.activeElement there would get the wrong element.
  const [opener] = useState(() => (typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null));
  // Keep the latest onClose in a ref so the effect below runs once per opening. If it re-ran on every
  // parent render (the workspace re-renders on each status poll), focus would jump out of the form.
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = ref.current;
    // An element with autoFocus inside the dialog has already taken focus; otherwise take the first control.
    if (dialog && !dialog.contains(document.activeElement)) dialog.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { close.current(); return; }
      if (event.key !== 'Tab' || !dialog) return;
      const items = [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      const inside = dialog.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !inside)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus?.();
    };
  }, [opener]);
  return ref;
}

/** Accessible dialog: traps focus, closes on Escape or backdrop click, and returns focus to whatever opened it. */
export function Modal({ title, icon, onClose, wide, children }: { title: string; icon?: ReactNode; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const dialog = useDialogFocus(onClose);
  return (
    <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
      <section ref={dialog} className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-labelledby="modal-title">
        <button className="icon-btn close" aria-label="Close dialog" onClick={onClose}><X size={20} /></button>
        {icon && <span className="modal-icon">{icon}</span>}
        <h2 id="modal-title">{title}</h2>
        {children}
      </section>
    </div>
  );
}

export type Toast = { id: number; kind: 'error' | 'success'; message: string };

/** Small toast queue. Errors stay until dismissed; confirmations disappear after a few seconds. */
export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const dismiss = useCallback((id: number) => setToasts(list => list.filter(t => t.id !== id)), []);
  const push = useCallback((kind: Toast['kind'], message: string) => {
    const id = Date.now() + Math.random();
    setToasts(list => [...list.filter(t => t.message !== message), { id, kind, message }].slice(-4));
    if (kind === 'success') setTimeout(() => dismiss(id), 3500);
  }, [dismiss]);
  return { toasts, push, dismiss };
}

export function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: number) => void }) {
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map(toast => (
        <div key={toast.id} className={`toast ${toast.kind}`} role={toast.kind === 'error' ? 'alert' : 'status'}>
          {toast.kind === 'error' ? <AlertTriangle size={18} /> : <CheckCircle2 size={18} />}
          <p>{toast.message}</p>
          <button className="icon-btn" style={{ width: 26, height: 26 }} aria-label="Dismiss message" onClick={() => dismiss(toast.id)}><X size={15} /></button>
        </div>
      ))}
    </div>
  );
}
