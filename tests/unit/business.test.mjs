import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanCedulaJuridica, formatCedulaJuridica, prettyBusinessName, cleanWebsite, cleanBusinessPhone, cleanBusinessProfile, displayName, nameKey,
} from '../../src/data/business.js';

test('a cédula jurídica is 10 digits starting with 3', () => {
  assert.equal(cleanCedulaJuridica('3-101-122876'), '3101122876');
  assert.equal(cleanCedulaJuridica(' 3101122876 '), '3101122876');
  for (const bad of ['', '1234567890', '310112287', '31011228766', '31011228ab', null, undefined]) assert.equal(cleanCedulaJuridica(bad), null, String(bad));
  assert.equal(formatCedulaJuridica('3101122876'), '3-101-122876');
});

test('the registry\'s capitals become a readable name', () => {
  assert.equal(prettyBusinessName('ENLACES CASUALES COSTA RICA SOCIEDAD ANONIMA'), 'Enlaces Casuales Costa Rica Sociedad Anonima');
  assert.equal(prettyBusinessName('  INVERSIONES  DE LA  MONTAÑA S.A. '), 'Inversiones de la Montaña S.A.');
  assert.equal(prettyBusinessName('DE TODO CR SRL'), 'De Todo CR SRL');
});

test('websites keep only safe web links', () => {
  assert.equal(cleanWebsite('').value, null);
  assert.equal(cleanWebsite('shop.example.cr').value, 'https://shop.example.cr/');
  assert.equal(cleanWebsite('http://shop.example.cr/tienda').value, 'http://shop.example.cr/tienda');
  for (const bad of ['javascript:alert(1)', 'ftp://x.example.cr', 'localhost', 'a b c', 'https://user:pw@x.example.cr', `https://${'a'.repeat(200)}.cr`]) {
    assert.equal(cleanWebsite(bad).error, 'INVALID_WEBSITE', bad);
  }
});

test('phones', () => {
  assert.equal(cleanBusinessPhone('+506 2222-3333').value, '+506 2222-3333');
  assert.equal(cleanBusinessPhone('').value, null);
  assert.equal(cleanBusinessPhone('call me').error, 'INVALID_BUSINESS_PHONE');
});

test('a business profile is cleaned', () => {
  const ok = cleanBusinessProfile({ displayName: '  Casa   Verde ', description: ' Hola\r\nmundo ', website: '', phone: '' });
  assert.deepEqual(ok.value, { displayName: 'Casa Verde', description: 'Hola\nmundo', website: null, phone: null });
  assert.equal(cleanBusinessProfile({ displayName: 'a@b.cr' }).error, 'INVALID_BUSINESS_NAME');
  assert.equal(cleanBusinessProfile(null).error, 'INVALID_BUSINESS_NAME');
});

test('who a person is shown as', () => {
  assert.equal(displayName({ profileName: 'ana', business: { name: 'Casa Verde' } }), 'Casa Verde');
  assert.equal(displayName({ profileName: 'ana', business: null }), 'ana');
  assert.equal(displayName(undefined), '');
  assert.equal(nameKey('Casa  Vérde-CR'), nameKey('casaverdecr'));
});
