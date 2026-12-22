import test from 'node:test';
import assert from 'node:assert/strict';
import { ALL_PAGES, SIDEBAR_NAV, isItemVisible } from '../src/config/pages.js';
import { SYSTEM_PERMISSIONS, LEGACY_PERMISSION_ALIASES, expandPermissions } from '../src/data/permissions.js';
import { PRICING_PATH, pricingBreadcrumb } from '../src/config/pricingNavigation.js';

test('store navigation has unique page paths and IDs', () => {
  assert.equal(new Set(ALL_PAGES.map(page => page.path)).size, ALL_PAGES.length);
  assert.equal(new Set(ALL_PAGES.map(page => page.id)).size, ALL_PAGES.length);
  for (const page of ALL_PAGES) {
    assert.ok(page.path.startsWith('/'), page.id);
    assert.ok(page.label, page.id);
    assert.ok(Array.isArray(page.anyOf), page.id);
  }
});

test('every configured permission controls visibility consistently', () => {
  const known = new Set([...SYSTEM_PERMISSIONS.map(p => p.id), ...Object.keys(LEGACY_PERMISSION_ALIASES)]);
  for (const page of ALL_PAGES) {
    assert.equal(isItemVisible(page, () => false), page.anyOf.length === 0, page.id);
    assert.equal(isItemVisible(page, () => true), true, page.id);
    for (const permission of page.anyOf) {
      // Older stored roles can retain IDs outside the current role editor.
      assert.ok(known.has(permission) || ['products_price_edit', 'grn_verify'].includes(permission), `${page.id}: ${permission}`);
      assert.equal(isItemVisible(page, id => id === permission), true, `${page.id}: ${permission}`);
    }
  }
});

test('sidebar quick actions have a destination and permission requirement', () => {
  for (const page of SIDEBAR_NAV.flatMap(item => item.children || [item])) {
    if (!page.quickAction) continue;
    assert.ok(page.path && page.quickTooltip && page.quickPerms?.length, page.id);
  }
});

test('pricing is reachable through products and preserves its context', () => {
  assert.ok(ALL_PAGES.some(page => page.path === PRICING_PATH));
  assert.equal(pricingBreadcrumb(PRICING_PATH, '?product=milk', [{ id: 'milk', name: 'Milk' }]).at(-1).label, 'Milk');
  assert.equal(pricingBreadcrumb('/sales/history', ''), null);
});

test('legacy permission bundles expand for navigation checks', () => {
  const expanded = expandPermissions(['catalog_propose']);
  assert.ok(expanded.includes('products_propose'));
  assert.ok(expanded.includes('categories_propose'));
});
