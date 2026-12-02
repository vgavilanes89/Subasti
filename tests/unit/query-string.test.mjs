import test from 'node:test';
import assert from 'node:assert/strict';
import { queryString } from '../../src/lib/queryString.js';

test('spaces are %20, never +, and a real + survives', () => {
  assert.equal(queryString({ q: 'taladro inalambrico' }), 'q=taladro%20inalambrico');
  assert.equal(queryString({ q: 'c++ & más' }), 'q=c%2B%2B%20%26%20m%C3%A1s');
});

test('what is empty or "everything" is left out', () => {
  assert.equal(queryString({ q: '', cat: '*', sub: '*', page: 0, sort: 'newest' }), 'sort=newest');
  assert.equal(queryString({ q: undefined, seller: null, page: 2 }), 'page=2');
});
