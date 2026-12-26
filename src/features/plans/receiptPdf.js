// The fee receipt as a PDF the front desk can download and send to the parent.
import { METHOD_LABEL, periodLabel } from './usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';

/** The receipt's rows. "Rs." because the PDF's built-in font has no rupee sign. */
export function receiptRows(p) {
  return [
    ['Receipt no', p.receiptNo],
    ['Paid on', formatDisplayDate(p.paidOn)],
    ['Student', `${p.childName} (${p.childCode})`],
    ['Program', p.programName],
    ['Plan', [p.planName, p.offerName].filter(Boolean).join(' · ')],
    ['For', periodLabel(p)],
    ['Paid by', METHOD_LABEL[p.method]],
    ['Amount paid', `Rs. ${p.amountInr.toLocaleString('en-IN')}`],
  ].filter(([, value]) => value);
}

export async function downloadReceipt(payment) {
  const { jsPDF } = await import('jspdf'); // loaded only when a receipt is asked for
  const pdf = new jsPDF({ unit: 'mm', format: 'a5' });
  pdf.setTextColor(23, 43, 80);
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text('Little Spartans', 14, 20);
  pdf.setFontSize(11);
  pdf.setTextColor(244, 81, 11);
  pdf.text('FEE RECEIPT', 134, 20, { align: 'right' });
  pdf.setDrawColor(244, 81, 11);
  pdf.line(14, 25, 134, 25);
  pdf.setTextColor(23, 43, 80);
  pdf.setFontSize(10);
  let y = 36;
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
