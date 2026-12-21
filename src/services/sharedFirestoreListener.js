import { onSnapshot, queryEqual } from 'firebase/firestore';
import { auth } from '../config/firebase';

// Reuse identical live queries across screen transitions. A zero-delay
// teardown lets React's next effect retain a listener before it is closed.
const listeners = new Set();

export function subscribeShared(target, next, error = () => {}) {
  const uid = auth.currentUser?.uid;
  let entry = [...listeners].find(item => item.uid === uid && queryEqual(item.target, target));
  if (!entry) {
    entry = { uid, target, clients: new Set(), snapshot: null, timer: null, stop: null };
    listeners.add(entry);
    entry.stop = onSnapshot(target, snapshot => {
      entry.snapshot = snapshot;
      for (const client of entry.clients) client.next(snapshot);
    }, failure => {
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
          listeners.delete(entry);
          entry.snapshot = null;
        }
      }, 0);
    }
  };
}
