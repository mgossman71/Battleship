import type { ReactNode } from 'react';
import { Crest } from '../components/icons';

/** Centered card over the live ocean, with the game's masthead. */
export function AuthFrame({ children, subtitle }: { children: ReactNode; subtitle?: string }) {
  return (
    <div className="min-h-full flex flex-col items-center justify-center px-4 py-10">
      <div className="text-center mb-8 animate-fade-up">
        <Crest size={84} className="mx-auto drop-shadow-[0_0_24px_rgba(92,255,157,0.25)]" />
        <h1 className="stencil text-5xl sm:text-6xl text-ink mt-4 tracking-[0.22em] drop-shadow-[0_3px_0_rgba(0,0,0,0.6)]">Iron Tide</h1>
        <div className="text-brass-light/90 uppercase tracking-[0.4em] text-[13px] mt-2">Pacific Naval Command · 1943</div>
        {subtitle && <div className="teletype text-ink2 mt-4">{subtitle}</div>}
      </div>
      <div className="panel w-full max-w-[420px] p-6 sm:p-7 animate-pop-in">
        {children}
        <div className="panel-bolts" />
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label block mb-1.5">{label}</span>
      {children}
    </label>
  );
}

export function FormError({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-[4px] border border-signal/40 bg-signal/10 px-3 py-2 text-[15px] text-signal">{error}</div>;
}
