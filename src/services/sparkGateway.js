import {payloadIssue} from '../../functions/fieldPolicy.js';
import { receiptLayerUnitCostPaise } from '../../functions/purchaseCost.js';
import {loadPricingMetadata,transactionDocumentReader} from './pricingMetadata.js';
import {getDoc,getDocs,query,where,runTransaction,setDoc,updateDoc} from 'firebase/firestore';
import {tenantCollection as collection,tenantDoc as doc} from './tenantFirestore.js';
import {handleInventoryAction} from '../../functions/pricing.js';
import {handleSalesAction} from '../../functions/sales.js';
import {minimumMargin,stockEligibility} from '../../functions/pricingPolicy.js';
import {publicRecord,effectiveStamp,sparkLayerReady,sparkGuardLayerReady,guardShard,SPARK_MAX_SALE_LINES} from './sparkSchema.js';

const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'});
const deny=message=>{throw Object.assign(new Error(message),{code:'permission-denied'});};
const snapshot=(path,data)=>({id:path.split('/').at(-1),ref:{path,id:path.split('/').at(-1)},exists:data!==undefined,data:()=>data});

// A browser-side adapter, not a local backend. Every read/write is authenticated
// Firebase SDK traffic and independently authorized by firestore.rules.
export function createSparkGateway(db,getUid){
  return async function invoke(data,kind='inventory'){
    const inputIssue=payloadIssue(data);if(inputIssue)throw Object.assign(new Error(inputIssue),{code:'invalid-argument'});
    const uid=getUid();if(!uid)deny('Please sign in again.');
    if(data.action==='dispatchStatus')return {record:{status:'UNAVAILABLE'}};
    const user=await getDoc(doc(db,'users',uid));if(!user.exists())deny('Staff profile is missing.');
    const profile=user.data(),role=await getDoc(doc(db,'roles',profile.roleId));
    const permissions=role.data()?.permissions||[];
    // Match the legacy cashier prerequisites in sales.js and Firestore rules.
    const can=p=>profile.roleId==='role_admin'||permissions.includes(p)
      || (permissions.includes('pos_billing')&&['products_view','selling_price_view','mrp_view'].includes(p));
    const action=data.action,cache=new Map(),scopedCollections=new Map(),transactionReads=new WeakMap(),documents=new Map([
      [`users/${uid}`,{...profile,id:uid}],
      [`roles/${profile.roleId}`,role.exists()?{...role.data(),id:role.id}:undefined],
    ]);
    const checkoutGuards=new Map();
    const readRaw=async(path,tx)=>{
      // Never substitute a display/cache read for a transaction read.
      if(tx){if(!transactionReads.has(tx))transactionReads.set(tx,transactionDocumentReader(tx,path=>doc(db,path)));const snap=await transactionReads.get(tx)(path);return snap.exists()?{...snap.data(),id:snap.id}:undefined;}
      if(!documents.has(path))documents.set(path,getDoc(doc(db,path)).then(snap=>snap.exists()?{...snap.data(),id:snap.id}:undefined));
      return documents.get(path);
    };
    const listRaw=async(name)=>{
      if(scopedCollections.has(name))return scopedCollections.get(name);
      if(!cache.has(name)){
        let target=collection(db,name);
        if(name==='products'){const filters=[];if(!can('selling_price_view'))filters.push(where('sellingPrice','==',0));if(!can('mrp_view'))filters.push(where('mrp','==',0));if(filters.length)target=query(target,...filters);}
        cache.set(name,getDocs(target).then(snapshot=>snapshot.docs.map(s=>{const value={...s.data(),id:s.id};documents.set(`${name}/${s.id}`,value);return value;})));
      }
      return cache.get(name);
    };
    const needsStockMetadata=['availability','stock','receive','setPrice','activatePrice','approveStock','allowMargin'].includes(action)||(kind==='sales'&&['checkout','refund'].includes(action));
    if(needsStockMetadata&&action!=='availability'){
      const metadata=await loadPricingMetadata(data,path=>readRaw(path),can('margin_view')||can('margin_manage')||can('pos_billing'));
      for(const [name,rows]of Object.entries(metadata))scopedCollections.set(name,rows);
    }
    const [priceVersions,policyVersions,categories]=needsStockMetadata
      ?await Promise.all(['pricing_versions','margin_policy_versions','categories'].map(listRaw)):[[],[],[]];
    const priceVersionMap=Object.fromEntries(priceVersions.map(v=>[v.id,v.version])),policyVersionMap=Object.fromEntries(policyVersions.map(v=>[v.id,v]));
    const productFor=async id=>readRaw(`products/${id}`);
    async function layersFor(id,tx){
      const record=await readRaw(`receipt_stock/${id}`,tx);if(!record)return undefined;
      const approval=await readRaw(`stock_approvals/${id}`,tx);
      const guard=kind==='sales'&&action==='checkout'?await readRaw(`spark_sale_guards/${guardShard(id)}`,tx):null;
      const guardProduct=guard?.products?.[id];
      if(kind==='sales'&&action==='checkout')checkoutGuards.set(id,guardProduct);
      const product=await productFor(id),stamp=effectiveStamp(product||{id},categories,policyVersionMap),layers={};
      for(const [layerId,raw]of Object.entries(record.layers||{})){
        const source={...raw,sparkApproval:approval?.layers?.[layerId]};
        let unitCostPaise=null;
        if(can('products_view_cost')){const po=source.costSource==='EXISTING_STOCK_SETUP'?null:await readRaw(`purchase_orders/${source.poId}`,tx);const costs=source.costSource==='EXISTING_STOCK_SETUP'?await readRaw(`product_costs/${id}`,tx):null;unitCostPaise=receiptLayerUnitCostPaise(layerId,{...source,productId:id},po,costs?.openingCosts);}
        const approvalReady=sparkLayerReady(source,priceVersionMap[id],stamp,today())&&source.sparkApproval?.epoch===policyVersionMap.__epoch?.version;
        // Firestore validates sale allocations against spark_sale_guards. Keep
        // the POS allocator on that same source of truth so it cannot prepare a
        // write that the rules will reject.
        const guardReady=kind!=='sales'||action!=='checkout'||sparkGuardLayerReady(source.sparkApproval,layerId,guardProduct);
        layers[layerId]={...source,unitCostPaise,sparkEligible:approvalReady&&guardReady};
        if(source.sparkApproval?.exception&&can('margin_view')){
          const policies=Object.fromEntries((await listRaw('margin_policies')).map(p=>[p.id,p]));
          const rule=minimumMargin(product,categories,policies);
          const price=can('selling_price_view')?await readRaw(`retail_prices/${id}`,tx):null;
          layers[layerId].exception={pricePaise:price?.pricePaise,minimum:rule.minimum,validUntil:source.sparkApproval.validUntil};
        }
      }
      return {...record,layers};
    }
    async function read(path,tx){
      const [name,id]=path.split('/');
      if(name==='inventory_costs')return layersFor(id,tx);
      if(name==='retail_prices'&&!can('selling_price_view'))return undefined;
      if(name==='pricing_requests'&&action==='receive')return readRaw(`receipt_pricing_requests/${id}`,tx);
      if(name==='batch_stock'&&!can('mrp_view')){
        const receipt=await readRaw(`receipt_stock/${id}`,tx),groups={};
        for(const layer of Object.values(receipt?.layers||{}))groups[layer.batchId]={id:layer.batchId,expiryDate:layer.expiryDate||'',quantity:(groups[layer.batchId]?.quantity||0)+layer.quantity};
        return {id,productId:id,groups};
      }
      if(name==='batch_stock'){
        const record=await readRaw(path,tx),labels=await readRaw(`batch_labels/${id}`,tx);
        if(!record)return undefined;
        return {...record,groups:Object.fromEntries(Object.entries(record.groups||{}).map(([key,g])=>[key,{...g,...labels?.groups?.[key]}]))};
      }
      if(name==='purchase_orders'){
        const publicPO=await readRaw(`purchase_order_receiving/${id}`,tx);
        if((action==='receive'&&can('products_view_cost'))||can('products_view_cost')){
          const privatePO=await readRaw(path,tx);
          if(privatePO)return {...privatePO,...(publicPO?{status:publicPO.status,totalReceivedQty:publicPO.totalReceivedQty,items:privatePO.items.map(line=>({...line,...(publicPO.items.find(i=>i.productId===line.productId)||{})}))}:{})};
        }
        if(action==='receive'||!can('products_view_cost'))return publicPO?{...publicPO,items:publicPO.items.map(i=>({...i,unitCost:0}))}:undefined;
        const privatePO=await readRaw(path,tx);return privatePO?{...privatePO,...(publicPO?{status:publicPO.status,totalReceivedQty:publicPO.totalReceivedQty,items:privatePO.items.map(line=>({...line,...(publicPO.items.find(i=>i.productId===line.productId)||{})}))}:{})}:undefined;
      }
      if(name==='goods_receipts'){
        const receipt=await readRaw(path,tx);if(receipt&&can('mrp_view')){const prices=await readRaw(`grn_mrp/${id}`,tx);const labelsByProduct=new Map();for(const item of receipt.receivedItems||[])labelsByProduct.set(item.productId,await readRaw(`batch_labels/${item.productId}`,tx));return {...receipt,receivedItems:receipt.receivedItems.map(item=>({...item,batchAllocations:(item.batchAllocations||[]).map(group=>({...group,...(prices?.groups?.[group.batchId]||{}),...(labelsByProduct.get(item.productId)?.groups?.[group.batchId]||{})}))}))};}return receipt;
      }
      if(name==='sales'){
        const sale=await readRaw(path,tx);return sale?.productIds&&sale?.lineByProduct?{...sale,lines:sale.productIds.map(key=>sale.lineByProduct[key])}:sale;
      }
      return readRaw(path,tx);
    }
    async function list(name){
      if(name==='margin_policies'&&!can('margin_manage')&&!can('margin_view')&&!can('pos_billing'))return [];
      if(name==='retail_prices'&&!can('selling_price_view'))return [];
      const source=name==='inventory_costs'||name==='batch_stock'&&!can('mrp_view')?'receipt_stock':name==='purchase_orders'&&!can('products_view_cost')?'purchase_order_receiving':name;
      const records=await listRaw(source);
      if(['inventory_costs','purchase_orders','goods_receipts','batch_stock'].includes(name))return (await Promise.all(records.map(row=>read(`${name}/${row.id}`)))).filter(Boolean);
      return records;
    }
    const directRead=async ref=>ref.query?{docs:(await list(ref.path)).map(row=>snapshot(`${ref.path}/${row.id}`,row))}:snapshot(ref.path,await read(ref.path));
    const store={redactsPurchaseCosts:true,doc:path=>({path,id:path.split('/').at(-1),get:()=>directRead({path}),set:async(value,options)=>setDoc(doc(db,path),value,options||{})}),collection:path=>({path,query:true,get:()=>directRead({path,query:true})})};
    store.runTransaction=work=>{
      const deferredCheckoutRecords=[];
      return runTransaction(db,async native=>{
      deferredCheckoutRecords.length=0;
      const writes=[],saved=new Map();
      const get=async ref=>{
        if(ref.query){const rows=await list(ref.path);return {docs:rows.map(row=>snapshot(`${ref.path}/${row.id}`,row))};}
        const value=await read(ref.path,native);saved.set(ref.path,value);return snapshot(ref.path,value);
      };
      const queue=(mode,ref,value,options)=>{writes.push({mode,path:ref.path,value,options});};
      const result=await work({get,getAll:(...refs)=>Promise.all(refs.map(get)),create:(ref,value)=>queue('set',ref,value),set:(ref,value,options)=>queue('set',ref,value,options),update:(ref,value)=>queue('update',ref,value),delete:ref=>queue('delete',ref)});
      const priceGuards=new Map();
      for(const entry of writes.filter(w=>w.path.startsWith('retail_prices/'))){const shard=guardShard(entry.path.split('/')[1]);if(!priceGuards.has(shard))priceGuards.set(shard,(await native.get(doc(db,'spark_sale_guards',shard))).data()||{products:{}});}
      const sale=action==='checkout'?writes.find(w=>w.path.startsWith('sales/')&&w.value?.id)?.value:null;
      if(sale){
        for(const line of sale.lines||[]){
          if(line.batchAllocations.length>8)throw Object.assign(new Error(`This quantity of ${line.productName||line.productId} spans more than 8 batches. Reduce the quantity and bill the remainder separately.`),{code:'failed-precondition'});
          for(const allocation of line.batchAllocations||[]){
          const guard=checkoutGuards.get(line.productId),approval=guard?.layers?.[allocation.layerId];
          if(!guard||!approval||approval.status!=='READY'||approval.batchId!==allocation.batchId||approval.priceVersion!==guard.priceVersion||approval.epoch!==guard.epoch||Date.now()>approval.expiresAt||line.totalPaise*1000<approval.minimumSalePricePaise*line.quantityMilli){
            throw Object.assign(new Error(`Pricing approval for ${line.productName||line.productId} is out of sync with its receipt batch. Ask a pricing manager to apply the active price to stock, then retry checkout.`),{code:'failed-precondition'});
          }
        }
        }
      }
      const receipt=writes.find(w=>w.path.startsWith('goods_receipts/'));
      const refund=writes.find(w=>w.path.startsWith('sales_refunds/'));
      const operation=sale?{type:'SALE',id:sale.id}:receipt?{type:'GRN',id:receipt.path.split('/')[1]}:refund?{type:'RETURN',id:refund.path.split('/')[1]}:null;
      // All business reads finish before translating any SDK writes.
      for(const entry of writes){
        let {path,value,mode,options}=entry;const [name,id]=path.split('/');
        if(name==='purchase_orders'){
          const full={...(saved.get(path)||{}),...value},publicPO=publicRecord(full);
          // A receiving officer reads the redacted receiving projection, not the
          // private PO. Persist only that projection here: writing purchase_orders
          // would both be denied by Rules and risk replacing protected unit costs
          // with the zero values from the redacted view.
          if(action==='receive'){
            native.update(doc(db,'purchase_order_receiving',id),{
              items:publicPO.items,
              totalReceivedQty:publicPO.totalReceivedQty,
              status:publicPO.status,
              lastReceivedAt:publicPO.lastReceivedAt,
              lastInvoiceNumber:publicPO.lastInvoiceNumber,
              lastReceiptId:operation.id,
            });
            continue;
          }
          const privatePO={...full,receivingItems:publicPO.items,unitCosts:Object.fromEntries(full.items.map(i=>[i.productId,Math.round(i.unitCost*100)]))};delete privatePO.sparkEligible;
          native.set(doc(db,path),privatePO);native.set(doc(db,'purchase_order_receiving',id),publicPO);continue;
        }
        if(name==='inventory_costs'){
          const layers={};for(const [key,layer]of Object.entries(value.layers||{})){const clean={...layer};delete clean.unitCostPaise;delete clean.sparkEligible;delete clean.sparkApproval;delete clean.exception;const group=saved.get(`batch_stock/${id}`)?.groups?.[layer.batchId];clean.expiryDate=layer.expiryDate||group?.expiryDate||'';layers[key]=clean;}
          // New receipt expiry comes from the simultaneously written batch map.
          const groups=writes.find(w=>w.path===`batch_stock/${id}`)?.value.groups||{};
          for(const layer of Object.values(layers))if(groups[layer.batchId])layer.expiryDate=groups[layer.batchId].expiryDate||'';
          native.set(doc(db,'receipt_stock',id),{productId:id,layers,quantity:Object.values(layers).reduce((sum,l)=>sum+l.quantity,0),lastOperation:operation,updatedAt:value.updatedAt||new Date().toISOString()});continue;
        }
        if(name==='batch_stock'){
          const labels={},groups={};for(const [key,g]of Object.entries(value.groups||{})){labels[key]={id:g.id,expiryDate:g.expiryDate||'',mrpPaise:g.mrpPaise||0,...(g.batchNumber?{batchNumber:g.batchNumber}: {})};groups[key]={id:g.id,quantity:g.quantity};}
          if(action==='receive')native.set(doc(db,'batch_labels',id),{productId:id,groups:labels},{merge:true});
          const projection={productId:id,groups,quantity:Object.values(groups).reduce((sum,g)=>sum+g.quantity,0),lastOperation:operation,updatedAt:value.updatedAt};
          native.set(doc(db,path),projection);continue;
        }
        if(name==='product_costs'&&action==='receive')continue;
        if(name==='register_sessions'&&operation)value={...value,lastOperation:operation};
        if(name==='products'&&operation&&value.stockQuantity!==undefined)value={...value,lastStockOperation:operation};
        if(name==='pricing_requests'&&action==='receive'){native.set(doc(db,'receipt_pricing_requests',id),publicRecord(value));continue;}
        if(name==='retail_prices'){
          native.set(doc(db,'pricing_versions',id),{version:value.version,updatedAt:value.updatedAt});
          const shard=guardShard(id),old=priceGuards.get(shard),next={...old.products,[id]:{...(old.products[id]||{layers:{}}),pricePaise:value.pricePaise,priceVersion:value.version,epoch:policyVersionMap.__epoch?.version||''}};
          native.set(doc(db,'spark_sale_guards',shard),{products:next,changedProductId:id,changedLayerIds:[]});
        }
        if(name==='goods_receipts'){
          const groups={};for(const line of value.receivedItems||[])for(const group of line.batchAllocations||[]){
            const labelWrite=writes.find(w=>w.path===`batch_labels/${line.productId}`)?.value?.groups?.[group.batchId];
            const stockWrite=writes.find(w=>w.path===`batch_stock/${line.productId}`)?.value?.groups?.[group.batchId];
            const mrp=group.mrp ?? (labelWrite?.mrpPaise != null ? labelWrite.mrpPaise/100 : stockWrite?.mrpPaise != null ? stockWrite.mrpPaise/100 : undefined);
            groups[group.batchId]={...(mrp != null ? {mrp} : {}),...(group.batchNumber || labelWrite?.batchNumber ? {batchNumber:group.batchNumber || labelWrite.batchNumber} : {})};
          }
          const batchCredits=Object.fromEntries((value.receivedItems||[]).map(i=>[i.productId,i.receivedQty]));
          native.set(doc(db,'grn_mrp',id),{groups});value={...publicRecord(value),quantityByProduct:batchCredits,batchCredits};
        }
        if(name==='stock_movements')value=publicRecord(value);
        if(name==='purchase_requisitions')value=publicRecord(value);
        if(name==='sales'&&value?.lines){
          // Refunds update the bill totals, never its immutable checkout proofs.
          if(action==='checkout')for(const line of value.lines)native.set(doc(db,'sale_items',`${id}_${line.productId}`),{saleId:id,productId:line.productId,line});
          value={...value,lineByProduct:Object.fromEntries(value.lines.map(line=>[line.productId,line])),productIds:value.lines.map(line=>line.productId)};
        }
        if(name==='sales_refunds')value={...value,restockByProduct:Object.fromEntries(value.lines.filter(line=>line.restock).map(line=>[line.productId,line.quantityMilli/1000]))};
        if(name==='sale_costs'){
          const allocations={};for(const [productId,items]of Object.entries(value.allocations||{}))allocations[productId]=items.map(a=>({...publicRecord(a),poId:saved.get(`inventory_costs/${productId}`)?.layers?.[a.layerId]?.poId||'',costSource:saved.get(`inventory_costs/${productId}`)?.layers?.[a.layerId]?.costSource||'PO'}));value={allocations};
        }
        // Keep sale, all stock balances, and register cash in the same atomic
        // transaction. The audit/COGS projections are recorded after commit;
        // the receipt itself already contains its batch allocation data.
        if(action==='checkout'&&['stock_movements','sale_costs'].includes(name)){
          deferredCheckoutRecords.push({path,value,mode,options});
          continue;
        }
        if(mode==='delete')native.delete(doc(db,path));else if(mode==='update')native.update(doc(db,path),value);else native.set(doc(db,path),value,options||{});
      }
      return result;
      }).then(async result=>{
        const projectionErrors=[];
        for(const entry of deferredCheckoutRecords){
          try{
            if(entry.mode==='update')await updateDoc(doc(db,entry.path),entry.value);
            else await setDoc(doc(db,entry.path),entry.value,entry.options||{});
          }
          catch(error){projectionErrors.push(error);}
        }
        if(projectionErrors.length&&result&&typeof result==='object')return {...result,message:`${result.message||'Sale completed.'} Some audit details could not be saved; refresh and retry sync.`};
        return result;
      });
    };

    if(kind==='sales'){
      if(data.lines?.length>SPARK_MAX_SALE_LINES)throw new Error(`Spark checkout supports up to ${SPARK_MAX_SALE_LINES} different products per bill. Split this bill before payment.`);
      return handleSalesAction(store,uid,data);
    }
    if(action==='dispatchStatus')return {record:{status:'UNAVAILABLE'}};
    if(action==='allowMargin')deny('Stock below the minimum margin cannot be approved for sale.');
    if(action==='approveStock')return approveStock({db,uid,can,data,list,read,priceVersionMap,policyVersionMap,categories});
    if(action==='setPolicy'){
      if(!can('margin_manage'))deny('Manage margin policy permission is required.');
      const minimum=data.minimum===''||data.minimum==null?null:Number(data.minimum);if(minimum!==null&&(!Number.isFinite(minimum)||minimum<0||minimum>=100))throw new Error('Minimum margin must be from 0 to less than 100%.');
      if(data.scope==='store'&&(minimum===null||minimum<=0))throw new Error('Store minimum margin must be greater than 0%.');
      const version=new Date().toISOString();await runTransaction(db,async tx=>{
        if(data.scope!=='store'){const target=data.scope.startsWith('product_')?'products':'categories',id=data.scope.slice(data.scope.indexOf('_')+1);const snap=await tx.get(doc(db,target,id));if(snap.data()?.status!=='ACTIVE')throw new Error('Set a policy only on an approved active catalog record.');}
        tx.set(doc(db,'margin_policies',data.scope),{minimum,updatedBy:uid,updatedAt:version});tx.set(doc(db,'margin_policy_versions',data.scope),{version,configured:minimum!==null});
      });
      return {success:true,message:'Margin policy saved. Catalog approval and stock quantities were not changed.'};
    }
    const result=await handleInventoryAction(store,uid,data);
    if(action==='receive'&&result.success&&result.grnId&&!result.message?.includes('already recorded')){
      const productIds=[...new Set((data.receivedItems||[]).filter(line=>Number(line.receivedQty)>0).map(line=>line.productId))];
      const canPrice=['pricing_approve','products_view_cost','margin_view','mrp_view','selling_price_view'].every(can);
      const summaries=[],productNames=new Map((data.receivedItems||[]).map(line=>[line.productId,line.productName||line.name||line.productId]));
      for(const productId of productIds){
        if(!canPrice){summaries.push(`${productId}: pricing review required`);continue;}
        try{
          const receipt=await read(`receipt_stock/${productId}`);
          const layerIds=Object.entries(receipt?.layers||{}).filter(([,layer])=>layer.grnId===result.grnId&&Number(layer.quantity)>0).map(([layerId])=>layerId);
          if(!layerIds.length)continue;
          const review=await approveStock({db,uid,can,data:{action:'approveStock',productId,layerIds},list,policyVersionMap,categories});
          const quantity=layerIds.reduce((sum,key)=>sum+(Number(receipt.layers[key]?.quantity)||0),0),live=Math.max(0,quantity-(review.pendingUnits||0));
          summaries.push(review.pendingUnits?`${productNames.get(productId)}: ${live} of ${quantity} units are live; ${review.pendingUnits} remain pending.`:`${productNames.get(productId)}: all ${quantity} units are live at the active price.`);
        }catch(error){summaries.push(`${productNames.get(productId)}: pricing pending (${error.message})`);}
      }
      const accepted=Number(result.totalAcceptedQty)||Number(data.receivedItems?.reduce((sum,line)=>sum+(Number(line.receivedQty)||0),0))||0;
      result.message=`${result.grnNumber||'GRN'} recorded. ${accepted} accepted units added. ${summaries.length?summaries.join(' '):!accepted?'No stock was added.':'Received stock needs a selling price and pricing review before sale.'}`;
    }
    if(action==='stock'&&result.layers&&can('margin_view')){
      const product=await productFor(data.productId),policies=Object.fromEntries((await list('margin_policies')).map(p=>[p.id,p])),price=await read(`retail_prices/${data.productId}`),groups=await read(`batch_stock/${data.productId}`);
      result.layers=result.layers.map(layer=>{const clean={...layer};delete clean.sparkEligible;return {...layer,eligibility:stockEligibility(clean,groups?.groups?.[layer.batchId],price?.pricePaise,minimumMargin(product,categories,policies),today())};});
    }
    if(['setPrice','activatePrice'].includes(action)&&can('margin_view')&&can('products_view_cost')){try{const review=await approveStock({db,uid,can,data:{action:'approveStock',productId:data.productId},list,policyVersionMap,categories});result.message+=` ${review.message}`;}catch(error){result.message+=` Stock pricing still needs review: ${error.message}`;}}
    return result;
  };
}

async function approveStock({db,uid,can,data,list,policyVersionMap,categories}){
  if(data.action==='allowMargin'?!can('margin_exceptions'):!can('pricing_approve'))deny('Manage selling prices permission is required.');
  if(!can('products_view_cost')||!can('margin_view')||!can('mrp_view'))deny('Cost, MRP and margin visibility are required for pricing stock.');
  const id=data.productId,policies=Object.fromEntries((await list('margin_policies')).map(p=>[p.id,p]));
  const currentProduct=(await getDoc(doc(db,'products',id))).data();
  const currentRule=minimumMargin({...currentProduct,id},categories,policies);
  await setDoc(doc(db,'pricing_rule_bindings',id),{minimum:currentRule.minimum,scope:currentRule.source,version:effectiveStamp({...currentProduct,id},categories,policyVersionMap),categoryId:currentProduct.categoryId});
  const initial=(await getDoc(doc(db,'receipt_stock',id))).data();
  if(!initial)throw new Error('Receive stock before reviewing its pricing.');
  const ids=data.action==='allowMargin'?[data.layerId]:Array.isArray(data.layerIds)&&data.layerIds.length?data.layerIds.filter(key=>initial.layers[key]?.quantity>0):Object.keys(initial.layers).filter(key=>initial.layers[key].quantity>0);
  let result={success:true,message:'No received stock needs review.',pendingUnits:0};
  let pendingTotal=0;
  // Limit each approval write to stay within Firestore's rule evaluation budget.
  const approvalBatchSize=1;
  for(let start=0;start<ids.length;start+=approvalBatchSize){
    const selected=ids.slice(start,start+approvalBatchSize);
    result=await runTransaction(db,async tx=>{
      const product=(await tx.get(doc(db,'products',id))).data(),price=(await tx.get(doc(db,'retail_prices',id))).data(),batches=(await tx.get(doc(db,'batch_stock',id))).data(),labels=(await tx.get(doc(db,'batch_labels',id))).data(),record=(await tx.get(doc(db,'receipt_stock',id))).data(),oldApproval=(await tx.get(doc(db,'stock_approvals',id))).data(),guard=(await tx.get(doc(db,'spark_sale_guards',guardShard(id)))).data()||{products:{}};
      if(!price?.pricePaise||!record)throw new Error('Set the selling price and receive stock before reviewing pricing.');
      const rule=minimumMargin({...product,id},categories,policies),stamp=effectiveStamp({...product,id},categories,policyVersionMap),layers={...(oldApproval?.layers||{})};
      const openingCosts=selected.some(key=>record.layers[key]?.costSource==='EXISTING_STOCK_SETUP')?(await tx.get(doc(db,'product_costs',id))).data()?.openingCosts||{}:{};
      const costs=new Map();for(const key of selected){const layer=record.layers[key];if(!layer)throw new Error('Receipt layer is missing. Refresh the stock card.');if(layer.costSource!=='EXISTING_STOCK_SETUP'&&!costs.has(layer.poId))costs.set(layer.poId,(await tx.get(doc(db,'purchase_orders',layer.poId))).data());}
      for(const layerId of selected){
        const layer=record.layers[layerId],unitCostPaise=receiptLayerUnitCostPaise(layerId,{...layer,productId:id},costs.get(layer.poId),openingCosts),group={...batches?.groups?.[layer.batchId],...labels?.groups?.[layer.batchId]},exception=data.action==='allowMargin';
        const state=stockEligibility({unitCostPaise,...(exception?{exception:{pricePaise:price.pricePaise,minimum:rule.minimum,validUntil:today()}}:{})},group,price.pricePaise,rule,today());
        layers[layerId]=state==='READY'?{status:'READY',priceVersion:price.version,policyStamp:stamp,policyScope:rule.source,epoch:policyVersionMap.__epoch?.version||'',approvedBy:uid,batchId:layer.batchId,expiresAt:group.expiryDate?new Date(group.expiryDate+'T23:59:59+05:30').getTime():9007199254740991,...(exception?{exception:true,validUntil:today()}:{})}:{status:'PENDING',reason:state};
      }
      const pending=selected.reduce((sum,key)=>sum+(sparkLayerReady({sparkApproval:layers[key]},price.version,stamp,today())?0:Number(record.layers[key]?.quantity)||0),0);
      tx.set(doc(db,'stock_approvals',id),{productId:id,categoryId:product.categoryId,policyStamp:stamp,policyScope:rule.source,layers,changedLayerIds:selected,updatedAt:new Date().toISOString()});
      const guardedLayers={...(guard.products[id]?.layers||{})};
      for(const key of selected){if(layers[key].status!=='READY'){delete guardedLayers[key];continue;}const source=record.layers[key],cost=receiptLayerUnitCostPaise(key,{...source,productId:id},costs.get(source.poId),openingCosts);guardedLayers[key]={...layers[key],minimumSalePricePaise:layers[key].exception?price.pricePaise:Math.ceil(cost*100/(100-rule.minimum))};}
      tx.set(doc(db,'spark_sale_guards',guardShard(id)),{products:{...guard.products,[id]:{pricePaise:price.pricePaise,priceVersion:price.version,epoch:policyVersionMap.__epoch?.version||'',layers:guardedLayers}},changedProductId:id,changedLayerIds:selected});
      tx.set(doc(db,'receipt_pricing_requests',id),{productId:id,productName:product.name,status:pending?'PENDING':'APPROVED',reason:'RECEIPT_PRICING_REVIEW',updatedAt:new Date().toISOString()});
      return {success:true,pendingUnits:pending,message:pending?`${pending} units still need a pricing decision.`:'Stock pricing reviewed. Eligible batches are available for sale.'};
    });
    pendingTotal+=result.pendingUnits||0;
  }
  return {...result,pendingUnits:pendingTotal,message:pendingTotal?`${pendingTotal} units still need a pricing decision.`:'Stock pricing reviewed. Eligible batches are available for sale.'};
}
