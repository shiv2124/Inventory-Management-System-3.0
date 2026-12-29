export const PRICING_PATH='/items/products/pricing';
export const LEGACY_PRICING_PATH='/items/pricing';

export function pricingUrl(productId,context={}) {
  const params=new URLSearchParams();
  if(productId)params.set('product',productId);
  for(const key of ['availability','batch','receipt'])if(context[key])params.set(key,context[key]);
  return PRICING_PATH+(params.size?'?'+params:'');
}

// Nested navigation belongs only to Products → Manage Pricing.
export function pricingBreadcrumb(pathname,search,products=[]) {
  if(pathname!==PRICING_PATH)return null;
  const productId=new URLSearchParams(search).get('product');
  return [{label:'Products',to:'/items/products'},
    {label:'Manage Pricing',...(productId?{to:PRICING_PATH}:{})},
    ...(productId?[{label:products.find(p=>p.id===productId)?.name||'Product details'}]:[])];
}

export function isProductPricingPath(pathname){return pathname===PRICING_PATH||pathname===LEGACY_PRICING_PATH;}
