import PDFDocument from 'pdfkit';
import { InputFile } from 'node-appwrite/file';
import { IDS } from './ids.js';
import { asId } from './calculate.js';
import { getInvoice, loadSettingsMap } from './erp.js';
import { mapDocument } from './map.js';

const PDFS = IDS.buckets.pdfs;
const DB = IDS.database;
const { payments: PAYMENTS, clients: CLIENTS } = IDS.collections;

function money(settings, amount) {
  const symbol = settings.currency_symbol || '$';
  const precision = Number(settings.cent_precision ?? 2);
  const value = Number(amount || 0).toFixed(precision);
  if (settings.currency_position === 'after') return `${value} ${symbol}`;
  return `${symbol}${value}`;
}

function formatDate(settings, value) {
  if (!value) return '';
  const date = new Date(value);
  const format = settings.idurar_app_date_format || 'DD/MM/YYYY';
  const dd = String(date.getDate()).padStart(2, '0');
  const mm = String(date.getMonth() + 1).padStart(2, '0');
  const yyyy = date.getFullYear();
  return format.replace('DD', dd).replace('MM', mm).replace('YYYY', String(yyyy));
}

function pdfBuffer(draw) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 50 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    draw(doc);
    doc.end();
  });
}

function drawHeader(doc, settings, title) {
  doc.fontSize(20).text(settings.company_name || 'Company', { align: 'left' });
  doc.fontSize(10).fillColor('#555');
  if (settings.company_address) doc.text(settings.company_address);
  if (settings.company_phone) doc.text(settings.company_phone);
  if (settings.company_email) doc.text(settings.company_email);
  doc.fillColor('#000').moveDown();
  doc.fontSize(18).text(title, { align: 'right' });
  doc.moveDown();
}

async function resolveClient(databases, client) {
  if (!client) return {};
  if (typeof client === 'object' && (client.name || client._id)) return client;
  try {
    return mapDocument(
      await databases.getDocument({
        databaseId: DB,
        collectionId: CLIENTS,
        documentId: asId(client),
      })
    );
  } catch {
    return { _id: asId(client), name: '' };
  }
}

export async function generatePdf(databases, storage, { entity, id, endpoint, projectId }) {
  const settings = await loadSettingsMap(databases);
  let buffer;
  let fileId;

  if (entity === 'invoice') {
    const invoice = await getInvoice(databases, id);
    const client = await resolveClient(databases, invoice.client);
    const items = Array.isArray(invoice.items) ? invoice.items : [];
    buffer = await pdfBuffer((doc) => {
      drawHeader(doc, settings, `INVOICE #${invoice.number}`);
      doc.fontSize(11);
      doc.text(`Date: ${formatDate(settings, invoice.date)}`);
      doc.text(`Due: ${formatDate(settings, invoice.expiredDate)}`);
      doc.text(`Status: ${invoice.status || ''} / ${invoice.paymentStatus || ''}`);
      doc.moveDown();
      doc.fontSize(12).text('Bill to');
      doc.fontSize(11).text(client.name || '');
      if (client.address) doc.text(client.address);
      if (client.email) doc.text(client.email);
      doc.moveDown();
      doc.fontSize(11).text('Item', 50, doc.y, { continued: false });
      const tableTop = doc.y + 8;
      doc.font('Helvetica-Bold');
      doc.text('Item', 50, tableTop);
      doc.text('Qty', 280, tableTop);
      doc.text('Price', 340, tableTop);
      doc.text('Total', 430, tableTop);
      doc.font('Helvetica');
      let y = tableTop + 20;
      for (const item of items) {
        doc.text(item.itemName || '', 50, y, { width: 220 });
        doc.text(String(item.quantity ?? ''), 280, y);
        doc.text(money(settings, item.price), 340, y);
        doc.text(money(settings, item.total), 430, y);
        y += 22;
        if (y > 720) {
          doc.addPage();
          y = 50;
        }
      }
      y += 10;
      doc.text(`Subtotal: ${money(settings, invoice.subTotal)}`, 340, y);
      y += 18;
      doc.text(`Tax (${invoice.taxRate || 0}%): ${money(settings, invoice.taxTotal)}`, 340, y);
      y += 18;
      doc.font('Helvetica-Bold').text(`Total: ${money(settings, invoice.total)}`, 340, y);
      y += 18;
      doc.font('Helvetica').text(`Paid: ${money(settings, invoice.credit)}`, 340, y);
      if (invoice.notes) {
        doc.moveDown(3);
        doc.fontSize(10).text(`Notes: ${invoice.notes}`);
      }
      if (settings.invoice_pdf_footer) {
        doc.fontSize(9).fillColor('#666').text(settings.invoice_pdf_footer, 50, 760, { align: 'center' });
      }
    });
    fileId = `invoice_${id}`.slice(0, 36);
  } else if (entity === 'payment') {
    const payment = mapDocument(
      await databases.getDocument({
        databaseId: DB,
        collectionId: PAYMENTS,
        documentId: id,
      })
    );
    const invoice = await getInvoice(databases, asId(payment.invoice));
    const client = await resolveClient(databases, payment.client || invoice.client);
    buffer = await pdfBuffer((doc) => {
      drawHeader(doc, settings, `PAYMENT #${payment.number}`);
      doc.fontSize(11);
      doc.text(`Date: ${formatDate(settings, payment.date)}`);
      doc.text(`Client: ${client.name || ''}`);
      doc.text(`Invoice: #${invoice.number}`);
      doc.text(`Amount: ${money(settings, payment.amount)}`);
      if (payment.ref) doc.text(`Reference: ${payment.ref}`);
      if (payment.description) doc.text(payment.description);
    });
    fileId = `payment_${id}`.slice(0, 36);
  } else {
    throw new Error(`PDF not supported for ${entity}`);
  }

  try {
    await storage.deleteFile({ bucketId: PDFS, fileId });
  } catch {
    // file may not exist yet
  }

  await storage.createFile({
    bucketId: PDFS,
    fileId,
    file: InputFile.fromBuffer(buffer, `${entity}-${id}.pdf`),
  });

  const url = `${endpoint}/storage/buckets/${PDFS}/files/${fileId}/download?project=${projectId}`;
  return { fileId, url };
}
