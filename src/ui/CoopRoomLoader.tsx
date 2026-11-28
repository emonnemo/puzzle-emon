import React, { useState } from 'react';
import { Users, ArrowLeft, Play, AlertCircle, Sparkles } from 'lucide-react';
import { clearRoomIdFromUrl, useCoopStore } from '../store/useCoopStore';

interface CoopRoomLoaderProps {
  roomId: string;
  onDismiss: () => void;
}

export const CoopRoomLoader: React.FC<CoopRoomLoaderProps> = ({ roomId, onDismiss }) => {
  const { displayName, setDisplayName, joinRoom } = useCoopStore();
  const [nameInput, setNameInput] = useState(displayName);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setError(null);
    try {
      const cleanName = nameInput.trim() || 'Guest';
      setDisplayName(cleanName);
      await joinRoom(roomId, cleanName);
      onDismiss();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to join co-op room.');
      setJoining(false);
    }
  };

  const handleBack = () => {
    clearRoomIdFromUrl();
    onDismiss();
  };

  return (
    <div className="w-full h-full flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,_#172924_0%,_#111312_55%,_#0c0a09_100%)] text-stone-100">
      <div className="w-full max-w-md rounded-3xl bg-stone-900/92 border border-emerald-500/35 p-6 sm:p-7 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 flex items-center justify-center shadow-lg shadow-emerald-950/50">
              <Users className="w-5 h-5 text-stone-950" />
            </div>
            <div>
              <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Co-op Table Invite
              </div>
              <div className="text-sm font-bold text-stone-100">Room #{roomId}</div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-stone-800 hover:bg-stone-700 text-xs font-medium text-stone-300 transition cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Studio
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleJoin} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-400 mb-1.5">
              Choose Your Display Name
            </label>
            <input
              type="text"
              required
              maxLength={24}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder="Cozy Fox"
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-emerald-400"
            />
          </div>

          <div className="rounded-2xl bg-stone-950/65 border border-stone-800 p-3.5 text-xs text-stone-400 flex items-start gap-2.5">
            <Sparkles className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            <span>
              You&apos;ll join the live 3D wooden table with the exact puzzle photo, pieces, and
              connected clusters already in progress.
            </span>
          </div>

          <button
            type="submit"
            disabled={joining}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/40 transition cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            {joining ? 'Joining Table...' : 'Join Co-op Table'}
          </button>
        </form>
      </div>
    </div>
  );
};
