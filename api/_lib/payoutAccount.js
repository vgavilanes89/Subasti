// Costa Rican IBANs are 22 characters: "CR" + 2 check digits + 18 digits.
const CR_IBAN_REGEX = /^CR\d{20}$/;

// Standard IBAN mod-97 check — catches typos before they reach an admin
// sending real money to the wrong account.
export function isValidIban(iban) {
  if (!CR_IBAN_REGEX.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  const numeric = rearranged.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
  let remainder = 0;
  for (const digit of numeric) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

// Who owns the destination account, in the form ONVO's transfers want:
// '0' cédula (01-1393-1919), '1' DIMEX (12 digits), '3' cédula jurídica
// (3-101-212393), '6' foreign document (a 9 followed by up to 17 letters/digits).
export function normalizeHolderId(type, number) {
  const raw = typeof number === 'string' ? number.trim() : '';
  const digits = raw.replace(/\D/g, '');
  if (type === '0') {
    const d = digits.length === 9 ? `0${digits}` : digits;
    return /^0\d{9}$/.test(d) ? { type, number: `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}` } : null;
  }
  if (type === '1') return /^1\d{11}$/.test(digits) ? { type, number: digits } : null;
  if (type === '3') return /^3\d{9}$/.test(digits) ? { type, number: `3-${digits.slice(1, 4)}-${digits.slice(4)}` } : null;
  if (type === '6') {
    const doc = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
    return /^[A-Z0-9]{1,17}$/.test(doc) ? { type, number: `9${doc}` } : null;
  }
  return null;
}

// Returns { value } on success or { error } with a stable code the client
// can translate.
export function parsePayoutAccount(body) {
  const method = body.method === 'sinpe' ? 'sinpe' : body.method === 'bank' ? 'bank' : null;
  if (!method) return { error: 'INVALID_METHOD' };

  const holderName = typeof body.holderName === 'string' ? body.holderName.trim().slice(0, 100) : '';
  if (holderName.length < 3) return { error: 'INVALID_HOLDER_NAME' };

  if (method === 'bank') {
    const bankName = typeof body.bankName === 'string' ? body.bankName.trim().slice(0, 80) : '';
    if (!bankName) return { error: 'INVALID_BANK_NAME' };
    const iban = typeof body.iban === 'string' ? body.iban.replace(/[\s-]/g, '').toUpperCase() : '';
    if (!isValidIban(iban)) return { error: 'INVALID_IBAN' };
    // Needed to pay by bank transfer through ONVO. Optional here so accounts
    // saved before it existed still validate; an account without it is paid by hand.
    let holderId = { type: null, number: null };
    if (body.holderIdType || body.holderIdNumber) {
      holderId = normalizeHolderId(String(body.holderIdType), body.holderIdNumber);
      if (!holderId) return { error: 'INVALID_HOLDER_ID' };
    }
    return { value: { method, holderName, bankName, iban, sinpePhone: null, holderIdType: holderId.type, holderIdNumber: holderId.number } };
  }

  const digits = typeof body.sinpePhone === 'string' ? body.sinpePhone.replace(/\D/g, '') : '';
  const sinpePhone = digits.length === 11 && digits.startsWith('506') ? digits.slice(3) : digits;
  if (!/^\d{8}$/.test(sinpePhone)) return { error: 'INVALID_SINPE_PHONE' };
  return { value: { method, holderName, bankName: null, iban: null, sinpePhone, holderIdType: null, holderIdNumber: null } };
}

export function toPublicPayoutAccount(row) {
  if (!row) return null;
  return {
    method: row.method,
    holderName: row.holder_name,
    bankName: row.bank_name || '',
    iban: row.iban || '',
    sinpePhone: row.sinpe_phone || '',
    holderIdType: row.holder_id_type || '',
    holderIdNumber: row.holder_id_number || '',
    updatedAt: row.updated_at ? new Date(row.updated_at).getTime() : null,
  };
}
