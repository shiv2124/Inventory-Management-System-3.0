import test from 'node:test';
import assert from 'node:assert/strict';
import { installBareAltGuard } from './usePreventBareAltMenu.js';

function key(target, type, value, extra = {}) {
  const event = new Event(type, { cancelable: true });
  Object.assign(event, { key: value, location: 1, ...extra });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

test('bare Alt is cancelled on both edges and the guard can be removed', () => {
  const target = new EventTarget();
  const remove = installBareAltGuard(target);
  assert.equal(key(target, 'keydown', 'Alt'), true);
  assert.equal(key(target, 'keyup', 'Alt'), true);
  remove();
  assert.equal(key(target, 'keydown', 'Alt'), false);
});

test('Alt chords, right Alt and focus loss retain their normal behavior', () => {
  const target = new EventTarget();
  const remove = installBareAltGuard(target);
  key(target, 'keydown', 'Alt');
  assert.equal(key(target, 'keydown', 'ArrowLeft', { altKey: true }), false);
  assert.equal(key(target, 'keyup', 'Alt'), false);
  assert.equal(key(target, 'keydown', 'Alt', { location: 2 }), false);
  assert.equal(key(target, 'keyup', 'Alt', { location: 2 }), false);
  key(target, 'keydown', 'Alt');
  target.dispatchEvent(new Event('blur'));
  assert.equal(key(target, 'keyup', 'Alt'), false);
  remove();
});
