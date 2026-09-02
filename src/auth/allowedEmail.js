export const ALLOWED_EMAIL = 'aoluoch271@gmail.com';

export function normalizeEmail(email) {
  return String(email || '')
    .trim()
    .toLowerCase();
}

export function isAllowedEmail(email) {
  return normalizeEmail(email) === ALLOWED_EMAIL;
}
