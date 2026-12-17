/** Loads the generated opening files (`public/openings`). */
import type { Color } from '../shared/types';
import type { OpeningTree } from './types';

export interface OpeningIndexEntry {
  id: string;
  name: string;
  color: Color;
  /** A short trap line (scripts/traps-catalogue.ts), listed in its own group. */
  trap?: boolean;
  idea: string;
  lines: number;
  positions: number;
  start: string;
}

/** Small files, so plain fetches (the browser's HTTP cache handles repeats). */
async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(new URL(path, document.baseURI).href);
  if (!res.ok) throw new Error(`${path}: ${res.status}`);
  return (await res.json()) as T;
}
const trees = new Map<string, OpeningTree>();
let index: OpeningIndexEntry[] | null = null;

export async function loadIndex(): Promise<OpeningIndexEntry[]> {
  return (index ??= await getJson<OpeningIndexEntry[]>('openings/index.json'));
}

export async function loadTree(id: string): Promise<OpeningTree | null> {
  const hit = trees.get(id);
  if (hit) return hit;
  try {
    const t = await getJson<OpeningTree>(`openings/${id}.json`);
    trees.set(id, t);
    return t;
  } catch {
    return null;
  }
}
