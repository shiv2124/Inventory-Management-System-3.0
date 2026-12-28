import * as sdk from 'firebase/firestore';
import { AsyncLocalStorage } from 'node:async_hooks';
export * from 'firebase/firestore';
const scope = new AsyncLocalStorage();
const pathOf = ref => ref?.path || ref?._query?.path?.canonicalString?.() || '<query>';
function count(kind, ref, n = 1) {
  const s = scope.getStore(); if (!s) return;
  s[kind] += n;
  const key = `${kind} ${pathOf(ref)}`;
  s.paths[key] = (s.paths[key] || 0) + n;
}
export async function measure(label, fn) {
  const s = { label, reads: 0, writes: 0, deletes: 0, attempts: 0, paths: {} };
  return scope.run(s, async () => {
    try { return await fn(); }
    finally { process.stdout.write(`AUDIT ${JSON.stringify(s)}\n`); }
  });
}
function readCount(ref, snap) { count('reads', ref, Array.isArray(snap?.docs) ? Math.max(1, snap.docs.length) : 1); }
export async function getDoc(ref, ...args) { const s = await sdk.getDoc(ref, ...args); readCount(ref, s); return s; }
export async function getDocs(ref, ...args) { const s = await sdk.getDocs(ref, ...args); readCount(ref, s); return s; }
export async function setDoc(ref, ...args) { const v = await sdk.setDoc(ref, ...args); count('writes', ref); return v; }
export async function updateDoc(ref, ...args) { const v = await sdk.updateDoc(ref, ...args); count('writes', ref); return v; }
export async function deleteDoc(ref, ...args) { const v = await sdk.deleteDoc(ref, ...args); count('deletes', ref); return v; }
export function runTransaction(db, fn, ...args) {
  let final = [];
  return sdk.runTransaction(db, async tx => {
    const s = scope.getStore(); if (s) s.attempts++;
    const pending = []; final = pending;
    const proxy = new Proxy(tx, { get(target, key) {
      if (key === 'get') return async ref => { const snap = await target.get(ref); readCount(ref, snap); return snap; };
      if (['set','update','delete'].includes(key)) return (ref, ...values) => {
        pending.push([key === 'delete' ? 'deletes' : 'writes', ref]); target[key](ref, ...values); return proxy;
      };
      const value = target[key]; return typeof value === 'function' ? value.bind(target) : value;
    } });
    return fn(proxy);
  }, ...args).then(result => { for (const [kind, ref] of final) count(kind, ref); return result; });
}
