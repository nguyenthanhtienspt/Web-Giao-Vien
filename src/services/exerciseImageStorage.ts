import { ExerciseImageDeckState, ExerciseImageItem } from '../types';

const DECK_META_KEY = 'tro_ly_exercise_deck_meta_v1';
const IDB_NAME = 'tro_ly_exercise_images_idb_v1';
const IDB_STORE = 'images';

interface StoredDeckMeta {
  enabled: boolean;
  autoAdvance: boolean;
  activeIndex: number;
  items: Omit<ExerciseImageItem, 'imageUrl'>[];
}

// Fast synchronous in-memory mirror hydrated from IndexedDB
const memoryImageMap = new Map<string, string>();
let deckMetaCache: StoredDeckMeta | null = null;
let hydrated = false;
const subscribers = new Set<() => void>();

function notifySubscribers() {
  subscribers.forEach((cb) => {
    try {
      cb();
    } catch {
      // Ignore subscriber errors
    }
  });
}

function openImageDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPut(key: string, val: string): Promise<void> {
  const db = await openImageDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(val, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function idbDelete(key: string): Promise<void> {
  const db = await openImageDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function hydrateAllFromIdb(): Promise<void> {
  if (hydrated || typeof window === 'undefined') return;
  hydrated = true;
  const db = await openImageDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const store = tx.objectStore(IDB_STORE);
      const cursorReq = store.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          if (typeof cursor.key === 'string' && typeof cursor.value === 'string') {
            memoryImageMap.set(cursor.key, cursor.value);
          }
          cursor.continue();
        } else {
          resolve();
        }
      };
      cursorReq.onerror = () => resolve();
    } catch {
      resolve();
    }
  });

  notifySubscribers();
}

// Kick off hydration immediately on module load in browser
if (typeof window !== 'undefined') {
  void hydrateAllFromIdb();
}

function readDeckMeta(): StoredDeckMeta {
  if (deckMetaCache) return deckMetaCache;
  if (typeof window === 'undefined') {
    return { enabled: false, autoAdvance: false, activeIndex: 0, items: [] };
  }
  try {
    const raw = localStorage.getItem(DECK_META_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredDeckMeta>;
      deckMetaCache = {
        enabled: Boolean(parsed.enabled),
        autoAdvance: Boolean(parsed.autoAdvance),
        activeIndex: typeof parsed.activeIndex === 'number' ? Math.max(0, parsed.activeIndex) : 0,
        items: Array.isArray(parsed.items) ? parsed.items : [],
      };
      return deckMetaCache;
    }
  } catch {
    // Fallback below
  }
  deckMetaCache = { enabled: false, autoAdvance: false, activeIndex: 0, items: [] };
  return deckMetaCache;
}

function writeDeckMeta(meta: StoredDeckMeta): void {
  deckMetaCache = meta;
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DECK_META_KEY, JSON.stringify(meta));
  } catch (err) {
    console.error('Failed to save exercise deck metadata', err);
  }
}

/**
 * Compress an uploaded/pasted image File or Blob into a crisp projector-ready Data URL.
 * Fills white background so transparent PNG math/geometry figures remain 100% legible.
 */
export async function compressExerciseImage(
  blob: Blob,
  maxDimension = 1350,
  quality = 0.82
): Promise<string> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.readAsDataURL(blob);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Định dạng ảnh không hợp lệ'));
    el.src = rawDataUrl;
  });

  let width = img.naturalWidth || img.width || 800;
  let height = img.naturalHeight || img.height || 600;

  if (width > maxDimension || height > maxDimension) {
    const scale = maxDimension / Math.max(width, height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return rawDataUrl;

  // Crisp white paper backing prevents black-on-black transparent PNG diagrams
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let encoded = canvas.toDataURL('image/webp', quality);
  if (!encoded.startsWith('data:image/webp')) {
    encoded = canvas.toDataURL('image/jpeg', quality);
  }
  return encoded;
}

export const exerciseImageStorage = {
  subscribe(listener: () => void): () => void {
    subscribers.add(listener);
    void hydrateAllFromIdb();
    return () => {
      subscribers.delete(listener);
    };
  },

  /** Store an image (for either Exercise Deck or Question Bank attachment) */
  saveImageData(id: string, imageUrl: string): void {
    memoryImageMap.set(id, imageUrl);
    void idbPut(id, imageUrl);
    notifySubscribers();
  },

  removeImageData(id: string): void {
    memoryImageMap.delete(id);
    void idbDelete(id);
    notifySubscribers();
  },

  /** Resolve `[img:...]` reference (either `https://...`, `data:image/...`, or stored ID) */
  resolveImageRef(ref: string | null | undefined): string | null {
    if (!ref) return null;
    const trimmed = ref.trim();
    if (!trimmed) return null;
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('data:image/')
    ) {
      return trimmed;
    }
    return memoryImageMap.get(trimmed) || null;
  },

  getAllStoredImagesMap(): Record<string, string> {
    const out: Record<string, string> = {};
    memoryImageMap.forEach((val, key) => {
      out[key] = val;
    });
    return out;
  },

  getDeck(): ExerciseImageDeckState {
    const meta = readDeckMeta();
    const items: ExerciseImageItem[] = meta.items.map((m) => ({
      ...m,
      imageUrl: memoryImageMap.get(m.id) || '',
    }));
    const safeIndex =
      items.length > 0 ? Math.min(Math.max(0, meta.activeIndex), items.length - 1) : 0;

    return {
      enabled: meta.enabled,
      autoAdvance: meta.autoAdvance,
      activeIndex: safeIndex,
      items,
    };
  },

  saveDeck(next: ExerciseImageDeckState): void {
    const prevMeta = readDeckMeta();
    const nextIds = new Set(next.items.map((i) => i.id));

    // Clean up deleted deck images (only those prefixed with `deck_`)
    prevMeta.items.forEach((oldItem) => {
      if (!nextIds.has(oldItem.id) && oldItem.id.startsWith('deck_')) {
        memoryImageMap.delete(oldItem.id);
        void idbDelete(oldItem.id);
      }
    });

    next.items.forEach((item) => {
      if (item.imageUrl) {
        memoryImageMap.set(item.id, item.imageUrl);
        void idbPut(item.id, item.imageUrl);
      } else if (memoryImageMap.has(item.id)) {
        memoryImageMap.delete(item.id);
        void idbDelete(item.id);
      }
    });

    const safeIndex =
      next.items.length > 0
        ? Math.min(Math.max(0, next.activeIndex), next.items.length - 1)
        : 0;

    writeDeckMeta({
      enabled: next.enabled,
      autoAdvance: next.autoAdvance,
      activeIndex: safeIndex,
      items: next.items.map(({ id, caption, answer, createdAt }) => ({
        id,
        caption,
        answer,
        createdAt,
      })),
    });

    notifySubscribers();
  },
};
