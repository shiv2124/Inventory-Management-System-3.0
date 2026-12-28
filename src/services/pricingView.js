import {projectStockDetails} from './liveInventory.js';
import {stockEligibility,minimumMargin,marginPercent} from '../../functions/pricingPolicy.js';
import {effectiveStamp,sparkLayerReady} from './sparkSchema.js';

export const PRICING_ACCESS=['pricing_view','pricing_approve','margin_manage','margin_view','margin_exceptions'];
export const canViewPricing=can=>PRICING_ACCESS.some(can);
export const pricingAttentionCount=products=>products.filter(p=>p.pricingPendingQuantity>0).length;

export function pricingSearchText(product,view,categories,can) {
  const category=categories.find(c=>c.id===product.categoryId);
  const root=categories.find(c=>c.id===(product.departmentId||category?.parentId));
  return [product.name,product.sku,product.barcode,product.brand,product.unit,product.description,category?.name,root?.name,categories.find(c=>c.id===product.subCategoryId)?.name,
    ...(view?.layers.flatMap(l=>[l.supplierName,l.invoiceNumber,l.grnNumber,l.grnId,l.poNumber,l.poId])||[]),
    ...(can('selling_price_view')&&view?.price?[view.price/100]:[]),
    ...(can('mrp_view')?view?.groups.map(g=>g.mrpPaise!=null?g.mrpPaise/100:'')||[]:[]),
    ...(can('products_view_cost')?view?.layers.map(l=>l.unitCostPaise!=null?l.unitCostPaise/100:'')||[]:[]),
  ].filter(v=>v!=null).join(' ').toLowerCase();
}
export const ISSUE_LABELS={MRP_CONFLICT:'Selling price pending',LOW_MARGIN:'Below minimum margin',PRICE_MISSING:'Selling price pending',COST_MISSING:'Selling price pending',MRP_MISSING:'Selling price pending',POLICY_MISSING:'Selling price pending',AWAITING_VERIFICATION:'Selling price pending',BLOCKED:'Blocked / expired',UNALLOCATED:'Stock details incomplete',READY:'Ready'};
export const AVAILABILITY_OPTIONS=[{value:'ALL',label:'All availability'},{value:'sellable',label:'Sellable'},{value:'pending',label:'Pricing pending'},{value:'blocked',label:'Blocked / expired'},{value:'unallocated',label:'Unallocated stock'}];
export const matchesAvailability=(summary,filter)=>filter==='ALL'||Number(summary?.[filter])>0;

export function diagnoseReceipt(layer,group,price,rule,date,product) {
  if(!group||group.blocked||group.expiryDate&&group.expiryDate<date)return 'BLOCKED';
  if(product.mrpRequired!==false&&!(group.mrpPaise>0))return 'MRP_MISSING';
  return stockEligibility({unitCostPaise:layer.unitCostPaise,...(layer.exception?{exception:layer.exception}:{})},group,price,rule,date);
}

export function receiptIssues(layer,group,price,rule,date,product) {
  if(!group||group.blocked||group.expiryDate&&group.expiryDate<date)return ['BLOCKED'];
  const issues=[];
  if(!Number.isSafeInteger(layer.unitCostPaise)||layer.unitCostPaise<=0)issues.push('COST_MISSING');
  if(!(price>0))issues.push('PRICE_MISSING');
  if(product.mrpRequired!==false&&!(group.mrpPaise>0))issues.push('MRP_MISSING');
  if(price>0&&group.mrpPaise>0&&price>group.mrpPaise)issues.push('MRP_CONFLICT');
  if(rule.minimum==null)issues.push('POLICY_MISSING');
  if(stockEligibility(layer,group,price,rule,date)==='LOW_MARGIN')issues.push('LOW_MARGIN');
  // MRP can fail before the shared validator reaches its margin check.
  if(price>0&&layer.unitCostPaise>0&&rule.minimum!=null&&marginPercent(price,layer.unitCostPaise)+1e-8<rule.minimum&&!issues.includes('LOW_MARGIN')){
    const e=layer.exception,valid=e&&e.pricePaise===price&&e.minimum===rule.minimum&&(!e.validUntil||e.validUntil>=date);
    if(!valid)issues.push('LOW_MARGIN');
  }
  return issues;
}

// Shared local projection for stock details, financial review, filters and badges.
// Public receipt provenance is useful even when every financial field is hidden.
export function buildPricingView(product,categories,inputs,labels,orders,prices,policies,can,receipts=[]) {
  const base=projectStockDetails(product,categories,inputs,labels,orders,prices,policies,can);
  if(!base)return null;
  const financial=new Map(base.layers.map(l=>[l.id,l])),price=prices[product.id]?.pricePaise;
  const rule=minimumMargin(product,categories,policies),stamp=effectiveStamp(product,categories,inputs.policyVersions);
  const groups=base.groups.map(g=>({...g,expiryDate:g.expiryDate||Object.values(inputs.receipts[product.id]?.layers||{}).find(l=>l.batchId===g.id)?.expiryDate||'',sellable:0,pending:0,blockedQuantity:0}));
  const groupMap=Object.fromEntries(groups.map(g=>[g.id,g]));
  const canDiagnose=['products_view_cost','selling_price_view','mrp_view','margin_view'].every(can);
  const layers=Object.entries(inputs.receipts[product.id]?.layers||{}).map(([id,source])=>{
    const group=groupMap[source.batchId],approval=inputs.approvals[product.id]?.layers?.[id];
    const damaged=Math.min(Number(source.quantity)||0,Math.max(0,Number(source.damagedQuantity)||0));
    const blocked=!group||group.blocked||group.expiryDate&&group.expiryDate<inputs.date;
    const ready=!blocked&&sparkLayerReady({sparkApproval:approval},inputs.priceVersions[product.id]?.version,stamp,inputs.date)&&approval?.epoch===inputs.policyVersions.__epoch?.version;
    const availability=blocked||damaged===Number(source.quantity)?'blocked':ready?'sellable':'pending';
    if(group){
      group.blockedQuantity+=damaged;
      group[blocked?'blockedQuantity':ready?'sellable':'pending']+=Math.max(0,(Number(source.quantity)||0)-damaged);
    }
    const receipt=receipts.find(r=>r.id===source.grnId),order=orders.find(r=>r.id===source.poId);
    const originalQty=receipt?.receivedItems?.find(l=>l.productId===product.id)?.batchAllocations?.filter(g=>g.batchId===source.batchId).reduce((sum,g)=>sum+Number(g.quantity||0),0);
    const f=financial.get(id),unitCostPaise=f?.unitCostPaise??null;
    const exception=approval?.exception&&ready?{pricePaise:price,minimum:rule.minimum,validUntil:approval.validUntil}:null;
    const diagnostic=canDiagnose?diagnoseReceipt({unitCostPaise,exception},group,price,rule,inputs.date,product):null;
    const issue=blocked?'BLOCKED':ready?'READY':diagnostic&&diagnostic!=='READY'?diagnostic:'AWAITING_VERIFICATION';
    const details=canDiagnose?receiptIssues({unitCostPaise,exception},group,price,rule,inputs.date,product):[];
    return {...source,id,availability,issue,issues:availability==='pending'&&details.length?details:[issue],diagnostic,receivedQuantity:source.receivedQuantity??(originalQty>0?originalQty:null)??product.stockCostLayers?.[id]?.initialQuantity??null,
      grnNumber:source.grnNumber||receipt?.grnNumber||'',poNumber:source.poNumber||order?.poNumber||'',
      ...(can('products_view_cost')?{unitCostPaise}:{}),
      ...(can('margin_view')&&can('selling_price_view')&&unitCostPaise!==null?{grossMargin:marginPercent(price,unitCostPaise)}:{}),
    };
  });
  const issues=[...new Set(layers.filter(l=>l.quantity>0&&l.availability==='pending').flatMap(l=>l.issues))];
  if(!price&&can('selling_price_view')&&!issues.includes('PRICE_MISSING'))issues.push('PRICE_MISSING');
  const pending=layers.filter(l=>l.quantity>0&&l.availability==='pending');
  return {...base,groups,layers,issues,rule,price,needsAttention:base.summary.pending>0,
    oldestPending:pending.map(l=>l.receivedAt||'').filter(Boolean).sort()[0]||'',latestReceipt:layers.map(l=>l.receivedAt||'').sort().at(-1)||'',
    ready:base.summary.physical>0&&base.summary.sellable===base.summary.physical,
  };
}

export function previewPrice(view,product,candidate,date,storeMinimum) {
  const numeric=Number(candidate),price=Math.round(numeric*100);
  if(candidate===''||!Number.isFinite(numeric)||numeric<=0||!Number.isSafeInteger(price)||Math.abs(numeric*100-price)>0.00001)return {error:'Enter a positive price with up to two decimal places.'};
  if(numeric>1000000)return {error:'Selling price cannot exceed ₹10,00,000.'};
  if(!view)return {error:'Wait for stock details to load.'};
  if(storeMinimum===null)return {error:'Set the required store minimum margin in Settings before saving a selling price.'};
  const totals={sellable:0,pending:0,blocked:0,unallocated:view.summary.unallocated},rows=[];
  let mrpConflict=0,marginConflict=0,incompletePricing=0;
  for(const layer of view.layers){
    const available=Math.max(0,(Number(layer.quantity)||0)-(Number(layer.damagedQuantity)||0));
    if(!available)continue;
    const group=view.groups.find(g=>g.id===layer.batchId);
    // A changed price never inherits an exception approved for a different price.
    const issue=diagnoseReceipt(layer,group,price,view.rule,date,product);
    totals[issue==='READY'?'sellable':issue==='BLOCKED'?'blocked':'pending']+=available;
    const details=receiptIssues(layer,group,price,view.rule,date,product);
    if(details.includes('MRP_CONFLICT'))mrpConflict+=available;
    else {
      if(details.includes('LOW_MARGIN'))marginConflict+=available;
      if(details.some(key=>['COST_MISSING','MRP_MISSING','POLICY_MISSING','PRICE_MISSING'].includes(key)))incompletePricing+=available;
    }
    rows.push({...layer,previewIssue:issue,previewIssues:details.length?details:[issue],previewMargin:layer.unitCostPaise!=null?marginPercent(price,layer.unitCostPaise):null});
  }
  return {price,totals,rows,canSave:!marginConflict&&!incompletePricing&&!totals.unallocated,mrpConflict,marginConflict,incompletePricing};
}
