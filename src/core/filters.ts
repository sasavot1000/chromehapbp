/**
 * Include / exclude filters for subscription imports.
 *
 * Terms are whitespace separated; `!term` negates. Matching is a plain
 * case-insensitive substring check on the server name — no regex, so a
 * hostile subscription or a typo cannot create ReDoS.
 */

import type { StoredServer, SubscriptionFilter } from '../shared/types.ts';

export interface FilterResult {
  servers: StoredServer[];
  kept: number;
  dropped: number;
}

const terms = (raw: string): string[] =>
  raw
    .slice(0, 500)
    .split(/[\s,]+/)
    .map((t) => t.trim().toLowerCase())
    .filter((t) => t.length > 0)
    .slice(0, 32);

export const applyFilters = (servers: StoredServer[], filters: SubscriptionFilter[]): FilterResult => {
  const include: string[] = [];
  const exclude: string[] = [];

  for (const filter of filters) {
    for (const term of terms(filter.include ?? '')) include.push(term);
    for (const term of terms(filter.exclude ?? '')) {
      if (term.startsWith('!')) exclude.push(term.slice(1));
      else exclude.push(term);
    }
  }

  const matchesAny = (haystack: string, needles: string[]): boolean =>
    needles.some((needle) => haystack.includes(needle));

  const kept = servers.filter((server): server is StoredServer => {
    const haystack = server.name.toLowerCase();
    if (exclude.length && matchesAny(haystack, exclude)) return false;
    if (include.length && !matchesAny(haystack, include)) return false;
    return true;
  });

  return { servers: kept, kept: kept.length, dropped: servers.length - kept.length };
};

export const filtersAreEmpty = (filters: SubscriptionFilter[]): boolean =>
  filters.every((f) => !f.include?.trim() && !f.exclude?.trim());
