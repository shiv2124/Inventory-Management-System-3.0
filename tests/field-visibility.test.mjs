import test from 'node:test';
import assert from 'node:assert/strict';
import { ensureFieldVisible } from '../src/utils/fieldVisibility.js';

test('a modal field without a notice can be focused without throwing', () => {
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  const body = {};
  let scrolled = 0;
  const layer = { querySelector: () => null };
  const container = {
    parentElement: body, scrollHeight: 500, clientHeight: 200, scrollTop: 0,
    getBoundingClientRect: () => ({ top: 100, bottom: 300 }),
    querySelector: () => null,
  };
  const field = {
    isConnected: true, parentElement: container,
    closest: () => layer,
    getBoundingClientRect: () => ({ top: 320, bottom: 350 }),
  };
  globalThis.document = { body, querySelector: () => null };
  globalThis.window = {
    innerHeight: 600, getComputedStyle: () => ({ overflowY: 'auto' }),
    scrollBy: () => { scrolled++; },
  };
  try {
    ensureFieldVisible(field);
    assert.equal(container.scrollTop, 58);
    assert.equal(scrolled, 0);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});

test('a visible page field does not scroll when no notice exists', () => {
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  const body = {};
  let scrolled = false;
  globalThis.document = { body, querySelector: () => null };
  globalThis.window = { innerHeight: 600, scrollBy: () => { scrolled = true; } };
  const field = {
    isConnected: true, parentElement: body, closest: () => null,
    getBoundingClientRect: () => ({ top: 200, bottom: 240 }),
  };
  try {
    ensureFieldVisible(field);
    assert.equal(scrolled, false);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});
