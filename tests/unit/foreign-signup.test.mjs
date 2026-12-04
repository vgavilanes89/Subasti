import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanForeignSignup, foreignDocumentKey, FOREIGN_KEY_PATTERN } from '../../src/data/foreignSignup.js';
import { COUNTRIES, isCountry, dialCodeOf, countryName } from '../../src/data/countries.js';
import { validateProfileFields } from '../../api/_lib/users.js';

test('countries have names and phone codes', () => {
  assert.ok(COUNTRIES.length > 190);
  assert.equal(dialCodeOf('ES'), '+34');
  assert.equal(dialCodeOf('US'), '+1');
  assert.equal(dialCodeOf('ZZ'), null);
  assert.equal(isCountry('constructor'), false);
  assert.equal(countryName('ES', 'en'), 'Spain');
  assert.equal(countryName('ES', 'es'), 'España');
  // Every code has a real name in the browser's own list.
  assert.deepEqual(COUNTRIES.filter((c) => countryName(c.iso, 'en') === c.iso).map((c) => c.iso), []);
});

test('the key kept in place of a cédula can never be a cédula', () => {
  const key = foreignDocumentKey('ES', 'X1234567');
  assert.equal(key, 'EXT-ES-X1234567');
  assert.ok(FOREIGN_KEY_PATTERN.test(key));
  assert.equal(FOREIGN_KEY_PATTERN.test('109990001'), false);
});

test('a foreign person\'s details are cleaned', () => {
  const ok = cleanForeignSignup({
    documentType: 'passport', documentCountry: 'es', documentNumber: ' x-123 4567 ', realName: '  Lucía   Gil ', profileName: 'LuciaF',
    email: ' Lucia@Example.test ', phoneCountry: 'ES', phone: '(612) 345-678', residenceCountry: 'es', city: ' Madrid ',
  });
  assert.equal(ok.error, undefined);
  assert.equal(ok.value.documentNumber, 'X1234567');
  assert.equal(ok.value.cedula, 'EXT-ES-X1234567');
  assert.equal(ok.value.realName, 'Lucía Gil');
  assert.equal(ok.value.email, 'lucia@example.test');
  assert.equal(ok.value.countryCode, '+34');
  assert.equal(ok.value.phone, '612345678');
  assert.equal(ok.value.residenceCountryName, 'Spain');
  assert.equal(cleanForeignSignup(null).error, 'INVALID_DOCUMENT_TYPE');
});

test('an admin can still edit the profile of someone who signed up this way', () => {
  const fields = { cedula: 'EXT-ES-X1234567', realName: 'Lucía Gil', profileName: 'LuciaF', email: 'l@example.test', countryCode: '+34', phone: '612345678', province: 'Spain', city: 'Madrid' };
  assert.equal(validateProfileFields(fields), null);
  assert.equal(validateProfileFields({ ...fields, cedula: 'EXT-es-x' }), 'Invalid cédula format');
});
