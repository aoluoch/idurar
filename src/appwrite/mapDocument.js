export const JSON_FIELDS = ['items', 'files'];

export function mapDocument(doc) {
  if (!doc) return doc;
  const { $id, $createdAt, $updatedAt, $permissions, $databaseId, $collectionId, ...rest } = doc;
  const mapped = {
    ...rest,
    _id: $id,
    created: $createdAt,
    updated: $updatedAt,
  };
  for (const field of JSON_FIELDS) {
    if (typeof mapped[field] === 'string') {
      try {
        mapped[field] = JSON.parse(mapped[field]);
      } catch {
        mapped[field] = [];
      }
    }
  }
  if (mapped.client && typeof mapped.client === 'object' && mapped.client.$id) {
    mapped.client = mapDocument(mapped.client);
  }
  if (mapped.invoice && typeof mapped.invoice === 'object' && mapped.invoice.$id) {
    mapped.invoice = mapDocument(mapped.invoice);
  }
  return mapped;
}

export function mapDocuments(docs = []) {
  return docs.map(mapDocument);
}

export function decodeSettingValue(settingValue, valueType) {
  if (valueType === 'boolean') {
    if (typeof settingValue === 'boolean') return settingValue;
    return settingValue === 'true';
  }
  if (valueType === 'number') {
    const n = Number(settingValue);
    return Number.isNaN(n) ? 0 : n;
  }
  if (valueType === 'array') {
    if (Array.isArray(settingValue)) return settingValue;
    try {
      return JSON.parse(settingValue);
    } catch {
      return [];
    }
  }
  if (settingValue === 'null') return null;
  return settingValue;
}

export function encodeSettingValue(settingValue, valueType) {
  if (settingValue === null || settingValue === undefined) return '';
  if (valueType === 'array' || typeof settingValue === 'object') {
    return JSON.stringify(settingValue);
  }
  return String(settingValue);
}

export function mapSetting(doc) {
  const mapped = mapDocument(doc);
  mapped.settingValue = decodeSettingValue(mapped.settingValue, mapped.valueType);
  return mapped;
}

export function toIso(value) {
  if (!value) return value;
  if (typeof value === 'string') {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString();
  }
  if (typeof value?.toISOString === 'function') return value.toISOString();
  return new Date(value).toISOString();
}

export function asId(value) {
  if (!value) return value;
  if (typeof value === 'string') return value;
  return value._id || value.$id;
}
