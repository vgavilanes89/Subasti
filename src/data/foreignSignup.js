// Sign-up for people without a Costa Rican cédula: what they may send, checked the
// same way in the browser and on the server.
import { isCountry, dialCodeOf, countryName } from './countries.js';

export const DOCUMENT_TYPES = ['passport', 'national_id', 'residence_permit', 'other'];

// What the account's "cédula" holds for someone without one. It can never equal
// a real cédula (those are digits only).
export const foreignDocumentKey = (country, number) => `EXT-${country}-${number}`;
export const FOREIGN_KEY_PATTERN = /^EXT-[A-Z]{2}-[A-Z0-9]{5,20}$/;

const controlChars = /[\u0000-\u001F\u007F]/g;
const oneLine = (value) => String(value ?? '').replace(controlChars, ' ').replace(/\s+/g, ' ').trim();

// The part of a sign-up request that isn't the password. Returns { value } or { error }.
export function cleanForeignSignup(input) {
  const body = input && typeof input === 'object' ? input : {};

  const documentType = DOCUMENT_TYPES.includes(body.documentType) ? body.documentType : null;
  if (!documentType) return { error: 'INVALID_DOCUMENT_TYPE' };
  const documentCountry = String(body.documentCountry || '').toUpperCase();
  if (!isCountry(documentCountry) || documentCountry === 'CR') return { error: 'INVALID_DOCUMENT_COUNTRY' };
  const documentNumber = String(body.documentNumber ?? '').replace(/[\s-]/g, '').toUpperCase();
  if (!/^[A-Z0-9]{5,20}$/.test(documentNumber)) return { error: 'INVALID_DOCUMENT_NUMBER' };

  const realName = oneLine(body.realName);
  if (realName.length < 3 || realName.length > 100 || !/\p{L}/u.test(realName)) return { error: 'INVALID_NAME' };

  const profileName = oneLine(body.profileName);
  if (!/^[a-zA-Z0-9]{3,30}$/.test(profileName)) return { error: 'INVALID_PROFILE_NAME' };

  const email = oneLine(body.email).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { error: 'INVALID_EMAIL' };

  const phoneCountry = String(body.phoneCountry || '').toUpperCase();
  const countryCode = dialCodeOf(phoneCountry);
  if (!countryCode) return { error: 'INVALID_PHONE' };
  const phone = String(body.phone ?? '').replace(/[\s()-]/g, '');
  if (!/^\d{6,15}$/.test(phone)) return { error: 'INVALID_PHONE' };

  const residenceCountry = String(body.residenceCountry || '').toUpperCase();
  if (!isCountry(residenceCountry)) return { error: 'INVALID_COUNTRY' };
  const city = oneLine(body.city);
  if (city.length < 2 || city.length > 100) return { error: 'INVALID_CITY' };

  return {
    value: {
      documentType, documentCountry, documentNumber, realName, profileName, email, countryCode, phone, city,
      residenceCountry, residenceCountryName: countryName(residenceCountry, 'en'),
      cedula: foreignDocumentKey(documentCountry, documentNumber),
    },
  };
}
