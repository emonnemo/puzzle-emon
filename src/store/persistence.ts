import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { SavedPuzzleRecord, SavedPuzzleSummary } from '../types/puzzle';
import { computeProgressPct } from '../engine/snapLogic';

interface PuzzleDB extends DBSchema {
  puzzles: {
    key: string;
    value: SavedPuzzleRecord;
    indexes: { 'by-updated': number };
  };
}

const DB_NAME = 'puzzle-emon-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PuzzleDB>> | null = null;

function getDb(): Promise<IDBPDatabase<PuzzleDB>> {
  if (!dbPromise) {
    dbPromise = openDB<PuzzleDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('puzzles')) {
          const store = db.createObjectStore('puzzles', { keyPath: 'id' });
          store.createIndex('by-updated', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function savePuzzleLocal(record: SavedPuzzleRecord): Promise<void> {
  const db = await getDb();
  await db.put('puzzles', record);
}

export async function loadPuzzleLocal(id: string): Promise<SavedPuzzleRecord | undefined> {
  const db = await getDb();
  return db.get('puzzles', id);
}

export async function deletePuzzleLocal(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('puzzles', id);
}

export async function getAllLocalPuzzleRecords(): Promise<SavedPuzzleRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex('puzzles', 'by-updated');
}

export async function listSavedPuzzles(): Promise<SavedPuzzleSummary[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('puzzles', 'by-updated');
  return all
    .reverse()
    .map((rec) => {
      const totalPieces = rec.config.rows * rec.config.cols;
      return {
        id: rec.id,
        cloudPuzzleId: rec.config.cloudPuzzleId,
        shareSlug: rec.config.shareSlug,
        title: rec.config.title,
        aspectRatioId: rec.config.aspectRatioId,
        totalPieces,
        progressPct: rec.completed ? 100 : computeProgressPct(rec.clusters, totalPieces),
        elapsedSeconds: rec.elapsedSeconds,
        completed: rec.completed,
        thumbnailDataUrl: rec.thumbnailDataUrl,
        updatedAt: rec.updatedAt,
        syncSource: rec.config.cloudPuzzleId ? 'synced' : 'local',
      };
    });
}
