import { handleSalesAction } from './sales.js';
import { receiptLayerUnitCostPaise } from './purchaseCost.js';

// Translate the protected Spark receipt schema inside a trusted transaction.
// No browser-supplied cost, approval or stock balance is trusted.
export function handleLargeCheckout(db, uid, data) {
  const fail = message => { throw Object.assign(new Error(message), { code: 'failed-precondition' }); };
  const ref = path => ({ path, id: path.split('/').at(-1) });
  return handleSalesAction({
    storeId: db.storeId,
    doc: ref,
    collection: path => ({ path, query: true }),
    runTransaction: work => db.runTransaction(async native => {
      const cache = new Map(), writes = [];
      const raw = async path => {
        if (!cache.has(path)) cache.set(path, native.get(db.doc(path)));
        return cache.get(path);
      };
      const snapshot = (path, value) => ({ id: ref(path).id, ref: ref(path), exists: value !== undefined, data: () => value });
      // Batch trusted reads and cache their promises for the rest of the transaction.
      // Chunk size controls RPC fan-out only; it never limits bill size.
      const prefetch = async paths => {
        const missing = [...new Set(paths)].filter(path => !cache.has(path));
        for (let i = 0; i < missing.length; i += 100) {
          const chunk = missing.slice(i, i + 100);
          const pending = native.getAll(...chunk.map(path => db.doc(path)));
          chunk.forEach((path, index) => cache.set(path, pending.then(docs => docs[index])));
          await pending;
        }
      };
      const value = async path => (await raw(path)).data();
      const get = async target => {
        const path = target.path, [name, id] = path.split('/');
        if (target.query) return native.get(db.collection(path));
        if (name === 'batch_stock') {
          const [stock, labels] = await Promise.all([value(path), value('batch_labels/' + id)]);
          return snapshot(path, stock && { ...stock, groups: Object.fromEntries(Object.entries(stock.groups || {}).map(([key, group]) => [key, { ...group, ...labels?.groups?.[key] }])) });
        }
        if (name === 'inventory_costs') {
          const [receipt, costs] = await Promise.all([value('receipt_stock/' + id), value('product_costs/' + id)]);
          if (!receipt) return snapshot(path, undefined);
          const layers = {};
          await Promise.all(Object.entries(receipt.layers || {}).map(async ([key, layer]) => {
            const order = layer.costSource === 'EXISTING_STOCK_SETUP' || !layer.poId ? null : await value('purchase_orders/' + layer.poId);
            layers[key] = { ...layer, unitCostPaise: receiptLayerUnitCostPaise(key, { ...layer, productId: id }, order, costs?.openingCosts) };
          }));
          return snapshot(path, { ...receipt, layers });
        }
        const doc = await raw(path);
        return snapshot(path, doc.exists ? doc.data() : undefined);
      };
      const queue = (mode, target, data, options) => writes.push({ mode, path: target.path, data, options });
      const result = await work({
        get, getAll: async (...refs) => {
          const paths = refs.flatMap(target => {
            const [name, id] = target.path.split('/');
            if (name === 'batch_stock') return [target.path, 'batch_labels/' + id];
            if (name === 'inventory_costs') return ['receipt_stock/' + id, 'product_costs/' + id];
            return [target.path];
          });
          await prefetch(paths);
          return Promise.all(refs.map(get));
        },
        create: (target, data) => queue('create', target, data),
        set: (target, data, options) => queue('set', target, data, options),
        update: (target, data) => queue('update', target, data),
        delete: target => queue('delete', target)
      });
      const saleWrite = writes.find(w => w.path.startsWith('sales/'));
      if (!saleWrite && result?.saleId) return result;
      if (!saleWrite) fail('Checkout did not produce a sale.');
      const sale = saleWrite.data;
      const epoch = (await value('margin_policy_versions/__epoch'))?.version;
      const shard = id => /^[0-9A-F]/.test(id) ? '0' : /^[G-V]/.test(id) ? '1' : /^[W-Za-j]/.test(id) ? '2' : '3';
      await prefetch(sale.lines.flatMap(line => ['spark_sale_guards/' + shard(line.productId), 'pricing_versions/' + line.productId]));
      for (const line of sale.lines) {
        const [guard, version] = await Promise.all([
          value('spark_sale_guards/' + shard(line.productId)), value('pricing_versions/' + line.productId)
        ]);
        const productGuard = guard?.products?.[line.productId];
        for (const allocation of line.batchAllocations) {
          const layer = productGuard?.layers?.[allocation.layerId];
          if (!productGuard?.scopeIndexed || !layer || layer.status !== 'READY' || layer.exception || layer.batchId !== allocation.batchId ||
            layer.priceVersion !== version?.version || layer.epoch !== epoch ||
            productGuard.epoch !== epoch || !Number.isSafeInteger(layer.expiresAt) || Date.now() > layer.expiresAt ||
            !Number.isSafeInteger(layer.minimumSalePricePaise) || line.unitPricePaise < layer.minimumSalePricePaise) {
            fail('Pricing approval changed. Review the affected batch in Manage Pricing.');
          }
        }
      }
      const operation = { type: 'SALE', id: sale.id };
      for (const write of writes) {
        let { path, data: body, mode, options } = write;
        const [name, id] = path.split('/');
        if (name === 'inventory_costs') {
          const original = await value('receipt_stock/' + id);
          const layers = Object.fromEntries(Object.entries(body.layers).map(([key, layer]) => {
            const clean = { ...layer }; delete clean.unitCostPaise;
            return [key, clean];
          }));
          path = 'receipt_stock/' + id;
          body = { ...original, layers, quantity: Object.values(layers).reduce((sum, layer) => sum + layer.quantity, 0), lastOperation: operation, updatedAt: body.updatedAt };
          mode = 'set';
        } else if (name === 'batch_stock') {
          const original = await value(path);
          const groups = Object.fromEntries(Object.entries(body.groups).map(([key, group]) => [key, { id: key, quantity: group.quantity }]));
          body = { ...original, groups, quantity: Object.values(groups).reduce((sum, group) => sum + group.quantity, 0), lastOperation: operation, updatedAt: body.updatedAt };
          mode = 'set';
        } else if (name === 'products') {
          body = { ...body, lastStockOperation: operation };
        } else if (name === 'register_sessions') {
          body = { ...body, lastOperation: operation };
        } else if (name === 'sales') {
          body = { ...body, productIds: body.lines.map(line => line.productId), lineByProduct: Object.fromEntries(body.lines.map(line => [line.productId, line])) };
          for (const line of body.lines) native.create(db.doc(`sale_items/${id}_${line.productId}`), { saleId: id, productId: line.productId, line });
        } else if (name === 'stock_movements') {
          const movementId = sale.id + '_' + body.productId;
          path = 'stock_movements/' + movementId;
          body = { ...body, id: movementId };
        }
        if (mode === 'create') native.create(db.doc(path), body);
        else if (mode === 'update') native.update(db.doc(path), body);
        else if (mode === 'delete') native.delete(db.doc(path));
        else native.set(db.doc(path), body, options || {});
      }
      return result;
    })
  }, uid, data);
}
