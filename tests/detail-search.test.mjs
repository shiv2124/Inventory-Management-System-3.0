import test from 'node:test';
import assert from 'node:assert/strict';
import { matchesDetails, productDetailValues } from '../src/utils/detailSearch.js';
import { suggestedBrandCategoryIds } from '../src/data/catalogPolicy.js';

test('search matches displayed values including GST and permitted prices', () => {
  const categories = [{ id: 'dairy', name: 'Dairy' }, { id: 'milk', name: 'Milk', parentId: 'dairy' }];
  const product = { name: 'Butter', sku: 'B12', categoryId: 'milk', gstPercent: 12, sellingPrice: 270, status: 'ACTIVE' };
  assert.equal(matchesDetails('12%', productDetailValues(product, categories)), true);
  assert.equal(matchesDetails('dairy', productDetailValues(product, categories)), true);
  assert.equal(matchesDetails('₹270', productDetailValues(product, categories, { sellingPrice: true })), true);
  assert.equal(matchesDetails('270', productDetailValues(product, categories)), false);
  assert.equal(matchesDetails('', []), true);
});

test('existing products suggest single and multiple brand categories without dropping saved links', () => {
  const categories = ['dairy', 'snacks', 'alcohol'].map(id => ({ id, status: 'ACTIVE' }));
  const products = [
    { brandId: 'a', categoryId: 'dairy' },
    { brandId: 'b', categoryId: 'dairy' }, { brandId: 'b', categoryId: 'snacks' },
    { brandId: 'c', categoryId: 'dairy' }, { brandId: 'c', categoryId: 'snacks' }, { brandId: 'c', categoryId: 'alcohol' }
  ];
  assert.deepEqual(suggestedBrandCategoryIds({ id: 'a' }, products, categories), ['dairy']);
  assert.deepEqual(suggestedBrandCategoryIds({ id: 'b' }, products, categories), ['dairy', 'snacks']);
  assert.deepEqual(suggestedBrandCategoryIds({ id: 'c', categoryId: 'alcohol' }, products, categories), ['alcohol', 'dairy', 'snacks']);
});
