// Direct client transactions use a bounded Firestore Rules proof. Larger bills use trusted checkout.
export const DIRECT_RULES_LINE_BUDGET=8;
export const guardShard=id=>/^[0-9A-F]/.test(id)?'0':/^[G-V]/.test(id)?'1':/^[W-Za-j]/.test(id)?'2':'3';
const financial=new Set(['unitCost','unitCostPaise','unitCosts','receivingItems','purchasePrice','costPrice','estimatedCost','subtotal','totalAmount','totalValue','sellingPrice','pricePaise','mrp','mrpPaise','marginPercent','grossMargin','minimum','minimumMargin','exception']);
export function publicRecord(value){
  if(Array.isArray(value))return value.map(publicRecord);
  if(!value||typeof value!=='object')return value;
  return Object.fromEntries(Object.entries(value).filter(([key])=>!financial.has(key)).map(([key,v])=>[key,publicRecord(v)]));
}
export function effectiveStamp(product,categories,versions){
  const category=categories.find(c=>c.id===product.categoryId),root=product.departmentId||category?.parentId||product.categoryId;
  for(const scope of [`product_${product.id}`,...(category?.parentId?[`category_${category.id}`]:[]),`category_${root}`,'store'])if(versions[scope]?.configured)return `${scope}:${versions[scope].version}`;
  return '';
}
export function sparkLayerReady(layer,priceVersion,policyStamp,today){
  const a=layer.sparkApproval;
  return Boolean(a?.status==='READY'&&a.scopeIndexed===true&&!a.exception&&a.priceVersion===priceVersion&&a.policyStamp===policyStamp&&(!a.validUntil||a.validUntil>=today));
}
// Checkout must use the same per-receipt approval snapshot that Firestore
// validates in validAllocation. A READY stock_approvals entry alone is not
// sufficient if the sale guard is missing or stale.
export function sparkGuardLayerReady(approval,layerId,guardProduct,now=Date.now()){
  const guard=guardProduct?.layers?.[layerId];
  return Boolean(guardProduct?.scopeIndexed===true&&approval?.status==='READY'&&!approval.exception&&!guard?.exception&&guard?.status==='READY'
    &&guard.batchId===approval.batchId
    &&guard.priceVersion===guardProduct?.priceVersion
    &&guard.epoch===guardProduct?.epoch
    &&Number.isSafeInteger(guard.expiresAt)&&now<=guard.expiresAt
    &&Number.isSafeInteger(guard.minimumSalePricePaise)&&guard.minimumSalePricePaise>=0);
}
