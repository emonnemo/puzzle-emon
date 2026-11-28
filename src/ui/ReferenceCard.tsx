import React, { useRef, useState } from 'react';
import { X, GripHorizontal, Maximize2, Minimize2 } from 'lucide-react';
import { usePuzzleStore } from '../store/usePuzzleStore';

export const ReferenceCard: React.FC = () => {
  const { imageUrl, config, showReference, toggleReference } = usePuzzleStore();
  const isSmallScreen = typeof window !== 'undefined' && window.innerWidth < 640;
  const [pos, setPos] = useState(() => ({
    x: isSmallScreen ? 12 : 20,
    y: isSmallScreen ? 104 : 84,
  }));
  const [expanded, setExpanded] = useState(false);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  if (!showReference || !imageUrl || !config) return null;

  const cardWidth = isSmallScreen
    ? expanded
      ? Math.min(260, window.innerWidth - 24)
      : 145
    : expanded
    ? 340
    : 210;

  const onPointerDown = (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pos.x,
      origY: pos.y,
    };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    setPos({
      x: Math.max(8, Math.min(window.innerWidth - cardWidth - 8, dragRef.current.origX + dx)),
      y: Math.max(60, Math.min(window.innerHeight - 130, dragRef.current.origY + dy)),
    });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    dragRef.current = null;
  };

  return (
    <div
      style={{ left: pos.x, top: pos.y, width: cardWidth }}
      className="fixed z-30 rounded-2xl overflow-hidden bg-stone-950/90 backdrop-blur-md border border-stone-700/80 shadow-2xl shadow-black/60 transition-[width] duration-200 touch-none"
    >
      <div
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className="flex items-center justify-between px-2.5 sm:px-3 py-1.5 bg-stone-900/95 border-b border-stone-800 cursor-grab active:cursor-grabbing touch-none"
      >
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-300">
          <GripHorizontal className="w-3.5 h-3.5 text-stone-500" />
          <span>Ref</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              setExpanded((v) => !v);
            }}
            className="p-1.5 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
            title={expanded ? 'Compact' : 'Enlarge'}
          >
            {expanded ? <Minimize2 className="w-3 h-3" /> : <Maximize2 className="w-3 h-3" />}
          </button>
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              toggleReference();
            }}
            className="p-1.5 rounded hover:bg-stone-800 text-stone-400 hover:text-stone-200 cursor-pointer"
            title="Hide reference"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      </div>

      <div className="p-1.5 sm:p-2 bg-stone-950/70">
        <img
          src={imageUrl}
          alt={config.title}
          draggable={false}
          className="w-full h-auto rounded-lg object-contain max-h-[260px] sm:max-h-[340px]"
        />
      </div>
    </div>
  );
};
