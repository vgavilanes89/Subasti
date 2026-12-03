import test from 'node:test';
import assert from 'node:assert/strict';
import {
  textKey, makeKey, parseVehicleText, litersFromCc, drivetrainFromRegistry, cleanFitment, cleanFitments, cleanVehicle,
  cleanPlate, fitmentMatch, itemFit, bestFit, vehicleTitle, prettyText,
} from '../../src/data/vehicles.js';

test('names are compared without accents, punctuation or capitals', () => {
  assert.equal(textKey('Citroën C-3'), 'CITROENC3');
  assert.equal(makeKey('Mercedes-Benz'), makeKey('MERCEDES BENZ'));
  assert.equal(makeKey('vw'), makeKey('Volkswagen'));
  assert.equal(makeKey('Chevy'), 'CHEVROLET');
});

test('the registry text becomes make, model and trim', () => {
  assert.deepEqual(parseVehicleText('TOYOTA COROLLA XLI'), { make: 'Toyota', model: 'Corolla', trim: 'XLI' });
  assert.deepEqual(parseVehicleText('HYUNDAI TUCSON'), { make: 'Hyundai', model: 'Tucson', trim: '' });
  assert.deepEqual(parseVehicleText('LAND ROVER DEFENDER 110 HSE'), { make: 'Land Rover', model: 'Defender', trim: '110 HSE' });
  assert.deepEqual(parseVehicleText('MERCEDES BENZ C200'), { make: 'Mercedes-Benz', model: 'C200', trim: '' });
  assert.deepEqual(parseVehicleText('ZZZZ FOOBAR'), { make: 'Zzzz', model: 'Foobar', trim: '' }, 'an unknown make is still kept');
  assert.deepEqual(parseVehicleText('  '), { make: '', model: '', trim: '' });
  assert.equal(prettyText('rav4 limited srv'), 'RAV4 Limited SRV');
  assert.equal(prettyText('HONDA FIT'), 'Honda Fit');
  assert.equal(prettyText('cr-v'), 'CR-V');
  assert.equal(prettyText('mercedes-benz'), 'Mercedes-Benz');
  assert.equal(prettyText('Sportage EX Turbo'), 'Sportage EX Turbo');
  assert.equal(prettyText('CityRacer'), 'CityRacer', 'mixed case is kept');
});

test('engine size and drivetrain from the registry', () => {
  assert.equal(litersFromCc('1600'), 1.6);
  assert.equal(litersFromCc(2494), 2.5);
  assert.equal(litersFromCc('1,998'), 2.0);
  assert.equal(litersFromCc('abc'), null);
  assert.equal(litersFromCc('0'), null);
  assert.equal(drivetrainFromRegistry('4x2'), '4x2');
  assert.equal(drivetrainFromRegistry('4X4'), '4x4');
  assert.equal(drivetrainFromRegistry('Integral'), 'awd');
  assert.equal(drivetrainFromRegistry('rare'), null);
});

test('a fitment line is checked and tidied', () => {
  const ok = cleanFitment({ make: 'toyota', model: ' hilux ', yearFrom: '2010', yearTo: 2015, trim: 'srv', engine: '2,5', drivetrain: '4x4' });
  assert.deepEqual(ok.value, {
    make: 'Toyota', makeKey: 'TOYOTA', model: 'Hilux', modelKey: 'HILUX', yearFrom: 2010, yearTo: 2015,
    trim: 'SRV', trimKey: 'SRV', engine: 2.5, drivetrain: '4x4',
  });
  assert.equal(cleanFitment({ make: 'Toyota' }).value.model, null, 'only a make is allowed');
  for (const bad of [
    null, {}, { make: '' }, { make: '!!!' }, { make: 'Toyota', yearFrom: 1800 }, { make: 'Toyota', yearFrom: 2020, yearTo: 2010 },
    { make: 'Toyota', engine: 99 }, { make: 'Toyota', engine: 'big' }, { make: 'Toyota', drivetrain: 'sideways' },
  ]) assert.equal(cleanFitment(bad).error, 'INVALID_FITMENT', JSON.stringify(bad));
});

test('a listing must say what it fits, or be universal', () => {
  assert.equal(cleanFitments([], false, { required: true }).error, 'FITMENT_REQUIRED');
  assert.equal(cleanFitments(undefined, false, { required: true }).error, 'FITMENT_REQUIRED');
  assert.deepEqual(cleanFitments([{ make: 'junk' }], true, { required: true }).value, { fitsAll: true, fitments: [] }, 'universal needs no lines');
  assert.equal(cleanFitments([{ make: 'Toyota' }, { make: 'toyota' }], false).value.fitments.length, 1, 'the same line twice is one');
  assert.equal(cleanFitments(Array.from({ length: 21 }, (_, i) => ({ make: 'Toyota', yearFrom: 1990 + i })), false).error, 'TOO_MANY_FITMENTS');
  assert.equal(cleanFitments([{ make: 'Toyota' }, { nope: 1 }], false).error, 'INVALID_FITMENT');
});

test('a vehicle is checked and tidied', () => {
  const ok = cleanVehicle({ plate: 'abc-123', make: 'toyota', model: 'hilux', year: '2014', trim: 'srv', engine: 2.5, drivetrain: '4x4', nickname: ' Work truck ' });
  assert.deepEqual(ok.value, { plate: 'ABC123', make: 'Toyota', model: 'Hilux', year: 2014, trim: 'SRV', engine: 2.5, drivetrain: '4x4', nickname: 'Work truck' });
  assert.equal(vehicleTitle(ok.value), '2014 Toyota Hilux SRV');
  assert.equal(cleanVehicle({ make: 'Toyota', model: 'Hilux', year: 2014 }).value.plate, null, 'a plate is optional');
  assert.equal(cleanVehicle({ make: 'Toyota', model: 'Hilux' }).error, 'INVALID_VEHICLE', 'the year is needed');
  assert.equal(cleanVehicle({ make: 'Toyota', year: 2014 }).error, 'INVALID_VEHICLE', 'and the model');
  assert.equal(cleanVehicle({ make: 'Toyota', model: 'Hilux', year: 2014, plate: '??' }).error, 'INVALID_PLATE');
  assert.equal(cleanVehicle({ make: 'Toyota', model: 'Hilux', year: 3000 }).error, 'INVALID_VEHICLE');
  assert.equal(cleanPlate('AA 123 BA'), 'AA123BA');
  assert.equal(cleanPlate('A'), null);
});

const hilux = { make: 'Toyota', model: 'Hilux', year: 2012, trim: 'SRV', engine: 2.5, drivetrain: '4x4' };
const line = (over) => cleanFitment({ make: 'Toyota', model: 'Hilux', ...over }).value;

test('a part fits when everything it says is true of the vehicle', () => {
  assert.equal(fitmentMatch(line({}), hilux), 'fits');
  assert.equal(fitmentMatch(line({ yearFrom: 2010, yearTo: 2015, trim: 'SRV', engine: 2.5, drivetrain: '4x4' }), hilux), 'fits');
  assert.equal(fitmentMatch(line({ yearFrom: 2012, yearTo: 2012 }), hilux), 'fits', 'the ends of the range count');
  assert.equal(fitmentMatch(line({ trim: 'srv' }), { ...hilux, trim: 'SRV 4x4' }), 'fits', 'trims may be written longer');
});

test('a part does not fit when something it says is wrong', () => {
  assert.equal(fitmentMatch(line({ yearFrom: 2013 }), hilux), null);
  assert.equal(fitmentMatch(line({ yearTo: 2011 }), hilux), null);
  assert.equal(fitmentMatch(line({ trim: 'SR' }), { ...hilux, trim: 'GLI' }), null);
  assert.equal(fitmentMatch(line({ engine: 3.0 }), hilux), null);
  assert.equal(fitmentMatch(line({ drivetrain: 'rwd' }), hilux), null);
  assert.equal(fitmentMatch(cleanFitment({ make: 'Toyota', model: 'Corolla' }).value, hilux), null);
  assert.equal(fitmentMatch(cleanFitment({ make: 'Honda' }).value, hilux), null);
});

test('what a vehicle record lacks makes it "maybe", not "fits"', () => {
  const bare = { make: 'Toyota', model: 'Hilux', year: 2012, trim: null, engine: null, drivetrain: null };
  assert.equal(fitmentMatch(line({}), bare), 'fits', 'a part that asks nothing fits');
  assert.equal(fitmentMatch(line({ trim: 'SRV' }), bare), 'maybe');
  assert.equal(fitmentMatch(line({ engine: 2.5 }), bare), 'maybe');
  assert.equal(fitmentMatch(line({ drivetrain: '4x4' }), bare), 'maybe');
  assert.equal(fitmentMatch(line({ yearFrom: 2013 }), bare), null, 'a known mismatch still wins');
});

test('a two-wheel-drive registry entry may be front or rear drive', () => {
  const v = (drivetrain) => ({ ...hilux, drivetrain });
  assert.equal(fitmentMatch(line({ drivetrain: 'fwd' }), v('4x2')), 'fits');
  assert.equal(fitmentMatch(line({ drivetrain: '4x2' }), v('rwd')), 'fits');
  assert.equal(fitmentMatch(line({ drivetrain: 'fwd' }), v('rwd')), null);
  assert.equal(fitmentMatch(line({ drivetrain: '4x2' }), v('4x4')), null);
  assert.equal(fitmentMatch(line({ drivetrain: 'awd' }), v('4x4')), null);
});

test('a listing against a vehicle, and against a garage', () => {
  const item = (fitments, fitsAll = false) => ({ fitsAll, fitments });
  assert.equal(itemFit(item([line({ yearTo: 2010 }), line({ yearFrom: 2011 })]), hilux), 'fits', 'any line will do');
  assert.equal(itemFit(item([line({ yearTo: 2010 })]), hilux), null);
  assert.equal(itemFit(item([], true), hilux), 'universal');
  assert.equal(itemFit({}, hilux), null, 'something that is not a part');
  const civic = { make: 'Honda', model: 'Civic', year: 2010, trim: null, engine: null, drivetrain: null };
  assert.equal(bestFit(item([line({})]), [civic, hilux]).vehicle, hilux);
  assert.equal(bestFit(item([line({})]), [civic]), null);
  assert.equal(bestFit(item([line({ trim: 'SRV' })]), [{ ...hilux, trim: null }]).fit, 'maybe');
  assert.equal(bestFit(item([], true), []), null, 'no garage, nothing to point out');
});
