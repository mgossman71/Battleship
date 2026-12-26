import { lazy, Suspense, useEffect } from 'react';
import { Routes, Route, Navigate, Outlet, useNavigate, useParams, useLocation } from 'react-router-dom';
import { useAuth } from './store/auth';
import { useApp } from './store/app';
import { connectSocket, disconnectSocket, subscribeSocket, getSocket } from './lib/socket';
import { startPresenceReporting } from './lib/presence';
import { TopBar } from './components/TopBar';
import { Toaster } from './components/Toaster';
import { ChallengeModal } from './components/ChallengeModal';
import { Crest } from './components/icons';
import { Backdrop } from './components/Backdrop';
import { sfx, unlockAudio } from './audio/sfx';
import { Login, Register } from './pages/Login';
import { Setup } from './pages/Setup';
import { Join } from './pages/Join';
import { Lobby } from './pages/Lobby';
import { Ranks } from './pages/Ranks';
import { History } from './pages/History';
import { Profile } from './pages/Profile';
import { AdminUsers } from './pages/AdminUsers';
import { Lab } from './pages/Lab';
import { useState } from 'react';

const Game = lazy(() => import('./pages/Game').then((m) => ({ default: m.Game })));
const Replay = lazy(() => import('./pages/Replay').then((m) => ({ default: m.Replay })));

function SocketManager() {
  const status = useAuth((s) => s.status);
  const userId = useAuth((s) => s.user?.id);
  const bootstrap = useAuth((s) => s.bootstrap);
  const app = useApp.getState;
  const navigate = useNavigate();
  const [, force] = useState(0);

  useEffect(() => subscribeSocket(() => force((n) => n + 1)), []);

  useEffect(() => {
    if (status !== 'authed') return;
    const s = connectSocket();
    const onPresence = ({ users }: any) => app().setOnline(users);
    const onChallenge = (c: any) => { app().addIncoming(c); sfx.notify(); };
    const onCancelled = ({ id }: { id: string }) => app().removeIncoming(id);
    const onDeclined = ({ by }: { by: string }) => { app().setOutgoing(null); app().pushToast({ title: 'Challenge declined', message: `${by} declined.`, kind: 'info' }); };
    const onExpired = () => { app().setOutgoing(null); app().pushToast({ title: 'No answer', message: 'Your challenge expired.', kind: 'info' }); };
    const onStart = ({ gameId, guest, rematch }: { gameId: number; guest?: string; rematch?: boolean }) => {
      app().setOutgoing(null);
      if (guest) app().pushToast({ title: 'Your guest has arrived', message: `${guest} accepted your invitation.`, kind: 'success' });
      if (rematch) app().pushToast({ title: 'Rematch', message: 'New battle: deploy your fleet.', kind: 'info' });
      sfx.notify();
      navigate(`/game/${gameId}`);
    };
    const onAchievements = ({ achievements }: { achievements: { title: string; description: string }[] }) => {
      // Shown after the end-of-battle cinematic has had a moment.
      setTimeout(() => achievements.forEach((a) => app().pushToast({ title: a.title, message: a.description, kind: 'achievement' })), 6500);
    };
    const onSession = ({ userId: sockUser }: { userId: number }) => {
      if (userId != null && sockUser !== userId) { disconnectSocket(); bootstrap(); }
    };
    const onConnect = () => app().setConnected(true);
    const onDisconnect = () => app().setConnected(false);
    const onAccount = () => bootstrap();
    const stopPresence = startPresenceReporting(s);
    s.on('presence', onPresence);
    s.on('challenge', onChallenge);
    s.on('challenge:cancelled', onCancelled);
    s.on('challenge:declined', onDeclined);
    s.on('challenge:expired', onExpired);
    s.on('game:start', onStart);
    s.on('achievements', onAchievements);
    s.on('session', onSession);
    s.on('connect', onConnect);
    s.on('disconnect', onDisconnect);
    s.on('account:updated', onAccount);
    return () => {
      stopPresence();
      s.off('presence', onPresence);
      s.off('challenge', onChallenge);
      s.off('challenge:cancelled', onCancelled);
      s.off('challenge:declined', onDeclined);
      s.off('challenge:expired', onExpired);
      s.off('game:start', onStart);
      s.off('achievements', onAchievements);
      s.off('session', onSession);
      s.off('connect', onConnect);
      s.off('disconnect', onDisconnect);
      s.off('account:updated', onAccount);
    };
  }, [status, userId, getSocket()]);

  return null;
}

function Protected({ members }: { members?: boolean }) {
  const status = useAuth((s) => s.status);
  const user = useAuth((s) => s.user);
  const location = useLocation();
  if (status === 'loading') return <Splash />;
  if (status !== 'authed') return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (members && user?.guest) return <Navigate to="/lobby" replace />;
  return <Outlet />;
}

function Shell() {
  const location = useLocation();
  const inGame = location.pathname.startsWith('/game/');
  return (
    <div className="min-h-full flex flex-col">
      <TopBar />
      <SocketManager />
      <ChallengeModal />
      <main className={`flex-1 w-full mx-auto ${inGame ? 'max-w-[1500px] px-2 sm:px-4 pt-3 pb-6' : 'max-w-7xl px-3 sm:px-5 pt-5 sm:pt-8 pb-16'}`}>
        <Suspense fallback={<Splash />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  );
}

function GameRoute() {
  const { id } = useParams();
  return <Game key={id} />;
}

export function Splash() {
  return (
    <div className="h-[60vh] flex flex-col items-center justify-center gap-3">
      <Crest size={56} className="animate-pulse" />
      <div className="stencil text-sm text-muted">Iron Tide</div>
    </div>
  );
}

export default function App() {
  const bootstrap = useAuth((s) => s.bootstrap);
  const status = useAuth((s) => s.status);
  const location = useLocation();

  useEffect(() => {
    bootstrap();
    const unlock = () => unlockAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    return () => window.removeEventListener('pointerdown', unlock);
  }, []);

  // The live ocean backdrop runs everywhere except inside a battle (which has its own 3D scene).
  const showOcean = !location.pathname.startsWith('/game/') && !location.pathname.startsWith('/history/') && location.pathname !== '/lab';

  return (
    <>
      <Backdrop live={showOcean} />
      <div className="grain" />
      <Toaster />
      <Routes>
        <Route path="/" element={<Navigate to={status === 'authed' ? '/lobby' : '/login'} replace />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/setup" element={<Setup />} />
        <Route path="/join/:token" element={<Join />} />
        <Route element={<Protected />}>
          <Route element={<Shell />}>
            <Route path="/lobby" element={<Lobby />} />
            <Route path="/game/:id" element={<GameRoute />} />
            <Route path="/history/:id" element={<Replay />} />
            <Route element={<Protected members />}>
              <Route path="/ranks" element={<Ranks />} />
              <Route path="/history" element={<History />} />
              <Route path="/profile" element={<Profile />} />
              <Route path="/profile/:id" element={<Profile />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route path="/lab" element={<Lab />} />
            </Route>
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </>
  );
}
