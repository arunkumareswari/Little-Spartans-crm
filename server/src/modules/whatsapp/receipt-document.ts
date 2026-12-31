// The payment receipt as a PDF for WhatsApp: the same drawing the web app's "Receipt" button downloads.
import { readFile } from 'node:fs/promises';
import { jsPDF } from 'jspdf';
import { drawReceipt, paymentContent } from '../../shared/receipt/paper.js';
import type { Payment } from '../payments/payment.repository.js';

/** The company's logo as image data. Null when it cannot be read: the paper then writes the company's name. */
async function logo(src: string): Promise<string | null> {
  try {
    const file = new URL(`../../../assets/${src.split('/').pop()}`, import.meta.url);
    return `data:image/jpeg;base64,${(await readFile(file)).toString('base64')}`;
  } catch {
    return null;
  }
}

export async function receiptDocument(payment: Payment): Promise<{ data: Buffer; fileName: string }> {
  const content = paymentContent(payment);
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  drawReceipt(pdf, content, await logo(content.company.logo.src));
  return { data: Buffer.from(pdf.output('arraybuffer')), fileName: `${payment.receiptNo.replace(/\//g, '-')}.pdf` };
}
