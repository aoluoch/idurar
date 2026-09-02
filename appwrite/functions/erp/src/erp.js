import { ID, Query } from 'node-appwrite';
import { IDS } from './ids.js';
import { calculate, asId, toIso } from './calculate.js';
import { mapDocument, mapSetting, encodeSettingValue } from './map.js';

const DB = IDS.database;
const { invoices: INVOICES, payments: PAYMENTS, clients: CLIENTS, settings: SETTINGS } = IDS.collections;

async function getSetting(databases, settingKey) {
  const list = await databases.listDocuments({
    databaseId: DB,
    collectionId: SETTINGS,
    queries: [Query.equal('settingKey', settingKey), Query.limit(1)],
  });
  if (!list.documents.length) return null;
  return mapSetting(list.documents[0]);
}

async function bumpSetting(databases, settingKey) {
  const current = await getSetting(databases, settingKey);
  if (!current) return;
  const next = Number(current.settingValue || 0) + 1;
  await databases.updateDocument({
    databaseId: DB,
    collectionId: SETTINGS,
    documentId: current._id,
    data: { settingValue: encodeSettingValue(next, 'number') },
  });
}

function parseItems(items) {
  if (Array.isArray(items)) return items;
  if (typeof items === 'string') {
    try {
      const parsed = JSON.parse(items);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function invoiceTotals(body) {
  const items = parseItems(body.items);
  const taxRate = Number(body.taxRate || 0);
  const discount = Number(body.discount || 0);
  let subTotal = 0;
  const nextItems = items.map((item) => {
    const total = calculate.multiply(item.quantity, item.price);
    subTotal = calculate.add(subTotal, total);
    return { ...item, total };
  });
  const taxTotal = calculate.multiply(subTotal, taxRate / 100);
  const total = calculate.add(subTotal, taxTotal);
  return { items: nextItems, subTotal, taxTotal, total, discount, taxRate };
}

function paymentStatusFor(total, discount, credit) {
  const due = calculate.sub(total, discount);
  if (due === credit) return 'paid';
  if (credit > 0) return 'partially';
  return 'unpaid';
}

function invoiceData(body, extras = {}) {
  const totals = invoiceTotals(body);
  return {
    number: Number(body.number),
    year: Number(body.year || new Date().getFullYear()),
    content: body.content || '',
    recurring: body.recurring || '',
    date: toIso(body.date),
    expiredDate: toIso(body.expiredDate),
    client: asId(body.client),
    items: JSON.stringify(totals.items),
    taxRate: totals.taxRate,
    subTotal: totals.subTotal,
    taxTotal: totals.taxTotal,
    total: totals.total,
    currency: String(body.currency || 'KES').toUpperCase(),
    credit: Number(extras.credit ?? body.credit ?? 0),
    discount: totals.discount,
    payment: extras.payment || body.payment || [],
    paymentStatus: extras.paymentStatus || paymentStatusFor(totals.total, totals.discount, Number(extras.credit ?? body.credit ?? 0)),
    isOverdue: Boolean(body.isOverdue),
    approved: Boolean(body.approved),
    notes: body.notes || '',
    status: body.status || 'draft',
    pdf: extras.pdf || body.pdf || '',
    files: JSON.stringify(Array.isArray(body.files) ? body.files : []),
    createdBy: extras.createdBy || asId(body.createdBy) || '',
    removed: false,
  };
}

export async function invoiceCreate(databases, body, userId) {
  const data = invoiceData(body, { createdBy: userId, credit: 0, payment: [], paymentStatus: paymentStatusFor(invoiceTotals(body).total, Number(body.discount || 0), 0) });
  const created = await databases.createDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: ID.unique(),
    data,
  });
  const pdf = `invoice-${created.$id}.pdf`;
  const updated = await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: created.$id,
    data: { pdf },
  });
  await bumpSetting(databases, 'last_invoice_number');
  return mapDocument(updated);
}

export async function invoiceUpdate(databases, id, body) {
  const previous = await databases.getDocument({ databaseId: DB, collectionId: INVOICES, documentId: id });
  const credit = Number(previous.credit || 0);
  const totals = invoiceTotals(body);
  const data = invoiceData(body, {
    credit,
    payment: previous.payment || [],
    paymentStatus: paymentStatusFor(totals.total, totals.discount, credit),
    pdf: `invoice-${id}.pdf`,
    createdBy: previous.createdBy,
  });
  delete data.currency;
  const updated = await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: id,
    data,
  });
  return mapDocument(updated);
}

export async function invoiceDelete(databases, id) {
  const deleted = await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: id,
    data: { removed: true },
  });
  const related = await databases.listDocuments({
    databaseId: DB,
    collectionId: PAYMENTS,
    queries: [Query.equal('invoice', id), Query.limit(100)],
  });
  await Promise.all(
    related.documents.map((doc) =>
      databases.updateDocument({
        databaseId: DB,
        collectionId: PAYMENTS,
        documentId: doc.$id,
        data: { removed: true },
      })
    )
  );
  return mapDocument(deleted);
}

export async function getInvoice(databases, id) {
  return mapDocument(
    await databases.getDocument({ databaseId: DB, collectionId: INVOICES, documentId: id })
  );
}

async function remainingBalance(invoice) {
  return calculate.sub(calculate.sub(invoice.total, invoice.discount || 0), invoice.credit || 0);
}

export async function paymentCreate(databases, body, userId) {
  const amount = Number(body.amount);
  if (!amount) {
    const error = new Error('The Minimum Amount couldn\'t be 0');
    error.status = 400;
    throw error;
  }
  const invoiceId = asId(body.invoice);
  const invoice = await getInvoice(databases, invoiceId);
  const maxAmount = await remainingBalance(invoice);
  if (amount > maxAmount) {
    const error = new Error(`The Max Amount you can add is ${maxAmount}`);
    error.status = 400;
    throw error;
  }
  const created = await databases.createDocument({
    databaseId: DB,
    collectionId: PAYMENTS,
    documentId: ID.unique(),
    data: {
      number: Number(body.number),
      client: asId(body.client || invoice.client),
      invoice: invoiceId,
      date: toIso(body.date || new Date()),
      amount,
      currency: String(body.currency || invoice.currency || 'KES').toUpperCase(),
      ref: body.ref || '',
      description: body.paymentMode
        ? [body.paymentMode, body.description].filter(Boolean).join(': ')
        : body.description || '',
      createdBy: userId || '',
      pdf: '',
      removed: false,
    },
  });
  const pdf = `payment-${created.$id}.pdf`;
  const updated = await databases.updateDocument({
    databaseId: DB,
    collectionId: PAYMENTS,
    documentId: created.$id,
    data: { pdf },
  });
  const nextCredit = calculate.add(invoice.credit || 0, amount);
  const payments = [...(invoice.payment || []), created.$id];
  await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: invoiceId,
    data: {
      credit: nextCredit,
      payment: payments,
      paymentStatus: paymentStatusFor(invoice.total, invoice.discount || 0, nextCredit),
    },
  });
  await bumpSetting(databases, 'last_payment_number');
  return mapDocument(updated);
}

export async function paymentUpdate(databases, id, body) {
  const previous = mapDocument(
    await databases.getDocument({ databaseId: DB, collectionId: PAYMENTS, documentId: id })
  );
  const amount = Number(body.amount);
  if (!amount) {
    const error = new Error('The Minimum Amount couldn\'t be 0');
    error.status = 400;
    throw error;
  }
  const invoice = await getInvoice(databases, asId(previous.invoice));
  const changedAmount = calculate.sub(amount, previous.amount);
  const maxAmount = calculate.sub(invoice.total, calculate.add(invoice.discount || 0, invoice.credit || 0));
  if (changedAmount > maxAmount) {
    const error = new Error(`The Max Amount you can add is ${maxAmount + previous.amount}`);
    error.status = 400;
    throw error;
  }
  const updated = await databases.updateDocument({
    databaseId: DB,
    collectionId: PAYMENTS,
    documentId: id,
    data: {
      number: Number(body.number ?? previous.number),
      date: toIso(body.date || previous.date),
      amount,
      ref: body.ref ?? previous.ref ?? '',
      description: body.description ?? previous.description ?? '',
    },
  });
  const nextCredit = calculate.add(invoice.credit || 0, changedAmount);
  await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: invoice._id,
    data: {
      credit: nextCredit,
      paymentStatus: paymentStatusFor(invoice.total, invoice.discount || 0, nextCredit),
    },
  });
  return mapDocument(updated);
}

export async function paymentDelete(databases, id) {
  const previous = mapDocument(
    await databases.getDocument({ databaseId: DB, collectionId: PAYMENTS, documentId: id })
  );
  const deleted = await databases.updateDocument({
    databaseId: DB,
    collectionId: PAYMENTS,
    documentId: id,
    data: { removed: true },
  });
  const invoice = await getInvoice(databases, asId(previous.invoice));
  const nextCredit = calculate.sub(invoice.credit || 0, previous.amount);
  const payments = (invoice.payment || []).filter((pid) => pid !== previous._id);
  await databases.updateDocument({
    databaseId: DB,
    collectionId: INVOICES,
    documentId: invoice._id,
    data: {
      credit: nextCredit,
      payment: payments,
      paymentStatus: paymentStatusFor(invoice.total, invoice.discount || 0, nextCredit),
    },
  });
  return mapDocument(deleted);
}

async function listAll(databases, collectionId, extraQueries = []) {
  const documents = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const page = await databases.listDocuments({
      databaseId: DB,
      collectionId,
      queries: [Query.equal('removed', false), Query.limit(limit), Query.offset(offset), ...extraQueries],
    });
    documents.push(...page.documents);
    if (page.documents.length < limit) break;
    offset += limit;
  }
  return documents.map(mapDocument);
}

export async function invoiceSummary(databases) {
  const docs = await listAll(databases, INVOICES);
  const statuses = ['draft', 'pending', 'overdue', 'paid', 'unpaid', 'partially'];
  const total = docs.reduce((sum, doc) => sum + Number(doc.total || 0), 0);
  const total_undue = docs
    .filter((doc) => ['unpaid', 'partially'].includes(doc.paymentStatus))
    .reduce((sum, doc) => sum + calculate.sub(doc.total || 0, doc.credit || 0), 0);
  const statusCounts = {};
  const paymentStatusCounts = {};
  let overdueCount = 0;
  const now = Date.now();
  for (const doc of docs) {
    statusCounts[doc.status] = (statusCounts[doc.status] || 0) + 1;
    paymentStatusCounts[doc.paymentStatus] = (paymentStatusCounts[doc.paymentStatus] || 0) + 1;
    if (doc.expiredDate && new Date(doc.expiredDate).getTime() < now) overdueCount += 1;
  }
  const performance = [];
  for (const status of statuses) {
    const count =
      status === 'overdue'
        ? overdueCount
        : paymentStatusCounts[status] || statusCounts[status] || 0;
    if (count) {
      performance.push({
        status,
        count,
        percentage: docs.length ? Math.round((count / docs.length) * 100) : 0,
      });
    }
  }
  return { total, total_undue, performance };
}

export async function paymentSummary(databases) {
  const docs = await listAll(databases, PAYMENTS);
  return {
    count: docs.length,
    total: docs.reduce((sum, doc) => sum + Number(doc.amount || 0), 0),
  };
}

export async function clientSummary(databases, type = 'month') {
  const clients = await listAll(databases, CLIENTS);
  const enabled = clients.filter((c) => c.enabled !== false);
  const now = new Date();
  const start = new Date(now);
  if (type === 'week') start.setDate(now.getDate() - now.getDay());
  else if (type === 'year') start.setMonth(0, 1);
  else start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const newClients = enabled.filter((c) => new Date(c.created || 0) >= start).length;
  const invoices = await listAll(databases, INVOICES);
  const activeIds = new Set(invoices.map((inv) => asId(inv.client)));
  const active = enabled.filter((c) => activeIds.has(c._id)).length;
  const totalClients = enabled.length || 1;
  return {
    new: Math.round((newClients / totalClients) * 100),
    active: Math.round((active / totalClients) * 100),
  };
}

export async function loadSettingsMap(databases) {
  const documents = [];
  let offset = 0;
  const limit = 100;
  while (true) {
    const page = await databases.listDocuments({
      databaseId: DB,
      collectionId: SETTINGS,
      queries: [Query.equal('removed', false), Query.limit(limit), Query.offset(offset)],
    });
    documents.push(...page.documents);
    if (page.documents.length < limit) break;
    offset += limit;
  }
  const map = {};
  for (const doc of documents) {
    const mapped = mapSetting(doc);
    map[mapped.settingKey] = mapped.settingValue;
  }
  return map;
}

export { CLIENTS, INVOICES, PAYMENTS };
