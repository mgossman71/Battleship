import { lazy, Suspense } from 'react';
import { useSettings, webglAvailable } from '../store/settings';

const LiveOcean = lazy(() => import('../scene/LiveOcean'));

/** Dusk sea behind every page: a live 3D ocean when possible, a painted gradient otherwise. */
export function Backdrop({ live }: { live: boolean }) {
  const quality = useSettings((s) => s.quality);
  const enabled = live && webglAvailable && quality !== 'low';
  return (
    <div className="sea-backdrop">
      {enabled && (
        <Suspense fallback={null}>
          <LiveOcean />
        </Suspense>
      )}
      <div className="sea-scrim" />
    </div>
  );
}
