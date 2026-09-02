import { ID, Query, ExecutionMethod } from 'appwrite';
import { account, databases, storage, functions, restoreSessionSecret } from '@/appwrite/client';
import { IDS, COLLECTIONS, ENTITY_COLLECTION, BUCKETS } from '@/appwrite/ids';
import {
  isCatalogEntity,
  listCatalog,
  readCatalog,
  createCatalog,
  updateCatalog,
  deleteCatalog,
  localCatalogDefaults,
} from '@/appwrite/catalog';
import {
  mapDocument,
  mapDocuments,
  mapSetting,
  encodeSettingValue,
  asId,
  toIso,
} from '@/appwrite/mapDocument';
import { fileViewUrl } from '@/appwrite/files';
import { getAccountUser, mapAccount, clearAccountCache } from '@/appwrite/authUser';
import { isAllowedEmail } from '@/auth/allowedEmail';
import { notifyError, notifySuccess as toastSuccess } from '@/utils/notify';
import store from '@/redux/store';
import * as authActionTypes from '@/redux/auth/types';
import * as authService from '@/auth';

const FUNCTION_WRITE = new Set(['invoice', 'payment']);
const FUNCTION_SUMMARY = new Set(['invoice', 'payment', 'client']);
const DATE_FIELDS = ['date', 'expiredDate'];
const DB = IDS.database;

function listDocs(collectionId, queries = []) {
  return databases.listDocuments(DB, collectionId, queries);
}
function getDoc(collectionId, id) {
  return databases.getDocument(DB, collectionId, id);
}
function createDoc(collectionId, data, documentId = ID.unique()) {
  return databases.createDocument(DB, collectionId, documentId, data);
}
function updateDoc(collectionId, id, data) {
  return databases.updateDocument(DB, collectionId, id, data);
}

function notifySuccess(message, enabled) {
  if (!enabled) return;
  toastSuccess({
    message: 'Request success',
    description: message,
  });
}

function notifyFail(message) {
  notifyError({
    message: 'Request error',
    description: message,
  });
}

function handleExpired() {
  const path = window.location.pathname;
  if (path === '/login' || path === '/logout' || path.startsWith('/forgetpassword') || path.startsWith('/resetpassword')) {
    return;
  }
  restoreSessionSecret();
  store.dispatch({ type: authActionTypes.LOGOUT_SUCCESS });
  authService.logout();
  window.location.href = '/logout';
}

function paginate(items, options = {}) {
  const page = Number(options.page) || 1;
  const size = Number(options.items) || 10;
  const start = (page - 1) * size;
  const result = items.slice(start, start + size);
  return {
    success: true,
    result,
    pagination: {
      page,
      pages: Math.ceil(items.length / size) || 1,
      count: items.length,
    },
    message: items.length ? 'Successfully found all documents' : 'Collection is Empty',
  };
}

function wrapError(error, { notify = true } = {}) {
  const code = error?.code;
  const message = error?.message || 'Request failed';
  if (code === 401) {
    handleExpired();
    return { success: false, result: null, message, jwtExpired: true };
  }
  if (notify) notifyFail(message);
  return { success: false, result: null, message };
}

function asObject(jsonData = {}) {
  if (jsonData instanceof FormData) {
    const object = {};
    jsonData.forEach((value, key) => {
      object[key] = value;
    });
    return object;
  }
  return { ...jsonData };
}

function serializeDates(data) {
  for (const key of DATE_FIELDS) {
    if (data[key]) data[key] = toIso(data[key]);
  }
  return data;
}

function toWritePayload(jsonData) {
  const data = asObject(jsonData);
  delete data._id;
  delete data.$id;
  delete data.$createdAt;
  delete data.$updatedAt;
  delete data.$permissions;
  delete data.$databaseId;
  delete data.$collectionId;
  delete data.created;
  delete data.updated;
  if (data.client && typeof data.client === 'object') data.client = asId(data.client);
  if (data.invoice && typeof data.invoice === 'object') data.invoice = asId(data.invoice);
  if (Array.isArray(data.items)) data.items = JSON.stringify(data.items);
  if (Array.isArray(data.files)) data.files = JSON.stringify(data.files);
  if (Array.isArray(data.payment) && data.payment[0] && typeof data.payment[0] === 'object') {
    data.payment = data.payment.map((item) => asId(item));
  }
  return serializeDates(data);
}

function collectionFor(entity) {
  return ENTITY_COLLECTION[entity];
}

async function callErp(payload) {
  const execution = await functions.createExecution(
    IDS.functionErp,
    JSON.stringify(payload),
    false,
    '/',
    ExecutionMethod.POST
  );
  let data;
  try {
    data = JSON.parse(execution.responseBody || '{}');
  } catch {
    data = { success: false, result: null, message: execution.responseBody || 'Function error' };
  }
  const statusCode = execution.responseStatusCode || execution.statusCode;
  if (data.success === false || (statusCode && statusCode >= 400 && data.success !== true)) {
    return {
      success: false,
      result: data.result ?? null,
      message: data.message || 'Function error',
    };
  }
  return data;
}

async function expandDocs(entity, docs) {
  const list = Array.isArray(docs) ? docs : [docs];
  if (!list.length || (entity !== 'invoice' && entity !== 'payment')) {
    return Array.isArray(docs) ? mapDocuments(list) : mapDocument(docs);
  }

  const clientIds = new Set();
  const invoiceIds = new Set();
  for (const doc of list) {
    if (doc.client && typeof doc.client === 'string') clientIds.add(doc.client);
    if (entity === 'payment' && doc.invoice && typeof doc.invoice === 'string') {
      invoiceIds.add(doc.invoice);
    }
  }

  const clients = {};
  const invoices = {};
  await Promise.all(
    [...clientIds].map(async (id) => {
      try {
        clients[id] = mapDocument(await getDoc(COLLECTIONS.clients, id));
      } catch {
        clients[id] = { _id: id };
      }
    })
  );
  await Promise.all(
    [...invoiceIds].map(async (id) => {
      try {
        const invoice = mapDocument(await getDoc(COLLECTIONS.invoices, id));
        if (typeof invoice.client === 'string' && clients[invoice.client]) {
          invoice.client = clients[invoice.client];
        } else if (typeof invoice.client === 'string') {
          try {
            invoice.client = mapDocument(await getDoc(COLLECTIONS.clients, invoice.client));
          } catch {
            invoice.client = { _id: invoice.client };
          }
        }
        invoices[id] = invoice;
      } catch {
        invoices[id] = { _id: id };
      }
    })
  );

  const mapped = list.map((doc) => {
    const item = mapDocument(doc);
    if (typeof doc.client === 'string') item.client = clients[doc.client] || { _id: doc.client };
    if (entity === 'payment' && typeof doc.invoice === 'string') {
      item.invoice = invoices[doc.invoice] || { _id: doc.invoice };
      if (!item.client && item.invoice?.client) item.client = item.invoice.client;
    }
    return item;
  });
  return Array.isArray(docs) ? mapped : mapped[0];
}

function sortQueries(options = {}) {
  const sortBy = !options.sortBy || options.sortBy === 'enabled' || options.sortBy === 'desc' || options.sortBy === 'asc'
    ? '$createdAt'
    : options.sortBy;
  const descending = options.sortValue === 1 || options.sortValue === '1' || options.sort === 'asc' ? false : true;
  return [descending ? Query.orderDesc(sortBy) : Query.orderAsc(sortBy)];
}

function filterQueries(options = {}) {
  const queries = [Query.equal('removed', false)];
  if (options.filter && options.equal !== undefined && options.equal !== '' && options.equal !== null) {
    queries.push(Query.equal(options.filter, options.equal));
  }
  if (options.enabled !== undefined) {
    queries.push(Query.equal('enabled', options.enabled === true || options.enabled === 'true'));
  }
  if (options.q && options.fields) {
    const fields = String(options.fields).split(',').map((f) => f.trim()).filter(Boolean);
    const searchQueries = fields.map((field) => Query.contains(field, options.q));
    if (searchQueries.length === 1) queries.push(searchQueries[0]);
    else if (searchQueries.length > 1) queries.push(Query.or(searchQueries));
  }
  return queries;
}

async function uploadFile(bucketId, file) {
  const created = await storage.createFile(bucketId, ID.unique(), file);
  return { fileId: created.$id, url: fileViewUrl(bucketId, created.$id) };
}

async function updateAdminProfile(jsonData) {
  const data = asObject(jsonData);
  const user = await getAccountUser();
  const prefs = { ...(user.prefs || {}) };
  if (data.file instanceof File) {
    const uploaded = await uploadFile(BUCKETS.avatars, data.file);
    prefs.photo = uploaded.url;
  } else if (data.photo instanceof File) {
    const uploaded = await uploadFile(BUCKETS.avatars, data.photo);
    prefs.photo = uploaded.url;
  }
  if (data.surname !== undefined) prefs.surname = data.surname;
  if (data.role) prefs.role = data.role;
  if (data.name) await account.updateName(data.name);
  if (data.email && data.email !== user.email) {
    await account.updateEmail(data.email, data.password || data.emailPassword || '');
  }
  await account.updatePrefs(prefs);
  clearAccountCache();
  const updated = await getAccountUser();
  return mapAccount(updated);
}

async function updateAdminPassword(jsonData) {
  const data = asObject(jsonData);
  const password = data.password;
  const passwordCheck = data.passwordCheck;
  if (!password || password !== passwordCheck) {
    return { success: false, result: null, message: 'Enter the same password twice for verification.' };
  }
  if (password.length < 8) {
    return { success: false, result: null, message: 'The password needs to be at least 8 characters long.' };
  }
  if (data.oldPassword) {
    await account.updatePassword(password, data.oldPassword);
  } else {
    await account.updatePassword(password);
  }
  return { success: true, result: {}, message: 'we update the password' };
}

async function updateSettingByKey(settingKey, settingValue, valueType) {
  const list = await listDocs(COLLECTIONS.settings, [
    Query.equal('settingKey', settingKey),
    Query.limit(1),
  ]);
  if (!list.documents.length) {
    return { success: false, result: null, message: 'No document found by this settingKey: ' + settingKey };
  }
  const current = list.documents[0];
  const updated = await updateDoc(COLLECTIONS.settings, current.$id, {
    settingValue: encodeSettingValue(settingValue, valueType || current.valueType),
  });
  return { success: true, result: mapSetting(updated), message: 'we update this document by this settingKey: ' + settingKey };
}

const request = {
  create: async ({ entity, jsonData }) => {
    try {
      if (isCatalogEntity(entity)) {
        const result = await createCatalog(entity, asObject(jsonData));
        notifySuccess('Successfully Created the document in Model', true);
        return { success: true, result, message: 'Successfully Created the document in Model ' };
      }
      if (FUNCTION_WRITE.has(entity)) {
        const data = await callErp({ action: `${entity}.create`, data: serializeDates(asObject(jsonData)) });
        if (data.success) {
          data.result = await expandDocs(entity, data.result);
          notifySuccess(data.message, true);
        } else notifyFail(data.message);
        return data;
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: null, message: `Unknown entity: ${entity}` };
      }
      const user = await getAccountUser();
      const payload = toWritePayload(jsonData);
      payload.removed = false;
      if (entity === 'client') {
        payload.enabled = payload.enabled !== false;
        payload.createdBy = user.$id;
      }
      if (entity === 'setting') {
        payload.settingValue = encodeSettingValue(payload.settingValue, payload.valueType);
        payload.enabled = payload.enabled !== false;
      }
      const created = await createDoc(collectionId, payload);
      const result = entity === 'setting' ? mapSetting(created) : mapDocument(created);
      notifySuccess('Successfully Created the document in Model', true);
      return { success: true, result, message: 'Successfully Created the document in Model ' };
    } catch (error) {
      return wrapError(error);
    }
  },

  createAndUpload: async ({ entity, jsonData }) => {
    return request.create({ entity, jsonData });
  },

  read: async ({ entity, id }) => {
    try {
      if (isCatalogEntity(entity)) {
        const result = await readCatalog(id);
        if (!result) {
          return { success: false, result: null, message: 'No document found ' };
        }
        return { success: true, result, message: 'we found this document ' };
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: null, message: `Unknown entity: ${entity}` };
      }
      const doc = await getDoc(collectionId, id);
      if (doc.removed) {
        return { success: false, result: null, message: 'No document found ' };
      }
      const result = entity === 'setting' ? mapSetting(doc) : await expandDocs(entity, doc);
      return { success: true, result, message: 'we found this document ' };
    } catch (error) {
      return wrapError(error);
    }
  },

  update: async ({ entity, id, jsonData }) => {
    try {
      if (isCatalogEntity(entity)) {
        const result = await updateCatalog(id, asObject(jsonData));
        notifySuccess('we update this document', true);
        return { success: true, result, message: 'we update this document ' };
      }
      if (entity === 'admin/profile' || entity === 'admin/profile/') {
        const result = await updateAdminProfile(jsonData);
        notifySuccess('we update this profile', true);
        return { success: true, result, message: 'we update this profile' };
      }
      if (FUNCTION_WRITE.has(entity)) {
        const data = await callErp({ action: `${entity}.update`, id, data: serializeDates(asObject(jsonData)) });
        if (data.success) {
          data.result = await expandDocs(entity, data.result);
          notifySuccess(data.message, true);
        } else notifyFail(data.message);
        return data;
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: null, message: `Unknown entity: ${entity}` };
      }
      const payload = toWritePayload(jsonData);
      if (entity === 'setting' && payload.settingValue !== undefined) {
        payload.settingValue = encodeSettingValue(payload.settingValue, payload.valueType);
      }
      const updated = await updateDoc(collectionId, id, payload);
      const result = entity === 'setting' ? mapSetting(updated) : await expandDocs(entity, updated);
      notifySuccess('we update this document', true);
      return { success: true, result, message: 'we update this document ' };
    } catch (error) {
      return wrapError(error);
    }
  },

  updateAndUpload: async ({ entity, id, jsonData }) => {
    return request.update({ entity, id, jsonData });
  },

  delete: async ({ entity, id }) => {
    try {
      if (isCatalogEntity(entity)) {
        const result = await deleteCatalog(id);
        notifySuccess('Successfully Deleted the document', true);
        return { success: true, result, message: 'Successfully Deleted the document ' };
      }
      if (FUNCTION_WRITE.has(entity)) {
        const data = await callErp({ action: `${entity}.delete`, id });
        if (data.success) notifySuccess(data.message, true);
        else notifyFail(data.message);
        return data;
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: null, message: `Unknown entity: ${entity}` };
      }
      const result = await updateDoc(collectionId, id, { removed: true });
      notifySuccess('Successfully Deleted the document', true);
      return { success: true, result: mapDocument(result), message: 'Successfully Deleted the document ' };
    } catch (error) {
      return wrapError(error);
    }
  },

  filter: async ({ entity, options = {} }) => {
    return request.listAll({ entity, options });
  },

  search: async ({ entity, options = {} }) => {
    try {
      if (isCatalogEntity(entity)) {
        const items = await listCatalog(entity, options);
        if (!items.length) {
          return { success: false, result: [], message: 'No document found by this request' };
        }
        return { success: true, result: items.slice(0, 20), message: 'Successfully found all documents' };
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: [], message: 'No document found by this request' };
      }
      const queries = [...filterQueries(options), Query.limit(20), ...sortQueries(options)];
      if (options.q && !options.fields) {
        queries.push(Query.search('name', options.q));
      }
      const response = await listDocs(collectionId, queries);
      const result = await expandDocs(entity, response.documents);
      if (!result.length) {
        return { success: false, result: [], message: 'No document found by this request' };
      }
      return { success: true, result, message: 'Successfully found all documents' };
    } catch (error) {
      if (options.q) {
        try {
          const fallback = await request.listAll({ entity, options: { ...options, q: undefined } });
          const q = String(options.q).toLowerCase();
          const fields = String(options.fields || 'name').split(',');
          const filtered = (fallback.result || []).filter((doc) =>
            fields.some((field) => String(doc[field.trim()] || '').toLowerCase().includes(q))
          );
          if (!filtered.length) {
            return { success: false, result: [], message: 'No document found by this request' };
          }
          return { success: true, result: filtered.slice(0, 20), message: 'Successfully found all documents' };
        } catch (inner) {
          return wrapError(inner, { notify: false });
        }
      }
      return wrapError(error, { notify: false });
    }
  },

  list: async ({ entity, options = {} }) => {
    try {
      if (isCatalogEntity(entity)) {
        try {
          return paginate(await listCatalog(entity, options), options);
        } catch {
          return paginate(localCatalogDefaults(entity), options);
        }
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return {
          success: true,
          result: [],
          pagination: { page: 1, pages: 0, count: 0 },
          message: 'Collection is Empty',
        };
      }
      const page = Number(options.page) || 1;
      const items = Number(options.items) || 10;
      const queries = [
        ...filterQueries(options),
        Query.limit(items),
        Query.offset((page - 1) * items),
        ...sortQueries(options),
      ];
      const response = await listDocs(collectionId, queries);
      const result = entity === 'setting' ? response.documents.map(mapSetting) : await expandDocs(entity, response.documents);
      const count = response.total;
      const pages = Math.ceil(count / items) || 1;
      return {
        success: true,
        result,
        pagination: { page, pages, count },
        message: count ? 'Successfully found all documents' : 'Collection is Empty',
      };
    } catch (error) {
      return wrapError(error, { notify: false });
    }
  },

  listAll: async ({ entity, options = {} }) => {
    try {
      if (isCatalogEntity(entity)) {
        try {
          const result = await listCatalog(entity, options);
          return {
            success: true,
            result,
            message: result.length ? 'Successfully found all documents' : 'Collection is Empty',
          };
        } catch {
          const result = localCatalogDefaults(entity);
          return { success: true, result, message: 'Successfully found all documents' };
        }
      }
      const collectionId = collectionFor(entity);
      if (!collectionId) {
        return { success: false, result: [], message: 'Collection is Empty' };
      }
      const all = [];
      let offset = 0;
      const limit = 100;
      const base = [...filterQueries(options), ...sortQueries(options)];
      while (true) {
        const response = await listDocs(collectionId, [
          ...base,
          Query.limit(limit),
          Query.offset(offset),
        ]);
        all.push(...response.documents);
        if (response.documents.length < limit) break;
        offset += limit;
      }
      const result = entity === 'setting' ? all.map(mapSetting) : await expandDocs(entity, all);
      if (!result.length) {
        return { success: false, result: [], message: 'Collection is Empty' };
      }
      return { success: true, result, message: 'Successfully found all documents' };
    } catch (error) {
      return wrapError(error, { notify: false });
    }
  },

  post: async ({ entity, jsonData }) => {
    try {
      if (entity === 'forgetpassword') {
        const email = asObject(jsonData).email;
        if (!isAllowedEmail(email)) {
          return { success: true, result: {}, message: 'Check your email address to reset your password' };
        }
        const redirect = `${window.location.origin}/resetpassword`;
        await account.createRecovery(email, redirect);
        if (email) sessionStorage.setItem('recoveryEmail', email);
        return { success: true, result: {}, message: 'Check your email address to reset your password' };
      }
      return request.create({ entity, jsonData });
    } catch (error) {
      return wrapError(error);
    }
  },

  get: async ({ entity }) => {
    if (entity?.startsWith('setting/readBySettingKey/')) {
      const settingKey = entity.split('/').pop();
      try {
        const list = await listDocs(COLLECTIONS.settings, [
          Query.equal('settingKey', settingKey),
          Query.limit(1),
        ]);
        if (!list.documents.length) {
          return { success: false, result: null, message: 'No document found' };
        }
        return { success: true, result: mapSetting(list.documents[0]), message: 'we found this document' };
      } catch (error) {
        return wrapError(error);
      }
    }
    return request.listAll({ entity });
  },

  patch: async ({ entity, jsonData }) => {
    try {
      if (entity === 'admin/profile/password/' || entity === 'admin/profile/password') {
        const data = await updateAdminPassword(jsonData);
        if (data.success) notifySuccess(data.message, true);
        else notifyFail(data.message);
        return data;
      }
      if (entity === 'setting/updateManySetting' || entity?.endsWith('/updateManySetting')) {
        const { settings = [] } = asObject(jsonData);
        for (const setting of settings) {
          const result = await updateSettingByKey(setting.settingKey, setting.settingValue);
          if (!result.success) return result;
        }
        notifySuccess('we update all settings', true);
        return { success: true, result: [], message: 'we update all settings' };
      }
      if (entity?.includes('updateBySettingKey/')) {
        const settingKey = entity.split('updateBySettingKey/')[1];
        const { settingValue } = asObject(jsonData);
        const data = await updateSettingByKey(settingKey, settingValue);
        if (data.success) notifySuccess(data.message, true);
        else notifyFail(data.message);
        return data;
      }
      return request.update({ entity, id: '', jsonData });
    } catch (error) {
      return wrapError(error);
    }
  },

  upload: async ({ entity, id, jsonData }) => {
    try {
      if (entity === 'setting') {
        const data = asObject(jsonData);
        const file = data.file || data.settingValue;
        if (!(file instanceof File)) {
          return { success: false, result: null, message: 'Please select a file to upload.' };
        }
        const uploaded = await uploadFile(BUCKETS.settings, file);
        const result = await updateSettingByKey(id, uploaded.url, 'image');
        if (result.success) notifySuccess(result.message, true);
        else notifyFail(result.message);
        return result;
      }
      return request.updateAndUpload({ entity, id, jsonData });
    } catch (error) {
      return wrapError(error);
    }
  },

  source: () => ({
    cancel() {},
    token: {},
  }),

  summary: async ({ entity, options = {} }) => {
    try {
      if (!FUNCTION_SUMMARY.has(entity)) {
        return { success: true, result: {}, message: 'No summary' };
      }
      const data = await callErp({ action: `${entity}.summary`, options });
      if (!data.success) notifyFail(data.message);
      return data;
    } catch (error) {
      return wrapError(error, { notify: false });
    }
  },

  mail: async () => {
    const data = {
      success: true,
      result: null,
      message: 'Please Upgrade to Premium  Version to have full features',
    };
    notifySuccess(data.message, true);
    return data;
  },

  convert: async () => {
    return { success: false, result: null, message: 'Quote conversion is not available in this edition' };
  },

  download: async ({ entity, id }) => {
    try {
      const data = await callErp({ action: 'pdf.generate', entity, id });
      if (data.success) return data;
      notifyFail(data.message);
      return data;
    } catch (error) {
      return wrapError(error);
    }
  },
};

export default request;
export async function downloadPdf(entity, id) {
  const data = await request.download({ entity, id });
  if (data?.success && data.result?.url) {
    window.open(data.result.url, '_blank');
    return;
  }
  notifyFail(data?.message || 'Could not generate PDF');
}
