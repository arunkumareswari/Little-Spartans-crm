// The payment receipt and the invoice as PDFs the front desk can download and send to the parent.
// The look is shared with the API, which sends the same receipt on WhatsApp.
import { drawInvoice, drawReceipt, paymentContent } from '../../../server/src/shared/receipt/paper.js';

export { amountInWords, drawInvoice, drawReceipt, paymentContent, taxInside } from '../../../server/src/shared/receipt/paper.js';

/** The company's logo as image data. Null when it cannot be loaded. */
async function loadLogo({ src }) {
  try {
    const blob = await (await fetch(src)).blob();
    if (!blob.type.startsWith('image/')) return null;
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

async function download(payment, draw, fileName) {
  const { jsPDF } = await import('jspdf'); // loaded only when a paper is asked for
  const content = paymentContent(payment);
  const logo = await loadLogo(content.company.logo); // without it the company's name is written
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  draw(pdf, content, logo);
  pdf.save(`${fileName}.pdf`);
}
export const downloadReceipt = (payment) => download(payment, drawReceipt, payment.receiptNo);
export const downloadInvoice = (payment) => download(payment, drawInvoice, (payment.invoiceNo || payment.receiptNo).replace(/\//g, '-'));
