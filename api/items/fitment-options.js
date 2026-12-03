import { getSql } from '../_lib/db.js';
import { AVAILABLE, vehicleFilter, fitmentConditions } from '../_lib/catalog.js';
import { VEHICLE_CATEGORY, maxVehicleYear } from '../../src/data/vehicles.js';

// The choices in the vehicle filter, from the parts that are for sale now:
// every make, then (once a make is chosen) its models, years, trims, engine
// sizes and drivetrains. The same for everyone, so the host may keep it briefly.
//   GET ?fmake=&fmodel=&fyear=
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  res.setHeader('Cache-Control', 'public, s-maxage=10, stale-while-revalidate=30');

  const sql = getSql();
  const base = `FROM items, jsonb_array_elements(items.fitments) f WHERE ${AVAILABLE} AND items.category = '${VEHICLE_CATEGORY}'`;
  const out = { makes: [], models: [], years: [], trims: [], engines: [], drivetrains: [] };

  try {
    out.makes = (await sql.query(`SELECT DISTINCT f->>'make' AS v ${base} ORDER BY 1`)).map((r) => r.v);

    const filter = vehicleFilter(req.query);
    if (!filter) return res.status(200).json(out);

    // What each list offers depends on the choices above it, never on itself.
    const list = async (column, only, { numeric = false } = {}) => {
      const params = [];
      const add = (value) => { params.push(value); return `$${params.length}`; };
      const conditions = fitmentConditions(filter, add, only);
      const rows = await sql.query(
        `SELECT DISTINCT ${column} AS v ${base} AND ${conditions} AND ${column} IS NOT NULL ORDER BY 1`,
        params,
      );
      return rows.map((r) => (numeric ? Number(r.v) : r.v));
    };

    out.models = await list(`f->>'model'`, []);
    out.trims = await list(`f->>'trim'`, ['model', 'year']);
    out.engines = await list(`(f->>'engine')::numeric`, ['model', 'year'], { numeric: true });
    out.drivetrains = await list(`f->>'drivetrain'`, ['model', 'year']);

    const params = [];
    const add = (value) => { params.push(value); return `$${params.length}`; };
    const years = await sql.query(
      `SELECT DISTINCT y
       FROM items, jsonb_array_elements(items.fitments) f,
         generate_series(COALESCE((f->>'yearFrom')::int, 1990), COALESCE((f->>'yearTo')::int, ${maxVehicleYear()})) y
       WHERE ${AVAILABLE} AND items.category = '${VEHICLE_CATEGORY}' AND ${fitmentConditions(filter, add, ['model'])}
       ORDER BY y DESC`,
      params,
    );
    out.years = years.map((r) => Number(r.y));
  } catch (err) {
    // Before sql/030 there are no fitments to list.
    console.error('Fitment options unavailable (has sql/030 been run?):', err.message);
  }
  return res.status(200).json(out);
}
