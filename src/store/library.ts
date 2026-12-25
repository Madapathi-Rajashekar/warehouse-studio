'use client';
import { create } from 'zustand';
import type { LibraryAsset, LibraryKey } from '@/lib/model/library';

/**
 * The user's own library: saved objects and assemblies, favourites and recently used entries.
 * It belongs to the person, not to a layout, so it is kept in browser storage beside the layouts and
 * appears in every layout opened in this browser.
 */
const LS = 'wplan:library';
const RECENT_MAX = 8;

interface Saved { assets: LibraryAsset[]; favourites: LibraryKey[]; recent: LibraryKey[] }

function load(): Saved {
  try {
    const v = JSON.parse(localStorage.getItem(LS) ?? 'null');
    if (v && Array.isArray(v.assets)) return { assets: v.assets, favourites: v.favourites ?? [], recent: v.recent ?? [] };
  } catch { /* storage blocked or corrupt: start empty */ }
  return { assets: [], favourites: [], recent: [] };
}

interface LibraryState extends Saved {
  /** False when the last write to browser storage failed, so the UI can say the library is not being kept. */
  stored: boolean;
  /** Selection waiting to be named in the “Save to library” dialog. */
  saving: boolean;
  hydrate: () => void;
  addAsset: (a: LibraryAsset) => void;
  renameAsset: (id: string, name: string) => void;
  removeAsset: (id: string) => void;
  toggleFavourite: (k: LibraryKey) => void;
  used: (k: LibraryKey) => void;
  setSaving: (saving: boolean) => void;
}

export const useLibrary = create<LibraryState>((set, get) => {
  const write = (patch: Partial<Saved>) => {
    set(patch);
    const { assets, favourites, recent } = get();
    try {
      localStorage.setItem(LS, JSON.stringify({ assets, favourites, recent }));
      set({ stored: true });
    } catch {
      set({ stored: false });
    }
  };
  return {
    assets: [], favourites: [], recent: [], stored: true, saving: false,
    hydrate: () => set(load()),
    addAsset: (a) => write({ assets: [a, ...get().assets] }),
    renameAsset: (id, name) => write({ assets: get().assets.map((a) => (a.id === id ? { ...a, name } : a)) }),
    removeAsset: (id) => {
      const k = `asset:${id}`;
      write({ assets: get().assets.filter((a) => a.id !== id), favourites: get().favourites.filter((f) => f !== k), recent: get().recent.filter((r) => r !== k) });
    },
    toggleFavourite: (k) => write({ favourites: get().favourites.includes(k) ? get().favourites.filter((f) => f !== k) : [...get().favourites, k] }),
    used: (k) => write({ recent: [k, ...get().recent.filter((r) => r !== k)].slice(0, RECENT_MAX) }),
    setSaving: (saving) => set({ saving }),
  };
});
