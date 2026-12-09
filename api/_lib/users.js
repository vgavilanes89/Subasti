import { checkPassword } from '../../src/lib/passwordPolicy.js';
import { isUnconfirmed } from './emailConfirm.js';
import { FOREIGN_KEY_PATTERN } from '../../src/data/foreignSignup.js';
import { staffRoleOf, permissionsOf } from '../../src/data/staffRoles.js';
export function toPublicUser(row) {
  return {
    id: String(row.id),
    accountNumber: row.account_number,
    cedula: row.cedula,
    realName: row.real_name,
    profileName: row.profile_name,
    email: row.email,
    countryCode: row.country_code,
    phone: row.phone,
    province: row.province,
    city: row.city,
    isAdmin: row.is_admin,
    // For staff: their role and what they may do in the admin panel.
    staffRole: staffRoleOf(row),
    permissions: permissionsOf(row),
    isSuspended: row.is_suspended,
    emailUnconfirmed: isUnconfirmed(row),
    returnPolicy: row.return_policy,
    avatarUrl: row.avatar_url || null,
    createdAt: row.created_at ? new Date(row.created_at).getTime() : null,
    // Whether (and when) someone confirmed this person's identity.
    idVerified: Boolean(row.id_verified_at),
    idVerifiedAt: row.id_verified_at ? new Date(row.id_verified_at).getTime() : null,
    savedAddresses: [],
    savedPayments: [],
    reviews: [],
  };
}

// Unlike toPublicUser (returned only to the account's own owner via
// login/me/signup), this is served to ANY visitor looking at a seller's item
// or profile page — so it excludes cedula, email, phone and account number.
// returnPolicy is included on purpose: it's meant for buyers to read.
// `salesCount` (finished sales) is counted by the caller. The trust signals
// buyers see: how long they have been here, how many sales they have completed,
// and whether their identity was confirmed.
export function toPublicProfile(row, { salesCount = 0 } = {}) {
  return {
    id: String(row.id),
    profileName: row.profile_name,
    city: row.city,
    province: row.province,
    isAdmin: row.is_admin,
    returnPolicy: row.return_policy,
    avatarUrl: row.avatar_url || null,
    memberSince: row.created_at ? new Date(row.created_at).getTime() : null,
    salesCount,
    idVerified: Boolean(row.id_verified_at),
    reviews: [],
  };
}

export function generateAccountNumber() {
  const digits = Math.floor(10000000 + Math.random() * 90000000);
  return `SUB-${digits}`;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const PROFILE_NAME_REGEX = /^[a-zA-Z0-9]{3,30}$/;

// Trims/normalizes raw signup fields into the shape stored in the DB.
export function parseSignupInput(body) {
  return {
    cedula: typeof body.cedula === 'string' ? body.cedula.replace(/[\s-]/g, '') : '',
    realName: typeof body.realName === 'string' ? body.realName.trim() : '',
    profileName: typeof body.profileName === 'string' ? body.profileName.trim() : '',
    email: typeof body.email === 'string' ? body.email.trim().toLowerCase() : '',
    password: typeof body.password === 'string' ? body.password : '',
    countryCode: typeof body.countryCode === 'string' ? body.countryCode.trim() : '',
    phone: typeof body.phone === 'string' ? body.phone.trim() : '',
    province: typeof body.province === 'string' ? body.province.trim() : '',
    city: typeof body.city === 'string' ? body.city.trim() : '',
  };
}

// Shared by signup (plus a password check) and admin profile edits (no
// password — that's a separate, more sensitive action with its own flow).
export function validateProfileFields(fields) {
  // A cédula, or the key kept for someone who signed up with a foreign document.
  if (!/^\d{9,12}$/.test(fields.cedula) && !FOREIGN_KEY_PATTERN.test(fields.cedula)) return 'Invalid cédula format';
  if (!fields.realName || fields.realName.length > 200) return 'Invalid full name';
  if (!PROFILE_NAME_REGEX.test(fields.profileName)) return 'Invalid profile name';
  if (!EMAIL_REGEX.test(fields.email) || fields.email.length > 200) return 'Invalid email';
  if (!/^\+\d{1,4}$/.test(fields.countryCode)) return 'Invalid country code';
  if (!fields.phone || fields.phone.length > 30) return 'Invalid phone number';
  if (!fields.province || fields.province.length > 100) return 'Invalid province';
  if (!fields.city || fields.city.length > 100) return 'Invalid city';
  return null;
}

export function validateSignupInput(fields) {
  const profileError = validateProfileFields(fields);
  if (profileError) return profileError;
  // The site-wide password policy (src/lib/passwordPolicy.js); `password` is checked
  // against this person's own details too.
  if (!checkPassword(fields.password, fields).ok) return 'WEAK_PASSWORD';
  return null;
}
