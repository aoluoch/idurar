import { ID, Query } from 'appwrite';
import { databases } from './client';
import { IDS } from './ids';
import { KENYA_PAYMENT_MODE_RECORDS, KENYA_TAX_RECORDS } from '@/settings/kenya';

const DB = IDS.database;
const SETTINGS = IDS.collections.settings;

export const CATALOG = {
  taxes: {
    category: 'taxes',
    defaults: KENYA_TAX_RECORDS,
    keyPrefix: 'tax_',
  },
  paymentMode: {
    category: 'payment_modes',
    defaults: KENYA_PAYMENT_MODE_RECORDS,
    keyPrefix: 'pm_',
  },
};

export function isCatalogEntity(entity) {
  return Boolean(CATALOG[entity]);
}

export function localCatalogDefaults(entity) {
  const spec = CATALOG[entity];
  if (!spec) return [];
  return spec.defaults.map((record, index) => ({
    ...record,
    _id: `${spec.keyPrefix}local_${index}`,
    removed: false,
  }));
}

function parseRecord(doc) {
  let extra = {};
  try {
    extra = JSON.parse(doc.settingValue || '{}');
  } catch {
    extra = {};
  }
  return {
    ...extra,
    _id: doc.$id,
    enabled: doc.enabled,
    removed: doc.removed,
    settingKey: doc.settingKey,
    settingCategory: doc.settingCategory,
  };
}

function matchesQuery(items, options = {}) {
  const q = String(options.q || '').toLowerCase().trim();
  if (!q) return items;
  const fields = String(options.fields || 'name,taxName,description')
    .split(',')
    .map((field) => field.trim())
    .filter(Boolean);
  return items.filter((doc) =>
    fields.some((field) => String(doc[field] || '').toLowerCase().includes(q))
  );
}

async function listSettings() {
  const response = await databases.listDocuments(DB, SETTINGS, [Query.limit(100)]);
  return response.documents || [];
}

async function listCategory(category) {
  const docs = await listSettings();
  return docs
    .filter((doc) => doc.settingCategory === category && doc.removed !== true)
    .map(parseRecord);
}

export async function seedCatalog(entity) {
  const spec = CATALOG[entity];
  const created = [];
  for (const record of spec.defaults) {
    const id = ID.unique();
    const doc = await databases.createDocument(DB, SETTINGS, id, {
      settingCategory: spec.category,
      settingKey: `${spec.keyPrefix}${id}`,
      settingValue: JSON.stringify(record),
      valueType: 'string',
      enabled: record.enabled !== false,
      removed: false,
      isPrivate: false,
      isCoreSetting: false,
    });
    created.push(parseRecord(doc));
  }
  return created;
}

export async function listCatalog(entity, options = {}) {
  const spec = CATALOG[entity];
  if (!spec) return [];

  try {
    let items = await listCategory(spec.category);
    if (!items.length) {
      try {
        items = await seedCatalog(entity);
      } catch {
        items = localCatalogDefaults(entity);
      }
    }
    return matchesQuery(items, options);
  } catch {
    return matchesQuery(localCatalogDefaults(entity), options);
  }
}

export async function readCatalog(id) {
  try {
    const doc = await databases.getDocument(DB, SETTINGS, id);
    if (doc.removed) return null;
    return parseRecord(doc);
  } catch {
    const local = Object.keys(CATALOG)
      .flatMap((entity) => localCatalogDefaults(entity))
      .find((item) => item._id === id);
    return local || null;
  }
}

export async function createCatalog(entity, data = {}) {
  const spec = CATALOG[entity];
  const id = ID.unique();
  const payload = { ...data };
  delete payload._id;
  delete payload.removed;
  delete payload.settingKey;
  const doc = await databases.createDocument(DB, SETTINGS, id, {
    settingCategory: spec.category,
    settingKey: `${spec.keyPrefix}${id}`,
    settingValue: JSON.stringify(payload),
    valueType: 'string',
    enabled: payload.enabled !== false,
    removed: false,
    isPrivate: false,
    isCoreSetting: false,
  });
  return parseRecord(doc);
}

export async function updateCatalog(id, data = {}) {
  if (String(id).includes('local_')) {
    return { ...data, _id: id };
  }
  const current = await databases.getDocument(DB, SETTINGS, id);
  let extra = {};
  try {
    extra = JSON.parse(current.settingValue || '{}');
  } catch {
    extra = {};
  }
  const next = { ...extra, ...data };
  delete next._id;
  delete next.settingKey;
  delete next.removed;
  const doc = await databases.updateDocument(DB, SETTINGS, id, {
    settingValue: JSON.stringify(next),
    enabled: next.enabled !== undefined ? Boolean(next.enabled) : current.enabled,
  });
  return parseRecord(doc);
}

export async function deleteCatalog(id) {
  if (String(id).includes('local_')) {
    return { _id: id, removed: true };
  }
  const doc = await databases.updateDocument(DB, SETTINGS, id, { removed: true });
  return parseRecord(doc);
}
