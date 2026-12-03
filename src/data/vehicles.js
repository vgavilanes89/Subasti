// Vehicle parts: which vehicles a part is for, and which vehicle a person owns.
// Shared by the server (checking what is sent, filtering) and the pages (forms,
// "fits your vehicle" badges). Nothing here may import another src file: the
// server loads it directly.

export const VEHICLE_CATEGORY = 'Vehículos';

// Selling whole vehicles is switched off for now; only parts and accessories remain.
export const REMOVED_VEHICLE_SUBCATEGORIES = ['Autos', 'Camiones', 'Motos y ATV'];

export const MIN_VEHICLE_YEAR = 1950;
export const maxVehicleYear = () => new Date().getFullYear() + 1;
export const MAX_FITMENTS = 20;
export const MAX_GARAGE_VEHICLES = 10;

// Letters and digits only, capitals, no accents: "Mercedes-Benz" and
// "MERCEDES BENZ" are the same make.
export const textKey = (value) => String(value ?? '')
  .normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toUpperCase().replace(/[^A-Z0-9]/g, '');

const MAKE_ALIASES = {
  VW: 'VOLKSWAGEN', CHEVY: 'CHEVROLET', MERCEDES: 'MERCEDESBENZ', MB: 'MERCEDESBENZ', HARLEY: 'HARLEYDAVIDSON',
  SANGYONG: 'SSANGYONG', MINICOOPER: 'MINI', LANDROVER: 'LANDROVER', RANGEROVER: 'LANDROVER',
};

export const makeKey = (make) => {
  const key = textKey(make);
  return MAKE_ALIASES[key] || key;
};

// Cars, pickups and motorcycles seen in Costa Rica. Shown in the forms and used
// to read "TOYOTA COROLLA XLI" from the registry.
export const MAKES = [
  'Toyota', 'Hyundai', 'Nissan', 'Kia', 'Suzuki', 'Mitsubishi', 'Honda', 'Mazda', 'Ford', 'Chevrolet', 'Isuzu', 'Subaru',
  'Volkswagen', 'BMW', 'Mercedes-Benz', 'Audi', 'Jeep', 'Dodge', 'Ram', 'Chrysler', 'Renault', 'Peugeot', 'Citroën', 'Fiat',
  'Daihatsu', 'Lexus', 'Acura', 'Infiniti', 'Volvo', 'Land Rover', 'Jaguar', 'Porsche', 'Mini', 'Seat', 'Skoda', 'SsangYong',
  'Great Wall', 'JAC', 'Chery', 'BYD', 'Geely', 'MG', 'Haval', 'Foton', 'DFSK', 'Hino', 'Maxus', 'JMC', 'Smart', 'Tesla', 'GMC',
  'Buick', 'Cadillac', 'Lincoln', 'Opel', 'Datsun', 'Mahindra', 'Tata', 'Lada', 'Daewoo', 'Hummer', 'Scion', 'Saab',
  'Alfa Romeo', 'Dongfeng', 'FAW', 'Yamaha', 'Kawasaki', 'Harley-Davidson', 'KTM', 'Bajaj', 'TVS', 'Italika', 'AKT', 'Vespa',
  'Ducati', 'Triumph', 'Royal Enfield', 'CFMoto', 'SYM',
];
const KNOWN_MAKES = new Map(MAKES.map((make) => [makeKey(make), make]));

// A name for the screen: capitals on short words and codes (SRV, RAV4, XLI), a
// capital first letter on the rest, and anything already in mixed case left as typed.
// Only how it looks: comparing is done on textKey.
const SHORT_NAMES = ['FIT', 'RIO', 'UNO', 'GOL', 'MII', 'UP', 'ION', 'ZOE'];
const prettyPart = (part) => {
  if (/[a-z]/.test(part) && /[A-Z]/.test(part)) return part;
  if (/\d/.test(part)) return part.toUpperCase();
  if (part.length <= 3 && !SHORT_NAMES.includes(part.toUpperCase())) return part.toUpperCase();
  return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
};
const prettyWord = (word) => word.split('-').map(prettyPart).join('-');
export const prettyText = (text) => String(text ?? '').trim().split(/\s+/).filter(Boolean).map(prettyWord).join(' ');

export const prettyMake = (make) => KNOWN_MAKES.get(makeKey(make)) || prettyText(make);

export const DRIVETRAINS = [
  { value: 'fwd', en: 'Front-wheel drive (FWD)', es: 'Tracción delantera (FWD)' },
  { value: 'rwd', en: 'Rear-wheel drive (RWD)', es: 'Tracción trasera (RWD)' },
  { value: 'awd', en: 'All-wheel drive (AWD)', es: 'Tracción integral (AWD)' },
  { value: '4x4', en: 'Four-wheel drive (4x4)', es: 'Doble tracción (4x4)' },
  { value: '4x2', en: 'Two-wheel drive (4x2)', es: 'Tracción simple (4x2)' },
];
const DRIVETRAIN_VALUES = DRIVETRAINS.map((d) => d.value);
export const drivetrainLabel = (value, loc) => {
  const found = DRIVETRAINS.find((d) => d.value === value);
  return found ? found[loc === 'en' ? 'en' : 'es'] : '';
};

// How the vehicle registry writes it -> our values.
export const drivetrainFromRegistry = (text) => {
  const key = textKey(text);
  if (['4X2', '2WD', 'SIMPLE'].includes(key)) return '4x2';
  if (['4X4', '4WD', 'DOBLE'].includes(key)) return '4x4';
  if (['AWD', 'INTEGRAL'].includes(key)) return 'awd';
  if (['FWD', 'DELANTERA'].includes(key)) return 'fwd';
  if (['RWD', 'TRASERA'].includes(key)) return 'rwd';
  return null;
};

// 1600 (cc) -> 1.6 (litres), the way a part is described.
export const litersFromCc = (cc) => {
  const n = Number(String(cc ?? '').replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) && n >= 50 && n <= 20000 ? Math.round(n / 100) / 10 : null;
};

const asLiters = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(String(value).replace(',', '.'));
  return Number.isFinite(n) && n >= 0.1 && n <= 20 ? Math.round(n * 10) / 10 : NaN;
};
const asYear = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isInteger(n) && n >= MIN_VEHICLE_YEAR && n <= maxVehicleYear() ? n : NaN;
};
const asText = (value, max = 40) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim().replace(/\s+/g, ' ');
  return text ? text.slice(0, max) : null;
};

// "TOYOTA COROLLA XLI" -> { make: 'Toyota', model: 'Corolla', trim: 'XLI' }. The make is
// recognised from the list above; the next word is the model and the rest the trim.
// Models of two words ("Grand Vitara") come out split: the person corrects them.
export const parseVehicleText = (text) => {
  const words = String(text ?? '').trim().split(/\s+/).filter(Boolean);
  let make = null;
  let used = 0;
  for (let n = Math.min(3, words.length); n >= 1 && !make; n -= 1) {
    const found = KNOWN_MAKES.get(makeKey(words.slice(0, n).join(' ')));
    if (found) { make = found; used = n; }
  }
  if (!make) { make = words[0] ? prettyMake(words[0]) : ''; used = words[0] ? 1 : 0; }
  const rest = words.slice(used);
  return {
    make,
    model: rest[0] ? prettyText(rest[0]) : '',
    trim: rest.length > 1 ? prettyText(rest.slice(1).join(' ')) : '',
  };
};

// ---- What is sent to the server ----

// One "this part fits" line from a seller. { error } or { value } with the keys filled in.
export function cleanFitment(raw) {
  if (!raw || typeof raw !== 'object') return { error: 'INVALID_FITMENT' };
  const make = asText(raw.make);
  const model = asText(raw.model);
  const trim = asText(raw.trim);
  const yearFrom = asYear(raw.yearFrom);
  const yearTo = asYear(raw.yearTo);
  const engine = asLiters(raw.engine);
  const drivetrain = raw.drivetrain ? String(raw.drivetrain) : null;
  if (!make || !makeKey(make)) return { error: 'INVALID_FITMENT' };
  if (Number.isNaN(yearFrom) || Number.isNaN(yearTo) || Number.isNaN(engine)) return { error: 'INVALID_FITMENT' };
  if (yearFrom !== null && yearTo !== null && yearFrom > yearTo) return { error: 'INVALID_FITMENT' };
  if (drivetrain && !DRIVETRAIN_VALUES.includes(drivetrain)) return { error: 'INVALID_FITMENT' };
  return {
    value: {
      make: prettyMake(make),
      makeKey: makeKey(make),
      model: model ? prettyText(model) : null,
      modelKey: model ? textKey(model) || null : null,
      yearFrom,
      yearTo,
      trim: trim ? prettyText(trim) : null,
      trimKey: trim ? textKey(trim) || null : null,
      engine,
      drivetrain,
    },
  };
}

// The whole "fits" part of a listing: { fitsAll, fitments } or { error }.
// Parts must say what they fit; a seller who doesn't know can say "universal".
export function cleanFitments(rawList, rawFitsAll, { required = false } = {}) {
  const fitsAll = rawFitsAll === true || rawFitsAll === 'true';
  const list = Array.isArray(rawList) ? rawList : [];
  if (list.length > MAX_FITMENTS) return { error: 'TOO_MANY_FITMENTS' };
  const seen = new Set();
  const fitments = [];
  for (const raw of fitsAll ? [] : list) {
    const cleaned = cleanFitment(raw);
    if (cleaned.error) return { error: 'INVALID_FITMENT' };
    const f = cleaned.value;
    const id = [f.makeKey, f.modelKey, f.yearFrom, f.yearTo, f.trimKey, f.engine, f.drivetrain].join('|');
    if (seen.has(id)) continue;
    seen.add(id);
    fitments.push(f);
  }
  if (required && !fitsAll && fitments.length === 0) return { error: 'FITMENT_REQUIRED' };
  return { value: { fitsAll, fitments } };
}

export const cleanPlate = (raw) => {
  const plate = textKey(raw);
  return /^[A-Z0-9]{4,8}$/.test(plate) ? plate : null;
};

// A vehicle someone owns. { error } or { value }.
export function cleanVehicle(raw) {
  if (!raw || typeof raw !== 'object') return { error: 'INVALID_VEHICLE' };
  const make = asText(raw.make);
  const model = asText(raw.model);
  const trim = asText(raw.trim);
  const year = asYear(raw.year);
  const engine = asLiters(raw.engine);
  const drivetrain = raw.drivetrain ? String(raw.drivetrain) : null;
  const nickname = asText(raw.nickname);
  const plate = raw.plate ? cleanPlate(raw.plate) : null;
  if (!make || !makeKey(make) || !model || !textKey(model)) return { error: 'INVALID_VEHICLE' };
  if (year === null || Number.isNaN(year) || Number.isNaN(engine)) return { error: 'INVALID_VEHICLE' };
  if (drivetrain && !DRIVETRAIN_VALUES.includes(drivetrain)) return { error: 'INVALID_VEHICLE' };
  if (raw.plate && !plate) return { error: 'INVALID_PLATE' };
  return {
    value: {
      plate,
      make: prettyMake(make),
      model: prettyText(model),
      year,
      trim: trim ? prettyText(trim) : null,
      engine,
      drivetrain,
      nickname,
    },
  };
}

export const vehicleTitle = (v) => [v.year, v.make, v.model, v.trim].filter(Boolean).join(' ');

// ---- Does a part fit a vehicle? ----
// Where the SQL filter in api/_lib/catalog.js does the same, a test keeps the two in step.

const included = (a, b) => a.includes(b) || b.includes(a);
// A "4x2" can be front or rear drive; the rest must match.
const TWO_WHEEL = ['fwd', 'rwd', '4x2'];
const sameDrivetrain = (part, vehicle) => part === vehicle
  || (TWO_WHEEL.includes(part) && TWO_WHEEL.includes(vehicle) && (part === '4x2' || vehicle === '4x2'));

// 'any' (the part doesn't say), 'unknown' (it does, the vehicle record doesn't), 'same' or 'conflict'.
const compare = (part, vehicle, equal) => {
  if (part === null || part === undefined) return 'any';
  if (vehicle === null || vehicle === undefined) return 'unknown';
  return equal(part, vehicle) ? 'same' : 'conflict';
};

// One fitment line against one vehicle: 'fits', 'maybe' (the part restricts
// something the vehicle record doesn't have, e.g. the trim), or null.
export function fitmentMatch(f, v) {
  if (!f || !v) return null;
  if (f.makeKey !== makeKey(v.make)) return null;
  if (f.modelKey && f.modelKey !== textKey(v.model)) return null;
  const year = Number(v.year);
  if (f.yearFrom !== null && f.yearFrom !== undefined && !(year >= f.yearFrom)) return null;
  if (f.yearTo !== null && f.yearTo !== undefined && !(year <= f.yearTo)) return null;
  const results = [
    compare(f.trimKey, v.trim ? textKey(v.trim) : null, included),
    compare(f.engine, v.engine === null || v.engine === undefined ? null : Number(v.engine), (a, b) => Number(a) === Number(b)),
    compare(f.drivetrain, v.drivetrain || null, sameDrivetrain),
  ];
  if (results.includes('conflict')) return null;
  return results.includes('unknown') ? 'maybe' : 'fits';
}

// A listing against a vehicle: 'fits', 'maybe', 'universal' (fits any), or null.
export function itemFit(item, vehicle) {
  if (!item || !vehicle) return null;
  if (item.fitsAll) return 'universal';
  let best = null;
  for (const f of item.fitments || []) {
    const result = fitmentMatch(f, vehicle);
    if (result === 'fits') return 'fits';
    if (result === 'maybe') best = 'maybe';
  }
  return best;
}

// The best a listing does across a person's vehicles: { fit, vehicle } or null.
export function bestFit(item, vehicles) {
  let found = null;
  for (const vehicle of vehicles || []) {
    const fit = itemFit(item, vehicle);
    if (fit === 'fits') return { fit, vehicle };
    if (fit && (!found || (found.fit === 'universal' && fit !== 'universal'))) found = { fit, vehicle };
  }
  return found;
}
