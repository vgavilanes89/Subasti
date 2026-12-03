import { formatCedulaJuridica, nameKey } from '../../src/data/business.js';

// What anyone may see of a business.
export const toPublicBusiness = (row) => ({
  name: row.display_name,
  legalName: row.legal_name,
  cedulaJuridica: formatCedulaJuridica(row.cedula_juridica),
  description: row.description || '',
  website: row.website || null,
  phone: row.phone || null,
});

// What the owner sees: the same, plus where it stands.
export const toOwnBusiness = (row) => ({ ...toPublicBusiness(row), status: row.status });

// A person's business, or null. Reading it never breaks the page it is for
// (the table may not exist yet while a deploy and its migration are in flight).
export async function loadBusiness(sql, userId, { activeOnly = true } = {}) {
  try {
    const rows = await sql`SELECT * FROM businesses WHERE user_id = ${String(userId)}`;
    const row = rows[0];
    return row && (!activeOnly || row.status === 'active') ? row : null;
  } catch {
    return null;
  }
}

// Is this (personal) profile name the name of a business? Checked when someone
// signs up or renames themselves, so a personal name can't pose as a business.
export async function matchesBusinessName(sql, profileName, exceptUserId = '') {
  try {
    const rows = await sql`SELECT 1 FROM businesses WHERE name_key = ${nameKey(profileName)} AND user_id <> ${String(exceptUserId)} LIMIT 1`;
    return Boolean(rows[0]);
  } catch {
    return false;
  }
}
