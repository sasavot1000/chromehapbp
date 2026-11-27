/**
 * Transient notices shown in the popup. Stored so they survive a popup close
 * (the popup is destroyed every time it loses focus).
 */

import type { Notice } from '../shared/types.ts';

const KEY = 'notices';
const MAX_NOTICES = 4;

export const pushNotice = async (notice: Omit<Notice, 'id'>): Promise<void> => {
  const stored = await chrome.storage.local.get(KEY);
  const existing = Array.isArray(stored[KEY]) ? (stored[KEY] as Notice[]) : [];
  const next: Notice[] = [
    ...existing.slice(-(MAX_NOTICES - 1)),
    { ...notice, id: Date.now() + Math.floor(Math.random() * 1000) },
  ];
  await chrome.storage.local.set({ [KEY]: next });
};

export const readNotices = async (): Promise<Notice[]> => {
  const stored = await chrome.storage.local.get(KEY);
  return Array.isArray(stored[KEY]) ? (stored[KEY] as Notice[]) : [];
};

export const clearNotices = async (): Promise<void> => {
  await chrome.storage.local.remove(KEY);
};
