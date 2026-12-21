import { onSnapshot, queryEqual } from 'firebase/firestore';
import { auth } from '../config/firebase';
import { devRequestLog } from './devRequestLog';

// Reuse identical live queries across screen transitions. A zero-delay
// teardown lets React's next effect retain a listener before it is closed.
const listeners = new Set();

export function subscribeShared(target, next, error = () => {}) {
  const uid = auth.currentUser?.uid;
  let entry = [...listeners].find(item => item.uid === uid && queryEqual(item.target, target));
  if (!entry) {
    entry = { uid, target, clients: new Set(), snapshot: null, timer: null, stop: null };
    listeners.add(entry);
    const collection = target.path?.split('/').at(-1) || target._query?.path?.canonicalString?.().split('/').at(-1) || 'query';
    entry.collection = collection;
    devRequestLog({ operation: `listen ${collection}`, phase: 'start', status: 'OPEN' });
    entry.stop = onSnapshot(target, snapshot => {
      devRequestLog({ operation: `listen ${collection}`, phase: snapshot.metadata.fromCache ? 'cache snapshot' : 'server snapshot', status: 'OK', count: snapshot.size });
      entry.snapshot = snapshot;
      for (const client of entry.clients) client.next(snapshot);
    }, failure => {
      devRequestLog({ operation: `listen ${collection}`, phase: 'error', status: String(failure.code || 'ERROR') });
      listeners.delete(entry);
      for (const client of entry.clients) client.error(failure);
    });
  }
  if (entry.timer !== null) {
    clearTimeout(entry.timer);
    entry.timer = null;
  }
  const client = { next, error };
  entry.clients.add(client);
  if (entry.snapshot) next(entry.snapshot);
  return () => {
    entry.clients.delete(client);
    if (!entry.clients.size && entry.timer === null) {
      entry.timer = setTimeout(() => {
        if (!entry.clients.size) {
          entry.stop();
          devRequestLog({ operation: `listen ${entry.collection}`, phase: 'unsubscribe', status: 'CLOSED' });
          listeners.delete(entry);
          entry.snapshot = null;
        }
      }, 0);
    }
  };
}
