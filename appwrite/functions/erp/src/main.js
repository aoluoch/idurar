import { Client, Databases, Storage } from 'node-appwrite';
import {
  invoiceCreate,
  invoiceUpdate,
  invoiceDelete,
  paymentCreate,
  paymentUpdate,
  paymentDelete,
  invoiceSummary,
  paymentSummary,
  clientSummary,
} from './erp.js';
import { generatePdf } from './pdf.js';

function json(res, body, status = 200) {
  return res.json(body, status);
}

function fail(res, message, status = 400) {
  return json(res, { success: false, result: null, message }, status);
}

function ok(res, result, message) {
  return json(res, { success: true, result, message });
}

function parseBody(req) {
  if (req.bodyJson && typeof req.bodyJson === 'object') return req.bodyJson;
  if (typeof req.bodyText === 'string' && req.bodyText) {
    try {
      return JSON.parse(req.bodyText);
    } catch {
      return {};
    }
  }
  if (typeof req.body === 'string' && req.body) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  if (req.body && typeof req.body === 'object') return req.body;
  return {};
}

export default async ({ req, res, log, error }) => {
  if (req.method === 'GET') {
    return ok(res, { ok: true }, 'ERP function ready');
  }

  const payload = parseBody(req);
  const action = payload.action;
  const userId = req.headers['x-appwrite-user-id'] || '';

  const client = new Client()
    .setEndpoint(process.env.APPWRITE_FUNCTION_API_ENDPOINT || process.env.APPWRITE_ENDPOINT)
    .setProject(process.env.APPWRITE_FUNCTION_PROJECT_ID)
    .setKey(req.headers['x-appwrite-key'] || process.env.APPWRITE_API_KEY);

  const databases = new Databases(client);
  const storage = new Storage(client);

  try {
    switch (action) {
      case 'invoice.create':
        return ok(res, await invoiceCreate(databases, payload.data || {}, userId), 'Invoice created successfully');
      case 'invoice.update':
        return ok(res, await invoiceUpdate(databases, payload.id, payload.data || {}), 'we update this document');
      case 'invoice.delete':
        return ok(res, await invoiceDelete(databases, payload.id), 'Invoice deleted successfully');
      case 'payment.create':
        return ok(res, await paymentCreate(databases, payload.data || {}, userId), 'Payment Invoice created successfully');
      case 'payment.update':
        return ok(res, await paymentUpdate(databases, payload.id, payload.data || {}), 'Successfully updated the Payment');
      case 'payment.delete':
        return ok(res, await paymentDelete(databases, payload.id), 'Successfully Deleted the document');
      case 'invoice.summary':
        return ok(res, await invoiceSummary(databases), 'Successfully found all invoices');
      case 'payment.summary':
        return ok(res, await paymentSummary(databases), 'Successfully fetched the summary of payment invoices');
      case 'client.summary':
        return ok(res, await clientSummary(databases, payload.options?.type), 'Successfully get summary of new clients');
      case 'pdf.generate': {
        const result = await generatePdf(databases, storage, {
          entity: payload.entity,
          id: payload.id,
          endpoint: process.env.APPWRITE_FUNCTION_API_ENDPOINT || process.env.APPWRITE_ENDPOINT,
          projectId: process.env.APPWRITE_FUNCTION_PROJECT_ID,
        });
        return ok(res, result, 'PDF generated');
      }
      default:
        return fail(res, `Unknown action: ${action || '(none)'}`, 400);
    }
  } catch (err) {
    error(err?.message || String(err));
    log(err?.stack || '');
    return fail(res, err?.message || 'Function failed', err?.status || 500);
  }
};
