import test from 'node:test';
import assert from 'node:assert/strict';
import { brandCategoryIds, catalogDependencyIssue } from '../src/data/catalogPolicy.js';
const categories = [
  {id:'dairy',status:'ACTIVE',parentId:null},
  {id:'snacks',status:'ACTIVE',parentId:null},
  {id:'milk',status:'ACTIVE',parentId:'dairy'},
  {id:'pending',status:'PENDING_APPROVAL',parentId:null}
];
const brands = [{id:'amul',name:'Amul',categoryId:'dairy',status:'ACTIVE'}];
test('brand requires a root category and waits for its approval', () => {
  assert.match(catalogDependencyIssue('BRAND', {}, categories, brands), /at least one/);
  assert.match(catalogDependencyIssue('BRAND', {categoryId:'milk'}, categories, brands), /root/);
  assert.match(catalogDependencyIssue('BRAND', {categoryId:'pending'}, categories, brands), /Approve/);
  assert.equal(catalogDependencyIssue('BRAND', {categoryId:'pending'}, categories, brands, false), '');
});
test('product brand must belong to the selected root category', () => {
  const product = {sku:'SKU',categoryId:'milk',departmentId:'dairy',subCategoryId:'milk',brand:'Amul',brandId:'amul'};
  assert.equal(catalogDependencyIssue('PRODUCT', product, categories, brands), '');
  assert.match(catalogDependencyIssue('PRODUCT', {...product,categoryId:'snacks',departmentId:'snacks',subCategoryId:null}, categories, brands), /belonging/);
});

test('a brand can belong to multiple root categories while legacy brands still work', () => {
  const multi = { ...brands[0], categoryIds: ['dairy', 'snacks'] };
  assert.deepEqual(brandCategoryIds(brands[0]), ['dairy']);
  assert.equal(catalogDependencyIssue('BRAND', multi, categories, brands), '');
  const product = { sku: 'SKU', categoryId: 'snacks', departmentId: 'snacks', brand: 'Amul', brandId: 'amul' };
  assert.equal(catalogDependencyIssue('PRODUCT', product, categories, [multi]), '');
  assert.match(catalogDependencyIssue('BRAND', { categoryIds: ['dairy', 'milk'] }, categories, brands), /root/);
  assert.match(catalogDependencyIssue('BRAND', { categoryIds: ['dairy', 'pending'] }, categories, brands), /Approve/);
  assert.equal(catalogDependencyIssue('BRAND', { categoryIds: ['dairy', 'pending'] }, categories, brands, false), '');
});
