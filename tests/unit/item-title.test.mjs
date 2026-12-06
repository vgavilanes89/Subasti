// The brand goes in front of an item's title on the cards and the item page,
// unless there is no brand or the title already says it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { titleWithBrand, brandOf } from '../../src/lib/itemTitle.js';

const phone = { title: 'Galaxy S24 128GB', category: 'Electrónicos', subCategory: 'Celulares' };

test('a brand picked from the list is shown by its name, in the viewer\'s language', () => {
  const item = { ...phone, attributes: { brand: 'samsung' } };
  assert.equal(titleWithBrand(item, 'es'), 'Samsung Galaxy S24 128GB');
  assert.equal(titleWithBrand(item, 'en'), 'Samsung Galaxy S24 128GB');
});

test('a card carries just the brand, and works the same', () => {
  assert.equal(titleWithBrand({ ...phone, brand: 'apple', title: 'iPhone 15' }, 'es'), 'Apple iPhone 15');
});

test('a typed brand is used as written', () => {
  const item = { title: 'Rain jacket', category: 'Ropa de Hombre', attributes: { brand: 'Columbia' } };
  assert.equal(titleWithBrand(item, 'en'), 'Columbia Rain jacket');
});

test('no brand, or "other", leaves the title alone', () => {
  assert.equal(titleWithBrand(phone, 'es'), 'Galaxy S24 128GB');
  assert.equal(titleWithBrand({ ...phone, attributes: {} }, 'es'), 'Galaxy S24 128GB');
  assert.equal(titleWithBrand({ ...phone, attributes: { brand: 'other' } }, 'es'), 'Galaxy S24 128GB');
  assert.equal(titleWithBrand({ ...phone, brand: '' }, 'es'), 'Galaxy S24 128GB');
  assert.equal(brandOf({ title: 'x', category: 'Ropa de Hombre', attributes: { brand: 'N/A' } }, 'es'), '');
});

test('a title that already names the brand is not doubled', () => {
  assert.equal(titleWithBrand({ ...phone, title: 'Samsung Galaxy S24', attributes: { brand: 'samsung' } }, 'es'), 'Samsung Galaxy S24');
  assert.equal(titleWithBrand({ ...phone, title: 'galaxy s24 de SAMSUNG', brand: 'samsung' }, 'es'), 'galaxy s24 de SAMSUNG');
  const accented = { title: 'Zapatos Nike Air', category: 'Calzado', attributes: { brand: 'NÍKE' } };
  assert.equal(titleWithBrand(accented, 'es'), 'Zapatos Nike Air', 'accents and capitals do not matter');
});

test('a short brand inside another word does not count as already there', () => {
  const tv = { title: 'Televisor Algodón 55 pulgadas', category: 'Electrónicos', subCategory: 'Televisores', brand: 'lg' };
  assert.equal(titleWithBrand(tv, 'es'), 'LG Televisor Algodón 55 pulgadas');
});
