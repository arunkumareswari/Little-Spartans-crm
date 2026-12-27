// The fee receipt as a PDF the front desk can download and send to the parent.
import { METHOD_LABEL, periodLabel } from './usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { getAcademyProfile } from '../../services/reports';

/** The receipt's rows. "Rs." because the PDF's built-in font has no rupee sign. */
export function receiptRows(p) {
  return [
    ['Receipt no', p.receiptNo],
    ['Paid on', formatDisplayDate(p.paidOn)],
    ['Kid', `${p.childName} (${p.childCode})`],
    ['Program', p.programName],
    ['Plan', [p.planName, p.offerName].filter(Boolean).join(' · ')],
    ['For', periodLabel(p)],
    ['Paid by', METHOD_LABEL[p.method]],
    ['Amount paid', `Rs. ${p.amountInr.toLocaleString('en-IN')}`],
  ].filter(([, value]) => value);
}

/** The top of the receipt: the name and contact line from Settings → Academy. */
export const receiptHeader = (academy) => ({ name: academy?.name || 'Little Spartans', contact: [academy?.phone, academy?.email].filter(Boolean).join('  |  ') });

export async function downloadReceipt(payment) {
  const { jsPDF } = await import('jspdf'); // loaded only when a receipt is asked for
  const { name, contact } = receiptHeader(await getAcademyProfile().catch(() => null)); // a receipt must not fail for its heading
  const pdf = new jsPDF({ unit: 'mm', format: 'a5' });
  pdf.setTextColor(23, 43, 80);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(15);
  const nameLines = pdf.splitTextToSize(name, 86);
  pdf.text(nameLines, 14, 20);
  let y = 20 + 6 * (nameLines.length - 1);
  if (contact) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    const contactLines = pdf.splitTextToSize(contact, 120);
    y += 6;
    pdf.text(contactLines, 14, y);
    y += 4 * (contactLines.length - 1);
    pdf.setFont('helvetica', 'bold');
  }
  y += 5;
  pdf.setFontSize(11);
  pdf.setTextColor(244, 81, 11);
  pdf.text('FEE RECEIPT', 134, 20, { align: 'right' });
  pdf.setDrawColor(244, 81, 11);
  pdf.line(14, y, 134, y);
  pdf.setTextColor(23, 43, 80);
  pdf.setFontSize(10);
  y += 11;
  for (const [label, value] of receiptRows(payment)) {
    pdf.setFont('helvetica', 'normal');
    pdf.text(label, 14, y);
    pdf.setFont('helvetica', 'bold');
    const lines = pdf.splitTextToSize(String(value), 82);
    pdf.text(lines, 52, y);
    y += 6 * lines.length + 3;
  }
  pdf.setFont('helvetica', 'normal');
  pdf.setFontSize(8);
  pdf.text('This is a computer-generated receipt.', 14, y + 8);
  pdf.save(`${payment.receiptNo}.pdf`);
}
