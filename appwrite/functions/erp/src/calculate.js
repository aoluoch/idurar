const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export const calculate = {
  add: (a, b) => round2(Number(a || 0) + Number(b || 0)),
  sub: (a, b) => round2(Number(a || 0) - Number(b || 0)),
  multiply: (a, b) => round2(Number(a || 0) * Number(b || 0)),
};

export const asId = (value) => {
  if (!value) return value;
  if (typeof value === 'string') return value;
  return value._id || value.$id || String(value);
};

export const toIso = (value) => {
  if (!value) return value;
  if (typeof value === 'string') return new Date(value).toISOString();
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
};
