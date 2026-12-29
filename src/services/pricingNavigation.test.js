import test from 'node:test';
import assert from 'node:assert/strict';
import {PRICING_PATH,pricingUrl,pricingBreadcrumb,isProductPricingPath} from '../config/pricingNavigation.js';
import {SIDEBAR_NAV,ALL_PAGES} from '../config/pages.js';
import {pricingSearchText,pricingAttentionCount} from './pricingView.js';

test('pricing is a guarded Products subpage rather than another sidebar entry',()=>{
 assert.equal(PRICING_PATH,'/items/products/pricing');
 assert.ok(ALL_PAGES.find(p=>p.id==='price_management'&&p.path===PRICING_PATH));
 assert.equal(SIDEBAR_NAV.flatMap(p=>p.children||[p]).some(p=>p.id==='price_management'),false);
 assert.equal(isProductPricingPath(PRICING_PATH),true);
 assert.equal(isProductPricingPath('/items/pricing'),true);
 assert.equal(isProductPricingPath('/items/categories'),false);
});
test('nested breadcrumb links return to Products and the pricing list, without affecting other pages',()=>{
 const crumbs=pricingBreadcrumb(PRICING_PATH,'?product=tea',[{id:'tea',name:'Tata Tea'}]);
 assert.deepEqual(crumbs.map(c=>c.label),['Products','Manage Pricing','Tata Tea']);
 assert.equal(crumbs[0].to,'/items/products');assert.equal(crumbs[1].to,PRICING_PATH);
 assert.equal(pricingBreadcrumb('/inventory/stock','?product=tea'),null);
 assert.equal(pricingBreadcrumb('/items/products',''),null);
 assert.deepEqual(pricingBreadcrumb(PRICING_PATH,'').map(c=>c.label),['Products','Manage Pricing']);
});
test('stock-to-pricing links preserve the affected receipt and availability context',()=>{
 const url=new URL(pricingUrl('tea',{batch:'batch-1',receipt:'receipt-1',availability:'pending'}),'https://local.invalid');
 assert.equal(url.pathname,PRICING_PATH);assert.equal(url.searchParams.get('receipt'),'receipt-1');assert.equal(url.searchParams.get('availability'),'pending');
});
test('one search covers brand, category, supplier and document details while respecting price visibility',()=>{
 const product={name:'Tata Tea',sku:'TEA-100',brand:'Tata',barcode:'1234',categoryId:'tea',departmentId:'beverages'};
 const categories=[{id:'tea',name:'Tea & Coffee',parentId:'beverages'},{id:'beverages',name:'Beverages'}];
 const view={price:5543,groups:[{mrpPaise:6789}],layers:[{supplierName:'Metro',invoiceNumber:'INV-TEST',grnNumber:'GRN-12',poNumber:'PO-40'}]};
 const text=pricingSearchText(product,view,categories,()=>true);
 for(const query of ['tata','tea-100','1234','tea & coffee','beverages','metro','inv-test','grn-12','po-40'])assert.ok(text.includes(query));
 const hidden=pricingSearchText(product,view,categories,()=>false);assert.equal(hidden.includes('55.43'),false);assert.equal(hidden.includes('67.89'),false);
});
test('pricing badges count pending products only; unallocated-only stock stays in Stock Overview',()=>{
 assert.equal(pricingAttentionCount([{pricingPendingQuantity:10,unallocatedQuantity:5},{pricingPendingQuantity:0},{unallocatedQuantity:3}]),1);
});
