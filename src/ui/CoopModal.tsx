import React, { useEffect, useState } from 'react';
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
  LogIn,
  Hash,
} from 'lucide-react';
import { buildRoomUrl, useCoopStore } from '../store/useCoopStore';
import { snapshotLiveClusters, usePuzzleStore } from '../store/usePuzzleStore';

/**
 * Extracts a clean room code whether the user typed `abcd-1234`, `#abcd-1234`,
 * or pasted a full invite URL like `https://example.com/room/abcd-1234`.
 */
function parseRoomCodeInput(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const urlMatch = trimmed.match(/\/room\/([^/?#]+)/i);
  if (urlMatch?.[1]) return decodeURIComponent(urlMatch[1]).trim();
  const queryMatch = trimmed.match(/[?&]room=([^&#]+)/i);
  if (queryMatch?.[1]) return decodeURIComponent(queryMatch[1]).trim();
  return trimmed.replace(/^#/, '').trim();
}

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
    joinRoom,
    leaveRoom,
  } = useCoopStore();

  const { config, imageBlob, clusters, elapsedSeconds, view } = usePuzzleStore();
  const canHost = view === 'playing' && Boolean(config && imageBlob);

  const [tab, setTab] = useState<'host' | 'join'>(canHost ? 'host' : 'join');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    if (coopModalOpen) {
      setTab(canHost ? 'host' : 'join');
      setLocalError(null);
    }
  }, [coopModalOpen, canHost]);

  if (!coopModalOpen) return null;

  const inviteUrl = roomId ? buildRoomUrl(roomId) : null;

  const handleStartRoom = async () => {
    if (!config || !imageBlob) return;
    setBusy(true);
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
      setBusy(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedCode = parseRoomCodeInput(roomCodeInput);
    if (!parsedCode) {
      setLocalError('Please enter a room code or paste an invite link.');
      return;
    }
    setBusy(true);
    setLocalError(null);
    try {
      await joinRoom(parsedCode, displayName.trim() || 'Guest');
      setRoomCodeInput('');
      closeCoopModal();
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to join co-op room.');
    } finally {
      setBusy(false);
    }
  };

  const copyText = async (text: string, which: 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'link') {
        setCopiedLink(true);
        window.setTimeout(() => setCopiedLink(false), 2000);
      } else {
        setCopiedCode(true);
        window.setTimeout(() => setCopiedCode(false), 2000);
      }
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
              {status === 'connected'
                ? 'Live puzzle table active with teammates'
                : canHost
                ? 'Host this table or join a friend by room code'
                : 'Enter a room code to join a friend’s live 3D table'}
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
            {/* Live Room Code & Invite Link */}
            <div className="rounded-2xl bg-stone-950/80 border border-emerald-500/35 p-3.5 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
                  <Radio className="w-3.5 h-3.5 animate-pulse" />
                  Live Room
                </span>
                <button
                  type="button"
                  onClick={() => void copyText(roomId, 'code')}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-200 font-mono font-bold text-xs transition cursor-pointer"
                  title="Copy room code"
                >
                  <Hash className="w-3 h-3" />
                  {roomId}
                  {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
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
                  onClick={() => void copyText(inviteUrl, 'link')}
                  className="px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-stone-950 font-semibold text-xs flex items-center gap-1.5 transition cursor-pointer shrink-0"
                >
                  {copiedLink ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedLink ? 'Copied!' : 'Copy Link'}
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
            {/* Switch between Host & Join when already in a puzzle */}
            {canHost && (
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-stone-950/80 border border-stone-800 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setTab('host');
                    setLocalError(null);
                  }}
                  className={`py-1.5 rounded-lg font-medium transition cursor-pointer ${
                    tab === 'host'
                      ? 'bg-emerald-500 text-stone-950 font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Host This Table
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('join');
                    setLocalError(null);
                  }}
                  className={`py-1.5 rounded-lg font-medium transition cursor-pointer ${
                    tab === 'join'
                      ? 'bg-emerald-500 text-stone-950 font-semibold'
                      : 'text-stone-400 hover:text-stone-200'
                  }`}
                >
                  Join by Code
                </button>
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-stone-400 mb-1.5">
                Your Display Name
              </label>
              <input
                type="text"
                maxLength={24}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Cozy Fox"
                className="w-full px-3.5 py-2.5 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm text-stone-100 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {tab === 'join' || !canHost ? (
              <form onSubmit={handleJoinRoom} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-stone-400 mb-1.5">
                    Room Code or Invite Link
                  </label>
                  <div className="relative">
                    <Hash className="w-4 h-4 text-stone-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      autoFocus
                      value={roomCodeInput}
                      onChange={(e) => setRoomCodeInput(e.target.value)}
                      placeholder="e.g. a4f9-7k2x"
                      className="w-full pl-9 pr-3.5 py-2.5 rounded-xl bg-stone-950/80 border border-stone-700/80 text-sm font-mono text-stone-100 focus:outline-none focus:border-emerald-400"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy || !roomCodeInput.trim()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {busy ? 'Joining Table...' : 'Join Co-op Table'}
                </button>
              </form>
            ) : (
              <>
                <div className="rounded-2xl bg-stone-950/60 border border-stone-800 p-3.5 text-xs text-stone-400 space-y-1.5">
                  <p>• Share your room code or invite link so friends can jump right in.</p>
                  <p>• Piece locks prevent two players from grabbing the same piece.</p>
                  <p>• Snaps, clusters, and pings synchronize live for everyone.</p>
                </div>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleStartRoom()}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 disabled:opacity-50 text-stone-950 font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-emerald-950/50 transition cursor-pointer"
                >
                  <Users className="w-4 h-4" />
                  {busy ? 'Opening Co-op Table...' : 'Start Live Co-op Room'}
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
