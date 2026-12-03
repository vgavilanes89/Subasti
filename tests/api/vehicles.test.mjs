// Vehicle parts, the vehicle filter, and the garage.
import test from 'node:test';
import assert from 'node:assert/strict';
import { call, makeUser, makeListing, listingForm, sql } from '../support/app.mjs';
import { itemFit } from '../../src/data/vehicles.js';

const PARTS = { category: 'Vehículos', subCategory: 'Repuestos y Accesorios' };
const part = (seller, over = {}) => makeListing(seller, { ...PARTS, title: 'A part for a vehicle here', ...over });
const f = (raw) => raw;
const browse = async (query) => (await call('items/list', { query })).body;

test('whole vehicles can no longer be listed, parts can', async () => {
  const seller = await makeUser();
  for (const subCategory of ['Autos', 'Camiones', 'Motos y ATV']) {
    const res = await call('items/create', { as: seller, body: listingForm({ ...PARTS, subCategory, fitsAll: true }) });
    assert.equal(res.status, 400, subCategory);
    assert.equal(res.body.error, 'CATEGORY_NOT_AVAILABLE');
  }
  for (const subCategory of ['Repuestos y Accesorios', 'Llantas y Rines', 'Audio para Carro', 'Otro']) {
    const res = await call('items/create', { as: seller, body: listingForm({ ...PARTS, subCategory, fitsAll: true }) });
    assert.equal(res.status, 201, `${subCategory}: ${JSON.stringify(res.body)}`);
  }
});

test('a part says what it fits, and it is saved and shown', async () => {
  const seller = await makeUser();
  const none = await call('items/create', { as: seller, body: listingForm({ ...PARTS }) });
  assert.equal(none.body.error, 'FITMENT_REQUIRED');
  const bad = await call('items/create', { as: seller, body: listingForm({ ...PARTS, fitments: [{ make: '' }] }) });
  assert.equal(bad.body.error, 'INVALID_FITMENT');

  const made = await part(seller, { fitments: [f({ make: 'toyota', model: 'hilux', yearFrom: 2010, yearTo: 2015, trim: 'srv', engine: 2.5, drivetrain: '4x4' })] });
  assert.equal(made.fitsAll, false);
  assert.equal(made.fitments.length, 1);
  assert.equal(made.fitments[0].make, 'Toyota');
  assert.equal(made.fitments[0].modelKey, 'HILUX');
  const got = (await call('items/get', { query: { id: made.id } })).body;
  assert.deepEqual(got.fitments, made.fitments, 'the same when read back');
  const card = (await browse({ seller: seller.id })).items.find((i) => i.id === made.id);
  assert.deepEqual(card.fitments, made.fitments, 'and on the card');

  const universal = await part(seller, { fitsAll: true, fitments: [{ make: 'ignored' }] });
  assert.equal(universal.fitsAll, true);
  assert.deepEqual(universal.fitments, [], 'lines are dropped when it is universal');
});

test('other categories carry no fitment, and editing a part changes it', async () => {
  const seller = await makeUser();
  const phone = await makeListing(seller, { fitments: [{ make: 'Toyota' }], fitsAll: true });
  assert.equal('fitments' in phone, false);

  const made = await part(seller, { fitments: [{ make: 'Toyota', model: 'Hilux' }] });
  const edit = await call('items/mine', { as: seller, body: { ...listingForm({ ...PARTS, fitments: [{ make: 'Honda', model: 'Civic', yearFrom: 2008 }, { make: 'Honda', model: 'Fit' }] }), action: 'update', id: made.id } });
  assert.equal(edit.status, 200, JSON.stringify(edit.body));
  assert.deepEqual(edit.body.fitments.map((x) => x.model), ['Civic', 'Fit']);
  const stored = (await sql`SELECT fits_all, fitments FROM items WHERE id = ${made.id}`)[0];
  assert.equal(stored.fitments.length, 2);

  const blank = await call('items/mine', { as: seller, body: { ...listingForm({ ...PARTS }), action: 'update', id: made.id } });
  assert.equal(blank.body.error, 'FITMENT_REQUIRED', 'it cannot be edited into having no vehicles');
});

// A spread of parts, and every vehicle worth asking about: the filter in SQL and
// the badge in the browser must say the same.
const SPECS = [
  { fitments: [{ make: 'Toyota', model: 'Hilux', yearFrom: 2010, yearTo: 2015, trim: 'SRV', engine: 2.5, drivetrain: '4x4' }] },
  { fitments: [{ make: 'Toyota', model: 'Hilux' }] },
  { fitments: [{ make: 'Toyota', model: 'Hilux', yearFrom: 2016, yearTo: 2020, drivetrain: '4x2' }] },
  { fitments: [{ make: 'Honda', model: 'Civic', yearFrom: 2008, yearTo: 2012 }] },
  { fitments: [{ make: 'Toyota' }] },
  { fitsAll: true },
  { fitments: [{ make: 'Toyota', model: 'Hilux', yearTo: 2009, engine: 3.0, drivetrain: 'rwd' }] },
  { fitments: [{ make: 'Honda', model: 'Civic', trim: 'EX', yearFrom: 2012, engine: 1.8, drivetrain: 'fwd' }] },
  { fitments: [{ make: 'Toyota', model: 'Hilux', yearFrom: 2010, yearTo: 2015 }, { make: 'Honda', model: 'Civic', trim: 'LX' }] },
  { fitments: [{ make: 'Toyota', model: 'Hilux', trim: 'SRV', drivetrain: 'fwd' }] },
];

test('the vehicle filter and the "fits" badge agree', async () => {
  const seller = await makeUser();
  const items = [];
  for (const spec of SPECS) items.push(await part(seller, spec));

  const vehicles = [];
  for (const [make, model] of [['Toyota', 'Hilux'], ['Honda', 'Civic'], ['Toyota', 'Corolla']]) {
    for (const year of [2005, 2012, 2020]) {
      for (const trim of ['SRV', null]) {
        for (const engine of [2.5, null]) {
          for (const drivetrain of ['4x4', 'fwd', '4x2', null]) vehicles.push({ make, model, year, trim, engine, drivetrain });
        }
      }
    }
  }

  let compared = 0;
  for (const vehicle of vehicles) {
    const query = { seller: seller.id, fmake: vehicle.make, fmodel: vehicle.model, fyear: vehicle.year, limit: '48' };
    if (vehicle.trim) query.ftrim = vehicle.trim;
    if (vehicle.engine !== null) query.fengine = vehicle.engine;
    if (vehicle.drivetrain) query.fdrive = vehicle.drivetrain;
    const fromSql = new Set((await browse(query)).items.map((i) => i.id));
    const fromBrowser = new Set(items.filter((item) => itemFit(item, vehicle) !== null).map((item) => item.id));
    assert.deepEqual([...fromSql].sort(), [...fromBrowser].sort(), JSON.stringify(vehicle));
    compared += 1;
  }
  assert.equal(compared, vehicles.length);
});

test('a make alone narrows to that make, and universal parts always stay', async () => {
  const seller = await makeUser();
  const toyota = await part(seller, { fitments: [{ make: 'Toyota', model: 'Corolla' }] });
  const honda = await part(seller, { fitments: [{ make: 'Honda', model: 'Fit' }] });
  const any = await part(seller, { fitsAll: true });
  const ids = async (query) => (await browse({ seller: seller.id, ...query })).items.map((i) => i.id).sort();
  assert.deepEqual(await ids({ fmake: 'toyota' }), [toyota.id, any.id].sort());
  assert.deepEqual(await ids({ fmake: 'HONDA', fmodel: 'fit' }), [honda.id, any.id].sort());
  assert.deepEqual(await ids({ fmake: 'Honda', fmodel: 'Civic' }), [any.id]);
  assert.equal((await ids({})).length, 3, 'no filter, everything');
  assert.equal((await ids({ fyear: '2012' })).length, 3, 'a year without a make means nothing');
  assert.deepEqual(await ids({ fmake: "x'; DROP TABLE items; --" }), [any.id].sort());
});

test('the filter offers only what is for sale', async () => {
  const seller = await makeUser();
  await part(seller, { fitments: [{ make: 'Suzuki', model: 'Jimny', yearFrom: 2008, yearTo: 2010, trim: 'JLX', engine: 1.3, drivetrain: '4x4' }] });
  await part(seller, { fitments: [{ make: 'Suzuki', model: 'Vitara', yearFrom: 2015, yearTo: 2016, engine: 1.6, drivetrain: 'fwd' }] });
  const gone = await part(seller, { fitments: [{ make: 'Zastava', model: 'Yugo' }] });
  await sql`UPDATE items SET removed_at = now() WHERE id = ${gone.id}`;

  const first = (await call('items/fitment-options', { query: {} })).body;
  assert.ok(first.makes.includes('Suzuki'));
  assert.ok(!first.makes.includes('Zastava'), 'nothing removed is offered');
  assert.deepEqual(first.models, [], 'models wait for a make');

  const suzuki = (await call('items/fitment-options', { query: { fmake: 'Suzuki' } })).body;
  assert.deepEqual(suzuki.models, ['Jimny', 'Vitara']);
  assert.ok(suzuki.years.includes(2009) && suzuki.years.includes(2016) && !suzuki.years.includes(2012));

  const jimny = (await call('items/fitment-options', { query: { fmake: 'Suzuki', fmodel: 'Jimny' } })).body;
  assert.deepEqual(jimny.years, [2010, 2009, 2008]);
  assert.deepEqual(jimny.trims, ['JLX']);
  assert.deepEqual(jimny.engines, [1.3]);
  assert.deepEqual(jimny.drivetrains, ['4x4']);
  const res = await call('items/fitment-options', { query: { fmake: 'Suzuki' } });
  assert.match(res.headers['cache-control'], /public.*s-maxage/);
});

// ---- The garage ----

const garage = (who, body) => call('garage', { as: who, body });
const car = { make: 'toyota', model: 'hilux', year: 2014, trim: 'srv', engine: 2.5, drivetrain: '4x4', plate: 'abc 123' };

test('a garage is private to its owner', async () => {
  const [me, other] = [await makeUser(), await makeUser()];
  assert.equal((await call('garage', {})).status, 401);
  assert.equal((await call('garage', { body: { action: 'add', vehicle: car } })).status, 401);

  const added = await garage(me, { action: 'add', vehicle: car, source: 'plate' });
  assert.equal(added.status, 201, JSON.stringify(added.body));
  assert.equal(added.body.make, 'Toyota');
  assert.equal(added.body.plate, 'ABC123');
  assert.equal(added.body.engine, 2.5);
  assert.equal(added.body.source, 'plate');

  assert.equal((await call('garage', { as: me })).body.vehicles.length, 1);
  assert.equal((await call('garage', { as: other })).body.vehicles.length, 0);

  const id = added.body.id;
  assert.equal((await garage(other, { action: 'update', id, vehicle: car })).status, 404);
  assert.equal((await garage(other, { action: 'remove', id })).status, 404);
  const changed = await garage(me, { action: 'update', id, vehicle: { ...car, year: 2015, nickname: 'Work truck' } });
  assert.equal(changed.body.year, 2015);
  assert.equal(changed.body.nickname, 'Work truck');
  assert.equal((await garage(me, { action: 'remove', id })).status, 200);
  assert.equal((await call('garage', { as: me })).body.vehicles.length, 0);
});

test('a garage takes good vehicles only, ten at most, and a plate once', async () => {
  const me = await makeUser();
  assert.equal((await garage(me, { action: 'add', vehicle: { make: 'Toyota', model: 'Hilux' } })).body.error, 'INVALID_VEHICLE');
  assert.equal((await garage(me, { action: 'add', vehicle: { ...car, plate: '!' } })).body.error, 'INVALID_PLATE');
  assert.equal((await garage(me, { action: 'bogus' })).status, 400);
  assert.equal((await garage(me, { action: 'add', vehicle: car })).status, 201);
  assert.equal((await garage(me, { action: 'add', vehicle: car })).body.error, 'ALREADY_IN_GARAGE');
  for (let i = 1; i < 10; i += 1) assert.equal((await garage(me, { action: 'add', vehicle: { ...car, plate: `ZZ${100 + i}` } })).status, 201);
  assert.equal((await garage(me, { action: 'add', vehicle: { ...car, plate: 'QQ999' } })).body.error, 'GARAGE_FULL');
  const someoneElse = await makeUser();
  assert.equal((await garage(someoneElse, { action: 'add', vehicle: car })).status, 201, 'another person may have the same plate');
});

// ---- Looking up a plate with Verifik ----

const REGISTRY = {
  data: {
    currentOwner: 'MARIA ELENA LOPEZ GARCIA',
    dataVehicle: { engineDisplacement: '2494', traction: '4X4', noVin: 'JTD00000001', power: '120 HP' },
    infractions: [{ ticket: '123' }],
    ownerHistory: [{ date: '15/01/2020', fullName: 'JOSE PEREZ' }],
    plate: 'AA123BA',
    vehicle: 'TOYOTA HILUX SRV',
  },
};

async function withRegistry(answer, fn) {
  const real = globalThis.fetch;
  const asked = [];
  process.env.VERIFIK_API_KEY = 'test-key';
  globalThis.fetch = async (url, options) => {
    asked.push({ url: String(url), options });
    const { status = 200, body = {} } = answer;
    return { ok: status >= 200 && status < 300, status, json: async () => body, text: async () => JSON.stringify(body) };
  };
  try {
    return await fn(asked);
  } finally {
    globalThis.fetch = real;
    delete process.env.VERIFIK_API_KEY;
  }
}

test('a plate is looked up, and only the vehicle comes back', async () => {
  const me = await makeUser();
  await withRegistry({ body: REGISTRY }, async (asked) => {
    const res = await garage(me, { action: 'lookup', plate: 'aa-123-ba' });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body, {
      plate: 'AA123BA', make: 'Toyota', model: 'Hilux', trim: 'SRV', year: null, engine: 2.5, drivetrain: '4x4', description: 'TOYOTA HILUX SRV',
    });
    const everything = JSON.stringify(res.body);
    for (const secret of ['MARIA', 'LOPEZ', 'JOSE', 'JTD0000', 'owner', 'infraction']) assert.ok(!everything.includes(secret), secret);
    assert.equal(asked.length, 1);
    assert.ok(asked[0].url.endsWith('/v2/cr/vehicle?plate=AA123BA'));
    assert.equal(asked[0].options.headers.Authorization, 'Bearer test-key');
  });
});

test('a model year is passed on when the registry gives one', async () => {
  const me = await makeUser();
  const body = { data: { ...REGISTRY.data, dataVehicle: { ...REGISTRY.data.dataVehicle, year: '2016' } } };
  await withRegistry({ body }, async () => {
    assert.equal((await garage(me, { action: 'lookup', plate: 'AA123BA' })).body.year, 2016);
  });
});

test('a lookup that cannot work says why, and costs nothing when it should not run', async () => {
  const me = await makeUser();
  assert.equal((await garage(me, { action: 'lookup', plate: '!' })).body.error, 'invalid_plate');
  assert.equal((await garage(me, { action: 'lookup', plate: 'AA123BA' })).body.error, 'lookup_unavailable', 'no key set');
  assert.equal((await call('garage', { body: { action: 'lookup', plate: 'AA123BA' } })).status, 401);

  await withRegistry({ status: 404 }, async () => assert.equal((await garage(me, { action: 'lookup', plate: 'ZZ999ZZ' })).status, 404));
  await withRegistry({ body: { data: {} } }, async () => assert.equal((await garage(me, { action: 'lookup', plate: 'ZZ999ZZ' })).body.error, 'not_found'));
  await withRegistry({ status: 402 }, async () => assert.equal((await garage(me, { action: 'lookup', plate: 'ZZ999ZZ' })).body.error, 'lookup_unavailable'));
  await withRegistry({ status: 500 }, async () => assert.equal((await garage(me, { action: 'lookup', plate: 'ZZ999ZZ' })).body.error, 'lookup_failed'));
});

test('lookups are limited per person and overall', async () => {
  const me = await makeUser();
  await withRegistry({ body: REGISTRY }, async (asked) => {
    for (let i = 0; i < 5; i += 1) assert.equal((await garage(me, { action: 'lookup', plate: 'AA123BA' })).status, 200);
    const sixth = await garage(me, { action: 'lookup', plate: 'AA123BA' });
    assert.equal(sixth.status, 429);
    assert.equal(sixth.body.error, 'lookup_limit');
    assert.equal(asked.length, 5, 'the sixth never reached the registry');

    const other = await makeUser();
    const day = new Date(Math.floor(Date.now() / 86400000) * 86400000).toISOString();
    await sql`INSERT INTO rate_limits (bucket, window_start, hits) VALUES ('plate:everyone', ${day}, 200)
      ON CONFLICT (bucket, window_start) DO UPDATE SET hits = 200`;
    assert.equal((await garage(other, { action: 'lookup', plate: 'AA123BA' })).body.error, 'lookup_unavailable');
  });
});
