import test from 'node:test';
import assert from 'node:assert/strict';
import { validateMarginChange } from './marginValidation.js';

const categories=[{id:'food'},{id:'milk',parentId:'food'}];
const products=[{id:'a',name:'Milk',status:'ACTIVE',categoryId:'milk',departmentId:'food',stockQuantity:5},
  {id:'b',name:'Override',status:'ACTIVE',categoryId:'milk',departmentId:'food',stockQuantity:5}];
const policies={store:{minimum:10},product_b:{minimum:5}};
const docs={'products/a':products[0],'margin_policies/store':policies.store,'margin_policies/product_b':policies.product_b,
  'receipt_stock/a':{layers:{l:{quantity:5,damagedQuantity:1,costSource:'EXISTING_STOCK_SETUP'}}},
  'retail_prices/a':{pricePaise:10000},'product_costs/a':{openingCosts:{l:{unitCostPaise:8000}}}};
const run=(minimum,changes={})=>validateMarginChange({scope:'store',minimum,products,categories,policies,
  read:async path=>docs[path],can:()=>true,today:'2026-12-25',...changes});
test('store policy checks only inheriting products and rejects insufficient margin',async()=>{
  assert.deepEqual(await run(15),['a']);
  await assert.rejects(run(25),/Milk.*below/);
  await assert.rejects(run(15,{can:()=>false}),/pricing approver/);
});
test('expired or fully damaged stock does not block a policy change',async()=>{
  const read=async path=>path==='receipt_stock/a'?{layers:{l:{quantity:5,damagedQuantity:5}}}:docs[path];
  assert.deepEqual(await run(99,{read}),['a']);
});
