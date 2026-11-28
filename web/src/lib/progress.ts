export type ProblemStatus = 'todo' | 'progress' | 'done';

export interface ProgressState {
  statuses: Record<string, ProblemStatus>;
  criteria: Record<string, number[]>;
}

const STORAGE_KEY = 'anvil:progress:v1';

export function loadProgress(): ProgressState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { statuses: {}, criteria: {} };
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    return {
      statuses: parsed.statuses ?? {},
      criteria: parsed.criteria ?? {},
    };
  } catch {
    return { statuses: {}, criteria: {} };
  }
}

export function saveProgress(state: ProgressState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function getStatus(state: ProgressState, id: string): ProblemStatus {
  return state.statuses[id] ?? 'todo';
}

export function setStatus(id: string, status: ProblemStatus): ProgressState {
  const state = loadProgress();
  if (status === 'todo') {
    delete state.statuses[id];
  } else {
    state.statuses[id] = status;
  }
  saveProgress(state);
  return state;
}

export function toggleCriterion(id: string, index: number, checked: boolean): ProgressState {
  const state = loadProgress();
  const current = new Set(state.criteria[id] ?? []);
  if (checked) {
    current.add(index);
  } else {
    current.delete(index);
  }
  if (current.size === 0) {
    delete state.criteria[id];
  } else {
    state.criteria[id] = Array.from(current).sort((a, b) => a - b);
  }
  saveProgress(state);
  return state;
}
