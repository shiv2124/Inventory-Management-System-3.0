// Appended to the isolated Spark integration fixture by probe-capacity.mjs.
test('capacity ladder', async () => {
  const procurementOnly=process.env.CAPACITY_PROC_ONLY==='1';
  const counts=procurementOnly?[50,100,150,199,200,201]:process.env.CAPACITY_BOUNDARY==='1'?[1,2,3,4,5,6,7,8,9,10]:[10,15,20,25,30,35,40,45,50], items=[];
  await invoke('owner',{action:'setPolicy',scope:'store',minimum:8});
  for(let n=0;n<Math.max(...counts);n++){
    const id=`${['0','G','W','k'][n%4]}probe${n}`;
    await seed('products/'+id,{id,name:id,sku:id,unit:'pcs',categoryId:'root',departmentId:'root',mrp:0,sellingPrice:0,status:'ACTIVE',stockQuantity:0,incomingQty:0,stockRotation:'FEFO'});
    await seed('retail_prices/'+id,{pricePaise:4500,version:1,approvedBy:'owner',history:[]});
    await seed('pricing_versions/'+id,{version:1});
    items.push({productId:id,productName:id,sku:id,barcode:'',requestedQty:10,orderQty:10,unitCost:30});
  }
  await seed('suppliers/probe',{id:'probe',name:'Probe supplier',status:'ACTIVE',productIds:items.map(i=>i.productId)});
  let ready=0;
  for(const n of counts){
    const subset=items.slice(0,n), prId='probePR'+n;
    let stage='PR';
    const start=Date.now();
    try{
      await setDoc(doc(clients.requester.db,'purchase_requisitions',prId),{id:prId,prNumber:'PR-'+prId,status:'PENDING_APPROVAL',createdByUid:'requester',items:subset.map(({productId,productName,sku,barcode,requestedQty})=>({productId,productName,sku,barcode,requestedQty})),totalQty:n*10});
      await invoke('checker',{action:'reviewPR',prId,decision:'APPROVE'});
      stage='PO';
      const po=await invoke('buyer',{action:'createPO',operationId:'probePO'+n,order:{prId,supplierId:'probe',items:subset}});
      await invoke('checker',{action:'reviewPO',poId:po.item.id,decision:'APPROVE'});
      stage='GRN';
      await invoke('receiver',{action:'receive',operationId:'probeGRN'+n,poId:po.item.id,invoiceNumber:'PROBE'+n,invoiceDate:'2026-12-26',receivedItems:subset.map(i=>({productId:i.productId,receivedQty:10,damagedQty:0,expiryGroups:[{quantity:10,mrp:50,expiryDate:'2030-01-01'}]}))});
      console.log('CAPACITY '+JSON.stringify({n,stage:'PR-PO-GRN',result:'PASS',ms:Date.now()-start}));
      ready=Math.max(ready,n);
    }catch(e){console.log('CAPACITY '+JSON.stringify({n,stage,result:'FAIL',code:e.code||'',message:e.message,ms:Date.now()-start}));}
  }
  if(procurementOnly)return;
  if(!ready)return;
  const review=await invoke('pricer',{action:'approveStockMany',products:items.slice(0,ready).map(i=>({productId:i.productId}))});
  assert.equal(review.success,true,JSON.stringify(review.outcomes?.filter(o=>!o.success)));
  await invoke('cashier',{action:'openRegister',operationId:'probeOpen',openingPaise:0,registerName:'Probe'},'sales');
  for(const n of counts.filter(n=>n<=ready)){
    const start=Date.now();
    try{
      const result=await invoke('cashier',{action:'checkout',operationId:'probeSale'+n,lines:items.slice(0,n).map(i=>({productId:i.productId,quantity:1,expectedPricePaise:4500,unitPricePaise:4500,discountPaise:0})),payment:{cashPaise:n*4500,cashTenderedPaise:n*4500}},'sales');
      assert.equal(result.sale.lines.length,n);
      console.log('CAPACITY '+JSON.stringify({n,stage:'POS',result:'PASS',ms:Date.now()-start}));
    }catch(e){console.log('CAPACITY '+JSON.stringify({n,stage:'POS',result:'FAIL',code:e.code||'',message:e.message,ms:Date.now()-start}));}
  }
});
