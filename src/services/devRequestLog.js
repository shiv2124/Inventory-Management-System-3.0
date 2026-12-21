import { onSnapshot as sdkOnSnapshot } from 'firebase/firestore';

// Development diagnostics only. Never send document contents, credentials or IDs.
export function devRequestLog(event) {
  if (!import.meta.env?.DEV || !import.meta.hot) return;
  import.meta.hot.send('ims:request-log', event);
}

export function tracedSnapshot(ref, ...args) {
  if (!import.meta.env?.DEV) return sdkOnSnapshot(ref, ...args);
  const options = typeof args[0] === 'object' ? args.shift() : undefined;
  const [next, error] = args;
  const path = ref?.path || ref?._query?.path?.canonicalString?.() || 'query';
  const parts = path.split('/');
  const collection = parts[0] === 'stores' ? parts[2] || 'stores' : parts[0];
  const operation = `listen ${collection}`;
  devRequestLog({ operation, phase: 'start', status: 'OPEN' });
  const handlers = [snapshot => {
    devRequestLog({ operation, phase: snapshot.metadata.fromCache ? 'cache snapshot' : 'server snapshot', status: 'OK', ...(typeof snapshot.size === 'number' ? { count: snapshot.size } : {}) });
    next(snapshot);
  }, failure => {
    devRequestLog({ operation, phase: 'error', status: String(failure.code || 'ERROR') });
    error?.(failure);
  }];
  const stop = options ? sdkOnSnapshot(ref, options, ...handlers) : sdkOnSnapshot(ref, ...handlers);
  return () => {
    stop();
    devRequestLog({ operation, phase: 'unsubscribe', status: 'CLOSED' });
  };
}

export async function traceAction(kind, action, execute) {
  if (!import.meta.env?.DEV) return execute();
  const start = performance.now();
  try {
    const result = await execute();
    devRequestLog({ operation: `${kind}.${action}`, phase: 'complete', status: result?.success === false ? 'REJECTED' : 'OK', ms: Math.round(performance.now() - start) });
    return result;
  } catch (error) {
    devRequestLog({ operation: `${kind}.${action}`, phase: 'complete', status: String(error?.code || 'ERROR'), ms: Math.round(performance.now() - start) });
    throw error;
  }
}

export async function traceFirestore(method, ref, execute) {
  if (!import.meta.env?.DEV) return execute();
  const path = ref?.path || ref?._query?.path?.canonicalString?.() || 'query';
  // Only expose the collection name, never document IDs.
  const parts = path.split('/');
  const collection = parts[0] === 'stores' ? parts[2] || 'stores' : parts[0];
  const start = performance.now();
  try {
    const result = await execute();
    devRequestLog({ operation: `${method} ${collection}`, phase: 'complete', status: 'OK', ms: Math.round(performance.now() - start), ...(typeof result?.size === 'number' ? { count: result.size } : {}) });
    return result;
  } catch (error) {
    devRequestLog({ operation: `${method} ${collection}`, phase: 'complete', status: String(error?.code || 'ERROR'), ms: Math.round(performance.now() - start) });
    throw error;
  }
}
