import type { ReactNode } from 'react';

/** Label + control + optional hint. The label is tied to the control by id, for screen readers. */
export function Field({ label, id, hint, className = '', children }: { label: string; id: string; hint?: string; className?: string; children: ReactNode }) {
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-muted">{label}</label>
      {children}
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

export function Status({ msg }: { msg: { text: string; error?: boolean } | null }) {
  return <p role="status" aria-live="polite" className={`text-sm ${msg?.error ? 'text-neg' : 'text-pos'}`}>{msg?.text ?? ''}</p>;
}
