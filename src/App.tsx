import React, { useEffect, useState } from 'react';
import { usePuzzleStore } from './store/usePuzzleStore';
import { useAuthStore } from './store/useAuthStore';
import { getShareSlugFromLocation } from './store/cloudSync';
import { getRoomIdFromLocation } from './store/useCoopStore';
import { SetupWizard } from './ui/SetupWizard';
import { PuzzleCanvas } from './scene/PuzzleCanvas';
import { GameHUD } from './ui/GameHUD';
import { ReferenceCard } from './ui/ReferenceCard';
import { WinModal } from './ui/WinModal';
import { AuthModal } from './ui/AuthModal';
import { ShareModal } from './ui/ShareModal';
import { SharedPuzzleLoader } from './ui/SharedPuzzleLoader';
import { CoopModal } from './ui/CoopModal';
import { CoopRoomLoader } from './ui/CoopRoomLoader';

export const App: React.FC = () => {
  const view = usePuzzleStore((s) => s.view);
  const initAuth = useAuthStore((s) => s.initAuth);
  const [incomingShareSlug, setIncomingShareSlug] = useState<string | null>(() =>
    getShareSlugFromLocation()
  );
  const [incomingRoomId, setIncomingRoomId] = useState<string | null>(() =>
    getRoomIdFromLocation()
  );

  useEffect(() => {
    return initAuth();
  }, [initAuth]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-stone-950">
      {incomingRoomId ? (
        <CoopRoomLoader
          roomId={incomingRoomId}
          onDismiss={() => setIncomingRoomId(null)}
        />
      ) : incomingShareSlug ? (
        <SharedPuzzleLoader
          shareSlug={incomingShareSlug}
          onDismiss={() => setIncomingShareSlug(null)}
        />
      ) : view === 'home' ? (
        <SetupWizard />
      ) : (
        <>
          <PuzzleCanvas />
          <GameHUD />
          <ReferenceCard />
          <WinModal />
        </>
      )}

      <AuthModal />
      <ShareModal />
      <CoopModal />
    </div>
  );
};

export default App;
