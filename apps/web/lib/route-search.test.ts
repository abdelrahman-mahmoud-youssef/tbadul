import { describe, expect, it } from 'vitest';
import { normalized, searchRoutes, type RouteEntry } from './route-search';

const entries: readonly RouteEntry[] = [
  { href: '/tasks', label: 'المهام', group: 'اكسب' },
  { href: '/campaigns', label: 'حملاتي', group: 'أعلن' },
  { href: '/campaigns/new', label: 'حملة جديدة', group: 'أعلن' },
  { href: '/wallet', label: 'المحفظة', group: 'المحفظة' },
  { href: '/accounts', label: 'حساباتي المرتبطة', group: 'الحسابات' },
];

const hrefs = (query: string) => searchRoutes(entries, query).map((entry) => entry.href);

describe('searchRoutes', () => {
  it('lists every route for an empty query', () => {
    expect(hrefs('  ')).toEqual(entries.map((entry) => entry.href));
  });

  it('matches a label regardless of hamza, taa marbuta and diacritics', () => {
    expect(normalized('حَمْلة جديدة')).toBe(normalized('حملة جديده'));
    expect(hrefs('حمله')).toEqual(['/campaigns/new']);
  });

  it('matches the group name as well as the label', () => {
    expect(hrefs('اعلن')).toEqual(['/campaigns', '/campaigns/new']);
  });

  it('needs every word and ranks a label that starts with the query first', () => {
    expect(hrefs('حسابات المرتبطه')).toEqual(['/accounts']);
    expect(hrefs('المحفظة')).toEqual(['/wallet']);
    expect(hrefs('مهام')).toEqual(['/tasks']);
  });

  it('answers nothing when no route matches', () => {
    expect(hrefs('سحب نقدي فوري')).toEqual([]);
  });
});
