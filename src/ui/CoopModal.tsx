import React, { useState } from 'react';
import {
  X,
  Users,
  Copy,
  Check,
  Radio,
  LogOut,
  AlertCircle,
  Link2,
  Crown,
} from 'lucide-react';
import { buildRoomUrl, useCoopStore } from '../store/useCoopStore';
import { snapshotLiveClusters, usePuzzleStore } from '../store/usePuzzleStore';

export const CoopModal: React.FC = () => {
  const {
    coopModalOpen,
    closeCoopModal,
    status,
    roomId,
    selfPlayerId,
    hostPlayerId,
    displayName,
    setDisplayName,
    players,
    error,
    createRoomFromActivePuzzle,
    leaveRoom,
  } = useCoopStore();

  const { config, imageBlob, clusters, elapsedSeconds } = usePuzzleStore();

  const [creating, setCreating] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!coopModalOpen) return null;

  const inviteUrl = roomId ? buildRoomUrl(roomId) : null;

  const handleStartRoom = async () => {
    if (!config || !imageBlob) return;
    setCreating(true);
    setLocalError(null);
    try {
      const liveClusters = snapshotLiveClusters(clusters);
      await createRoomFromActivePuzzle({
        config,
        imageBlob,
        clusters: liveClusters,
        elapsedSeconds,
      });
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to create co-op room.');
    } finally {
      setCreating(false);
    }
  };

  const handleCopy = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const errText = localError || error;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-stone-950/75 backdrop-blur-sm">
      <div className="relative w-full max-w-md rounded-3xl bg-stone-900 border border-stone-700/80 p-6 shadow-2xl">
        <button
          type="button"
          onClick={closeCoopModal}
          className="absolute top-4 right-4 p-2 rounded-xl hover:bg-stone-800 text-stone-400 hover:text-stone-200 transition cursor-pointer"
          aria-label="Close"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center">
            <Users className="w-5 h-5 text-emerald-400" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-stone-100">Co-op Tabletop Room</h2>
            <p className="text-xs text-stone-400">
              Assemble this 3D puzzle live with friends on the same table
            </p>
          </div>
        </div>

        {errText && (
          <div className="mb-4 rounded-xl bg-red-950/60 border border-red-500/40 px-3.5 py-2.5 text-xs text-red-200 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errText}</span>
          </div>
        )}

        {status === 'connected' && roomId && inviteUrl ? (
          <div className="space-y-4">
            {/* Live status & Invite Link */}
            <div className="rounded-2xl bg-stone-950/80 border border-emerald-500/35 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  Live Room #{roomId}
                </span>
                <span className="text-stone-400">Press P to ping table</span>
              </div>
              <div className="flex items-center gap-2 p-1.5 rounded-xl bg-stone-900 border border-stone-800">
                <Link2 className="w-4 h-4 text-stone-400 ml-1 shrink-0" />
                <input
                  type="text"
                  readOnly
                  value={inviteUrl}
                  className="flex-1 bg-transparent text-xs text-stone-200 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied!' : 'Copy Invite'}
                </button>
              </div>
            </div>

            {/* Connected Players List */}
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-stone-400 mb-2">
                At the Table ({players.length})
              </div>
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {players.map((p) => (
                  <div
                    key={p.playerId}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-stone-950/60 border border-stone-800 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-3 h-3 rounded-full shrink-0"
                        style={{ backgroundColor: p.color }}
                      />
                      <span className="font-medium text-stone-100">
                        {p.name}
                        {p.playerId === selfPlayerId && (
                          <span className="text-stone-500 ml-1">(You)</span>
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-stone-400">
                      {p.heldClusterId && <span className="text-amber-300">Moving piece</span>}
                      {p.playerId === hostPlayerId && (
                        <span className="inline-flex items-center gap-1 text-amber-400">
                          <Crown className="w-3 h-3" /> Host
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                leaveRoom();
                closeCoopModal();
              }}
              className="w-full py-2.5 rounded-xl bg-stone-800 hover:bg-red-950/70 hover:text-red-200 border border-stone-700 text-stone-300 text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Leave Co-op Room
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-stone-400 mb-1.5">
                Your Tabletop Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Cozy Fox"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-emerald-400"
              />
            </div>

            <div className="rounded-2xl bg-stone-950/60 border border-stone-800 p-3.5 text-xs text-stone-400 space-y-1.5">
              <p>• Friends see your 3D cursor, nametag, and live piece movements.</p>
              <p>• Piece locks prevent two players from colliding on the same piece.</p>
              <p>• Snaps and merges synchronize instantly for everyone.</p>
            </div>

            <button
              type="button"
              disabled={creating || !config || !imageBlob}
              onClick={() => void handleStartRoom()}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
            >
              <Users className="w-4 h-4" />
              {creating ? 'Opening Co-op Table...' : 'Start Live Co-op Room'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
