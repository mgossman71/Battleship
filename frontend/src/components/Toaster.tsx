import { useApp } from '../store/app';

const accent: Record<string, string> = { info: 'bg-sea-light', success: 'bg-win', error: 'bg-signal', achievement: 'bg-brass' };

export function Toaster() {
  const toasts = useApp((s) => s.toasts);
  const dismiss = useApp((s) => s.dismissToast);
  return (
    <div className="fixed top-16 inset-x-3 md:top-20 md:inset-x-auto md:right-4 z-[80] flex flex-col gap-2 md:w-[340px]">
      {toasts.map((t) => (
        <button key={t.id} onClick={() => dismiss(t.id)} className="panel text-left p-0 overflow-hidden animate-fade-up flex">
          <span className={`w-1.5 shrink-0 ${accent[t.kind]}`} />
          <div className="px-4 py-3">
            {t.kind === 'achievement' && <div className="label text-brass mb-0.5">Commendation</div>}
            <div className="font-semibold text-[16px] text-ink">{t.title}</div>
            {t.message && <div className="text-[14px] text-muted mt-0.5">{t.message}</div>}
          </div>
        </button>
      ))}
    </div>
  );
}
