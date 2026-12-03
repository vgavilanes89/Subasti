import { randomUUID } from 'crypto';
import { getSql } from './_lib/db.js';
import { getActiveUserId } from './_lib/session.js';
import { blockUnconfirmed } from './_lib/emailConfirm.js';
import { countHit } from './_lib/dbRateLimit.js';
import {
  cleanVehicle, cleanPlate, parseVehicleText, litersFromCc, drivetrainFromRegistry,
  MAX_GARAGE_VEHICLES, MIN_VEHICLE_YEAR, maxVehicleYear,
} from '../src/data/vehicles.js';

// A person's garage: the vehicles they own, so parts that fit can be pointed out.
//
//   GET                                    the vehicles
//   POST {action:'lookup', plate}          what the vehicle registry (Verifik) says about a plate
//   POST {action:'add', vehicle}           add one
//   POST {action:'update', id, vehicle}    change one
//   POST {action:'remove', id}             remove one
//
// The registry's answer also names the owner. That is dropped here: only the
// vehicle itself is passed on or kept.

const HOUR = 60 * 60;
const DAY = 24 * HOUR;
const PER_PERSON_HOUR = 5;
const PER_PERSON_DAY = 15;
const EVERYONE_DAY = 200; // caps what a day of abuse can cost
const UNIQUE_VIOLATION = '23505';

const toPublicVehicle = (row) => ({
  id: row.id,
  plate: row.plate,
  make: row.make,
  model: row.model,
  year: row.year,
  trim: row.trim,
  engine: row.engine === null || row.engine === undefined ? null : Number(row.engine),
  drivetrain: row.drivetrain,
  nickname: row.nickname,
  source: row.source,
});

// The model year, if the registry gives one (its documented answer doesn't).
const YEAR_FIELDS = ['year', 'modelYear', 'yearModel', 'anio', 'ano', 'año', 'añoModelo'];
const yearFrom = (...sources) => {
  for (const source of sources) {
    for (const field of YEAR_FIELDS) {
      const n = Number(source?.[field]);
      if (Number.isInteger(n) && n >= MIN_VEHICLE_YEAR && n <= maxVehicleYear()) return n;
    }
  }
  return null;
};

async function lookup(sql, userId, body, res) {
  const plate = cleanPlate(body.plate);
  if (!plate) return res.status(400).json({ error: 'invalid_plate' });

  const apiKey = process.env.VERIFIK_API_KEY;
  if (!apiKey) return res.status(503).json({ error: 'lookup_unavailable' });
  if (await blockUnconfirmed(sql, userId, res)) return undefined;

  const hour = await countHit(sql, `plate:hour:${userId}`, HOUR);
  const day = await countHit(sql, `plate:day:${userId}`, DAY);
  if ((hour !== null && hour > PER_PERSON_HOUR) || (day !== null && day > PER_PERSON_DAY)) {
    return res.status(429).json({ error: 'lookup_limit' });
  }
  const everyone = await countHit(sql, 'plate:everyone', DAY);
  if (everyone !== null && everyone > EVERYONE_DAY) {
    console.error('Daily plate lookup cap reached');
    return res.status(503).json({ error: 'lookup_unavailable' });
  }

  try {
    const url = new URL('https://api.verifik.co/v2/cr/vehicle');
    url.searchParams.set('plate', plate);
    const upstream = await fetch(url.toString(), {
      method: 'GET',
      headers: { Accept: 'application/json', Authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.timeout(15000),
    });
    if (upstream.status === 404) return res.status(404).json({ error: 'not_found' });
    if (!upstream.ok) {
      console.error('Verifik plate lookup failed', upstream.status, (await upstream.text().catch(() => '')).slice(0, 300));
      // 401/402/403 mean our key or account is the problem, not the plate.
      if ([401, 402, 403].includes(upstream.status)) return res.status(503).json({ error: 'lookup_unavailable' });
      return res.status(502).json({ error: 'lookup_failed' });
    }

    const data = (await upstream.json())?.data;
    const description = typeof data?.vehicle === 'string' ? data.vehicle.trim() : '';
    if (!description) return res.status(404).json({ error: 'not_found' });

    const { make, model, trim } = parseVehicleText(description);
    return res.status(200).json({
      plate,
      make,
      model,
      trim: trim || null,
      year: yearFrom(data.dataVehicle, data),
      engine: litersFromCc(data.dataVehicle?.engineDisplacement),
      drivetrain: drivetrainFromRegistry(data.dataVehicle?.traction),
      description,
    });
  } catch (err) {
    console.error('Verifik plate lookup error', err.message);
    return res.status(502).json({ error: 'lookup_failed' });
  }
}

export default async function handler(req, res) {
  const userId = await getActiveUserId(req);
  if (!userId) return res.status(401).json({ error: 'Not authenticated' });
  const sql = getSql();

  if (req.method === 'GET') {
    const rows = await sql`SELECT * FROM user_vehicles WHERE user_id = ${userId} ORDER BY created_at`;
    return res.status(200).json({ vehicles: rows.map(toPublicVehicle) });
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const body = typeof req.body === 'object' && req.body ? req.body : {};

  if (body.action === 'lookup') return lookup(sql, userId, body, res);

  if (body.action === 'add' || body.action === 'update') {
    const cleaned = cleanVehicle(body.vehicle);
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    const v = cleaned.value;

    try {
      if (body.action === 'add') {
        const count = (await sql`SELECT count(*)::int AS n FROM user_vehicles WHERE user_id = ${userId}`)[0].n;
        if (count >= MAX_GARAGE_VEHICLES) return res.status(409).json({ error: 'GARAGE_FULL' });
        const rows = await sql`
          INSERT INTO user_vehicles (id, user_id, plate, make, model, year, trim, engine, drivetrain, nickname, source)
          VALUES (${`veh_${randomUUID()}`}, ${userId}, ${v.plate}, ${v.make}, ${v.model}, ${v.year}, ${v.trim}, ${v.engine}, ${v.drivetrain}, ${v.nickname},
                  ${body.source === 'plate' ? 'plate' : 'manual'})
          RETURNING *
        `;
        return res.status(201).json(toPublicVehicle(rows[0]));
      }

      const id = typeof body.id === 'string' ? body.id : '';
      const rows = await sql`
        UPDATE user_vehicles SET plate = ${v.plate}, make = ${v.make}, model = ${v.model}, year = ${v.year}, trim = ${v.trim},
          engine = ${v.engine}, drivetrain = ${v.drivetrain}, nickname = ${v.nickname}
        WHERE id = ${id} AND user_id = ${userId}
        RETURNING *
      `;
      if (!rows[0]) return res.status(404).json({ error: 'Vehicle not found' });
      return res.status(200).json(toPublicVehicle(rows[0]));
    } catch (err) {
      if (err.code === UNIQUE_VIOLATION) return res.status(409).json({ error: 'ALREADY_IN_GARAGE' });
      throw err;
    }
  }

  if (body.action === 'remove') {
    const id = typeof body.id === 'string' ? body.id : '';
    const rows = await sql`DELETE FROM user_vehicles WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
    if (!rows[0]) return res.status(404).json({ error: 'Vehicle not found' });
    return res.status(200).json({ id });
  }

  return res.status(400).json({ error: 'INVALID_REQUEST' });
}
