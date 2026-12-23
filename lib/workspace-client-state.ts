"use client";

export type RecentWorkspaceItem = {
  href: string;
  label: string;
  subtitle?: string;
  visitedAt: string;
};

export type SavedView = {
  id: string;
  label: string;
  href: string;
  createdAt: string;
};

const RECENT_ITEMS_KEY = "gbm.workspace.recent.v1";
const SAVED_VIEWS_PREFIX = "gbm.savedViews.";

function parseJson<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

export function readRecentWorkspaceItems() {
  if (typeof window === "undefined") return [] as RecentWorkspaceItem[];
  const raw = window.localStorage.getItem(RECENT_ITEMS_KEY);
  const items = parseJson<RecentWorkspaceItem[]>(raw, []);
  return items.filter((item) => item?.href && item?.label).slice(0, 8);
}

export function pushRecentWorkspaceItem(item: Omit<RecentWorkspaceItem, "visitedAt">) {
  if (typeof window === "undefined") return [];
  const now = new Date().toISOString();
  const existing = readRecentWorkspaceItems().filter((entry) => entry.href !== item.href);
  const next: RecentWorkspaceItem[] = [{ ...item, visitedAt: now }, ...existing].slice(0, 8);
  window.localStorage.setItem(RECENT_ITEMS_KEY, JSON.stringify(next));
  return next;
}

function storageKey(scope: string) {
  return `${SAVED_VIEWS_PREFIX}${scope}`;
}

export function readSavedViews(scope: string) {
  if (typeof window === "undefined") return [] as SavedView[];
  const raw = window.localStorage.getItem(storageKey(scope));
  const items = parseJson<SavedView[]>(raw, []);
  return items.filter((item) => item?.href && item?.label).slice(0, 8);
}

export function writeSavedViews(scope: string, items: SavedView[]) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(storageKey(scope), JSON.stringify(items.slice(0, 8)));
}

export function createSavedView(scope: string, label: string, href: string) {
  if (typeof window === "undefined") return [] as SavedView[];
  const nextItem: SavedView = {
    id: `${Date.now()}`,
    label,
    href,
    createdAt: new Date().toISOString()
  };
  const next = [nextItem, ...readSavedViews(scope).filter((item) => item.href !== href)].slice(0, 8);
  writeSavedViews(scope, next);
  return next;
}

export function removeSavedView(scope: string, id: string) {
  if (typeof window === "undefined") return [] as SavedView[];
  const next = readSavedViews(scope).filter((item) => item.id !== id);
  writeSavedViews(scope, next);
  return next;
}
