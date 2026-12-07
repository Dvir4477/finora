import type { ButtonHTMLAttributes } from 'react';

type Kind = 'primary' | 'secondary' | 'danger' | 'ghost';
const KIND: Record<Kind, string> = {
  primary: 'bg-accent font-semibold text-on-accent hover:brightness-110',
  secondary: 'border border-line bg-card font-semibold hover:border-accent/50',
  danger: 'bg-neg font-semibold text-white hover:brightness-110',
  ghost: 'text-accent underline-offset-4 hover:underline',
};

/** Same height and shape as the rest of the app; `busy` disables it and tells screen readers. */
export function Button({ kind = 'primary', busy, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: Kind; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={rest.disabled || busy} aria-busy={busy || undefined}
      className={`inline-flex h-11 items-center justify-center gap-2 rounded-[10px] px-4 text-sm disabled:opacity-50 ${KIND[kind]} ${className}`}>
      {children}
    </button>
  );
}
