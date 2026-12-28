import { minimumMargin, marginPercent } from '../../functions/pricingPolicy.js';
import { marginPolicyAffectsProduct } from './marginImpact.js';
import { receiptLayerUnitCostPaise } from '../../functions/purchaseCost.js';

// Read only products whose effective policy can change, and only their stock.
export async function validateMarginChange({scope,minimum,products,categories,policies,read,can,today}) {
  const affected=products.filter(p=>marginPolicyAffectsProduct(scope,p,categories,minimumMargin(p,categories,policies).source));
  for(const candidate of affected) {
    if(!(Number(candidate.stockQuantity)>0))continue;
    const product=await read('products/'+candidate.id);
    if(!product||product.status!=='ACTIVE')continue;
    product.id=candidate.id;
    const category=categories.find(c=>c.id===product.categoryId),root=product.departmentId||category?.parentId||product.categoryId;
    const scopes=[`product_${product.id}`,...(category?.parentId?[`category_${category.id}`]:[]),`category_${root}`,'store'];
    const fresh={};
    for(const key of scopes){const policy=await read('margin_policies/'+key);if(policy)fresh[key]=policy;}
    if(!marginPolicyAffectsProduct(scope,product,categories,minimumMargin(product,categories,fresh).source))continue;
    const next=minimumMargin(product,categories,{...fresh,[scope]:{minimum}});
    const record=await read('receipt_stock/'+product.id);
    const layers=Object.entries(record?.layers||{}).filter(([,l])=>l.quantity>(l.damagedQuantity||0)&&(!l.expiryDate||l.expiryDate>=today));
    if(!layers.length)continue;
    if(!can('selling_price_view'))throw new Error('A pricing approver must verify affected stock before saving this policy.');
    const price=await read('retail_prices/'+product.id);
    if(!(price?.pricePaise>0))continue;
    if(!['pricing_approve','products_view_cost','margin_view','mrp_view'].every(can))
      throw new Error('A pricing approver must verify affected stock before saving this policy.');
    if(next.minimum==null)throw new Error('Affected stock needs an effective minimum margin.');
    for(const [key,layer] of layers){
      const order=layer.costSource==='EXISTING_STOCK_SETUP'?null:await read('purchase_orders/'+layer.poId);
      const costs=layer.costSource==='EXISTING_STOCK_SETUP'?await read('product_costs/'+product.id):null;
      const cost=receiptLayerUnitCostPaise(key,{...layer,productId:product.id},order,costs?.openingCosts);
      if(cost==null||marginPercent(price.pricePaise,cost)+1e-8<next.minimum)
        throw new Error(`Cannot save: ${product.name} has stock below the new minimum or missing cost details.`);
    }
  }
  return affected.map(p=>p.id);
}
