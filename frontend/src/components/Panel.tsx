import type { ReactNode } from 'react';

export function Panel({ title, icon, right, children, className = '', bodyClass = 'p-5' }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <section className={`panel ${className}`}>
      {title && (
        <div className="flex items-center gap-2 px-5 pt-4 pb-3 border-b border-line/70">
          {icon && <span className="text-brass">{icon}</span>}
          <h2 className="panel-title">{title}</h2>
          <div className="ml-auto">{right}</div>
        </div>
      )}
      <div className={bodyClass}>{children}</div>
      <div className="panel-bolts" />
    </section>
  );
}
