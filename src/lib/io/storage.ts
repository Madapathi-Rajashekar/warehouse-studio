import type { Project } from '../model/types';

/**
 * Browser-local persistence. Kept behind this small interface so a backend
 * (REST / CRDT collaboration) can replace it without touching the UI.
 */
const INDEX = 'wplan:index';
const CUR = 'wplan:current';
const key = (id: string) => `wplan:project:${id}`;
const verKey = (id: string) => `wplan:versions:${id}`;

export interface ProjectMeta { id: string; name: string; updatedAt: string }
export interface VersionMeta { id: string; label: string; savedAt: string }

function safe<T>(fn: () => T, fallback: T): T {
  try { return fn(); } catch { return fallback; }
}

export function listProjects(): ProjectMeta[] {
  return safe(() => JSON.parse(localStorage.getItem(INDEX) ?? '[]'), []);
}

export function saveProject(p: Project) {
  safe(() => {
    localStorage.setItem(key(p.id), JSON.stringify(p));
    const idx = listProjects().filter((m) => m.id !== p.id);
    idx.unshift({ id: p.id, name: p.name, updatedAt: p.updatedAt });
    localStorage.setItem(INDEX, JSON.stringify(idx));
    localStorage.setItem(CUR, p.id);
  }, undefined);
}

export function loadProject(id: string): Project | null {
  return safe(() => JSON.parse(localStorage.getItem(key(id)) ?? 'null'), null);
}

export function deleteProject(id: string) {
  safe(() => {
    localStorage.removeItem(key(id));
    localStorage.removeItem(verKey(id));
    localStorage.setItem(INDEX, JSON.stringify(listProjects().filter((m) => m.id !== id)));
  }, undefined);
}

export function currentId(): string | null {
  return safe(() => localStorage.getItem(CUR), null);
}
export function setCurrentId(id: string) {
  safe(() => localStorage.setItem(CUR, id), undefined);
}

export function listVersions(projectId: string): (VersionMeta & { data: Project })[] {
  return safe(() => JSON.parse(localStorage.getItem(verKey(projectId)) ?? '[]'), []);
}
export function saveVersion(p: Project, label: string) {
  safe(() => {
    const v = listVersions(p.id);
    v.unshift({ id: `v${Date.now()}`, label, savedAt: new Date().toISOString(), data: p });
    localStorage.setItem(verKey(p.id), JSON.stringify(v.slice(0, 30)));
  }, undefined);
}
