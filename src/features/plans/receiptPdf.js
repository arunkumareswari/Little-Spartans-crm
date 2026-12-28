// The payment receipt and the invoice as PDFs the front desk can download and send to the parent.
import { METHOD_LABEL, monthLabel } from './usePaymentsApi';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { COMPANIES } from './companies';
import { RUPEE_BOLD, RUPEE_NORMAL } from './rupeeFont';

const ORANGE = [244, 81, 11];
const NAVY = [23, 43, 80];
const PEACH = [255, 244, 232];
const GREEN = [22, 140, 78];
const LIGHT_GREEN = [226, 245, 234];
const GREY = [104, 116, 138];
const LINE = [226, 229, 236];
const WHITE = [255, 255, 255];
const PAGE = [253, 238, 226];
const PAGE_DARK = [251, 222, 201];

const money = (n) => `₹${n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const words = (n) => {
  if (n < 20) return ONES[n];
  if (n < 100) return `${TENS[Math.floor(n / 10)]} ${ONES[n % 10]}`.trim();
  for (const [size, name] of [[10_000_000, 'Crore'], [100_000, 'Lakh'], [1000, 'Thousand'], [100, 'Hundred']]) {
    if (n >= size) return `${words(Math.floor(n / size))} ${name} ${words(n % size)}`.trim();
  }
  return '';
};
export const amountInWords = (n) => `${words(n)} Rupees Only`;

const paise = (rupees) => Math.round(rupees * 100);

/**
 * The tax inside an amount that already includes 18% GST: the amount without tax, then 9% CGST and 9% SGST, each to
 * two decimals. The three can differ from what was collected by one paisa; that is the round off.
 */
export function taxInside(totalInr) {
  const base = Math.round(paise(totalInr) / 1.18);
  const half = Math.round((paise(totalInr) / 1.18) * 0.09);
  return { base: base / 100, cgst: half / 100, sgst: half / 100, roundOff: (paise(totalInr) - base - 2 * half) / 100 };
}

/** What the two papers say, apart from how they look. */
export function paymentContent(p) {
  const company = COMPANIES[p.company] || COMPANIES.VADR;
  const months = [...new Set([p.periodFrom, p.periodTo])].map(monthLabel).join(' – ');
  const registration = p.registrationFeeInr || 0;
  const discount = p.discountInr || 0;
  const course = p.amountInr + discount - registration;
  const title = p.programName || 'Class fees';
  const note = [p.planName, months].filter(Boolean).join('   |   ');
  const offer = p.offerName ? `Discount (${p.offerName})` : 'Discount';
  /** The lines, with every amount put through `value`. The course fee takes what the other lines leave of `total`. */
  const lines = (value, total) => {
    const reg = registration ? value(registration) : 0;
    const off = discount ? value(discount) : 0;
    return {
      items: [
        ...(course > 0 ? [{ title, note, amount: money(total + off - reg) }] : []),
        ...(registration ? [{ title: 'Registration fee', note: '', amount: money(reg) }] : []),
      ],
      discount: discount ? { title: offer, amount: `- ${money(off)}` } : null,
    };
  };
  const tax = company.showTax ? taxInside(p.amountInr) : null;
  const signed = (n) => `${n < 0 ? '- ' : ''}${money(Math.abs(n))}`;
  return {
    company,
    receiptNo: p.receiptNo,
    invoiceNo: p.invoiceNo || '',
    parent: p.parentName || '',
    parentPhone: (p.parentPhone || '').replace(/^\+91(\d{5})(\d{5})$/, '+91 $1 $2'),
    kid: p.childName,
    kidId: p.childCode,
    date: formatDisplayDate(p.paidOn),
    method: METHOD_LABEL[p.method],
    reference: p.reference || '',
    amountBig: `₹${p.amountInr.toLocaleString('en-IN')}`,
    amount: money(p.amountInr),
    amountWords: amountInWords(p.amountInr),
    receipt: lines((n) => n, p.amountInr),
    invoice: tax ? lines((n) => taxInside(n).base, tax.base) : lines((n) => n, p.amountInr),
    totals: tax
      ? [['Amount', money(tax.base)], ['CGST (9%)', money(tax.cgst)], ['SGST (9%)', money(tax.sgst)], ...(tax.roundOff ? [['Round off', signed(tax.roundOff)]] : [])]
      : [],
    contact: [company.phone, company.email].join('   |   '),
  };
}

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

/** The drawing tools both papers share. All sizes are in mm on an A4 page. */
function tools(pdf, logo) {
  for (const [file, font, style] of [['rupee.ttf', RUPEE_NORMAL, 'normal'], ['rupee-bold.ttf', RUPEE_BOLD, 'bold']]) {
    pdf.addFileToVFS(file, font);
    pdf.addFont(file, 'rupee', style);
  }

  /** One line of text. It is made smaller when it is wider than `max`. */
  const text = (value, x, y, { size = 10, bold = false, color = NAVY, align = 'left', max = 154 } = {}) => {
    if (!value) return;
    const style = bold ? 'bold' : 'normal';
    const parts = String(value).split(/(₹)/).filter(Boolean);
    let fontSize = size;
    const widthOf = (part) => {
      pdf.setFont(part === '₹' ? 'rupee' : 'helvetica', style);
      pdf.setFontSize(fontSize);
      // Letter by letter, as the page draws them: a whole word is measured slightly too narrow.
      return [...part].reduce((sum, letter) => sum + pdf.getTextWidth(letter), 0) + (part === '₹' ? fontSize * 0.03 : 0);
    };
    const total = () => parts.reduce((sum, part) => sum + widthOf(part), 0);
    if (total() > max) fontSize = (size * max) / total();
    const width = total();
    let at = align === 'right' ? x - width : align === 'center' ? x - width / 2 : x;
    pdf.setTextColor(...color);
    for (const part of parts) {
      const w = widthOf(part);
      pdf.text(part, at, y);
      at += w;
    }
  };
  const box = (x, y, w, h, r, color) => {
    pdf.setFillColor(...color);
    pdf.roundedRect(x, y, w, h, r, r, 'F');
  };
  const dot = (x, y, r, color) => {
    pdf.setFillColor(...color);
    pdf.circle(x, y, r, 'F');
  };
  const line = (x, y, x2) => {
    pdf.setDrawColor(...LINE);
    pdf.setLineWidth(0.3);
    pdf.line(x, y, x2, y);
  };
  const tick = (x, y, k) => {
    pdf.setDrawColor(...WHITE);
    pdf.setLineWidth(k * 0.3);
    pdf.setLineCap('round');
    pdf.setLineJoin('round');
    pdf.lines([[k * 0.75, k * 0.75], [k * 1.5, -k * 1.6]], x - k * 1.1, y + k * 0.1, [1, 1], 'S');
    pdf.setLineCap('butt');
  };
  /** The peach page with the white ticket on it, cut at `cut`. */
  const ticket = (cut) => {
    pdf.setFillColor(...PAGE);
    pdf.rect(0, 0, 210, 297, 'F');
    dot(202, 12, 42, PAGE_DARK);
    dot(6, 288, 38, PAGE_DARK);
    box(16.8, 15.4, 176.4, 267.2, 9, [240, 216, 198]);
    box(16, 14, 178, 267, 9, WHITE);
    pdf.setDrawColor(200, 205, 216);
    pdf.setLineWidth(0.5);
    pdf.setLineDashPattern([2, 1.8], 0);
    pdf.line(28, cut, 182, cut);
    pdf.setLineDashPattern([], 0);
    dot(16, cut, 5.5, PAGE);
    dot(194, cut, 5.5, PAGE);
  };
  /** The logo, as large as fits in 58 x 22 mm. */
  const drawLogo = (y, center, { company }) => {
    if (!logo) return text(company.name, center ? 105 : 28, y + 12, { size: 20, bold: true, color: ORANGE, align: center ? 'center' : 'left', max: 90 });
    const scale = Math.min(58 / company.logo.w, 22 / company.logo.h);
    const w = company.logo.w * scale;
    return pdf.addImage(logo, 'JPEG', center ? 105 - w / 2 : 28, y, w, company.logo.h * scale);
  };
  const foot = ({ company, contact }, kind) => {
    const small = { size: 9, color: GREY, align: 'center' };
    text(company.name, 105, 254, { size: 11.5, bold: true, align: 'center' });
    [company.address, contact, `GSTIN: ${company.gstin}`].forEach((row, i) => text(row, 105, 260 + i * 5.5, small));
    text(`Computer-generated ${kind}. No signature needed.`, 105, 290, { size: 8, color: [150, 120, 100], align: 'center' });
  };
  return { text, box, dot, line, tick, ticket, drawLogo, foot };
}

export function drawReceipt(pdf, c, logo) {
  const { text, box, dot, line, tick, ticket, drawLogo, foot } = tools(pdf, logo);
  ticket(113);
  drawLogo(21, true, c);
  dot(105, 58, 11, LIGHT_GREEN);
  dot(105, 58, 8, GREEN);
  tick(105, 58.1, 3.1);
  text('Payment received', 105, 79, { size: 14, bold: true, color: GREEN, align: 'center' });
  text(c.amountBig, 105, 95, { size: 40, bold: true, align: 'center' });
  text(c.amountWords, 105, 103.5, { size: 10.5, color: GREY, align: 'center' });

  text('PAYMENT RECEIPT', 28, 125, { size: 11, bold: true, color: ORANGE });
  text(c.company.name, 182, 125, { size: 11, bold: true, align: 'right', max: 100 });
  let y = 133.5;
  const rows = [
    ['Receipt no', c.receiptNo], [c.company.numberLabel, c.invoiceNo], ['Received from', [c.parent, c.parentPhone].filter(Boolean).join(', ')],
    ['Kid', `${c.kid} (${c.kidId})`], ['Payment date', c.date], ['Payment mode', c.method], ['Transaction ID', c.reference],
  ];
  for (const [label, value] of rows) {
    if (!value) continue;
    text(label, 28, y, { size: 10.5, color: GREY });
    text(value, 182, y, { size: 11, bold: true, align: 'right', max: 110 });
    y += 7.5;
  }

  const { items, discount } = c.receipt;
  const height = items.reduce((sum, item) => sum + (item.note ? 17 : 11), 0) + (discount ? 10 : 0) + 14;
  box(28, y, 154, height, 5, [249, 250, 252]);
  for (const item of items) {
    text(item.title, 35, y + 7.5, { size: 11.5, bold: true, max: 95 });
    text(item.note, 35, y + 13, { size: 9.5, color: GREY, max: 95 });
    text(item.amount, 175, y + 7.5, { size: 11, bold: true, align: 'right' });
    y += item.note ? 17 : 11;
    line(35, y, 175);
  }
  if (discount) {
    text(discount.title, 35, y + 6.5, { size: 10, color: GREEN, max: 95 });
    text(discount.amount, 175, y + 6.5, { size: 10.5, bold: true, color: GREEN, align: 'right' });
    y += 10;
    line(35, y, 175);
  }
  text('Total received', 35, y + 8.8, { size: 12.5, bold: true });
  text(c.amount, 175, y + 9, { size: 16, bold: true, color: ORANGE, align: 'right' });
  foot(c, 'receipt');
}

export function drawInvoice(pdf, c, logo) {
  const { text, box, dot, line, tick, ticket, drawLogo, foot } = tools(pdf, logo);
  const right = { align: 'right' };
  const { company } = c;
  ticket(74);
  drawLogo(23, false, c);
  text(company.title, 182, 32, { size: 22, bold: true, max: 90, ...right });
  text(company.note, 182, 37.5, { size: 7.5, color: GREY, max: 100, ...right });
  text(c.invoiceNo, 182, company.note ? 44 : 40.5, { size: 11.5, color: GREY, ...right });
  text(company.name, 28, 55, { size: 11.5, bold: true, max: 105 });
  text(`GSTIN: ${company.gstin}`, 28, 61, { size: 9.5, color: GREY });
  text(company.dateLabel, 182, 55, { size: 9.5, color: GREY, ...right });
  text(c.date, 182, 61, { size: 11.5, bold: true, ...right });

  text('Bill to', 28, 87, { size: 9.5, color: GREY });
  text(c.parent || c.kid, 28, 94.5, { size: 15, bold: true, max: 112 });
  text([c.parentPhone, `Kid: ${c.kid} (${c.kidId})`].filter(Boolean).join('   |   '), 28, 100.5, { size: 10, color: GREY, max: 115 });
  box(148, 87, 34, 11, 5.5, LIGHT_GREEN);
  dot(155.5, 92.5, 3.2, GREEN);
  tick(155.5, 92.6, 1.2);
  text('PAID', 161.5, 94.3, { size: 12, bold: true, color: GREEN });

  let y = 109;
  box(28, y, 154, 11, 3, PEACH);
  const head = { size: 9.5, bold: true, color: ORANGE };
  text('#', 33, y + 7.2, head);
  text('Item', 45, y + 7.2, head);
  text('Amount', 177, y + 7.2, { ...head, ...right });
  y += 12;
  c.invoice.items.forEach((item, i) => {
    text(String(i + 1), 33, y + 7.5, { size: 10.5, color: GREY });
    text(item.title, 45, y + 7.5, { size: 11.5, bold: true, max: 95 });
    text(item.note, 45, y + 13, { size: 9.5, color: GREY, max: 95 });
    text(item.amount, 177, y + 7.5, { size: 11, bold: true, ...right });
    y += item.note ? 17 : 11.5;
    line(28, y, 182);
  });

  y += 1;
  const { discount } = c.invoice;
  for (const [label, value, color] of [...(discount ? [[discount.title, discount.amount, GREEN]] : []), ...c.totals]) {
    y += 7.2;
    text(label, 112, y, { size: 10.5, color: color || GREY, max: 38 });
    text(value, 177, y, { size: 10.5, bold: true, color: color || NAVY, ...right });
  }
  y += 10.5;
  text('Total', 112, y, { size: 13, bold: true });
  text(c.amount, 177, y, { size: 16, bold: true, color: ORANGE, max: 45, ...right });

  y += 7;
  box(28, y, 154, 19, 4, [240, 250, 244]);
  text(`Paid by ${c.method} on ${c.date}`, 35, y + (c.reference ? 8 : 11.2), { size: 11, bold: true, color: GREEN });
  text(c.reference && `Transaction ID: ${c.reference}`, 35, y + 14, { size: 9.5, color: GREY, max: 95 });
  text(c.amount, 177, y + 11.3, { size: 11.5, bold: true, color: GREEN, ...right });
  y += 28;
  text('Pending amount', 112, y, { size: 12, bold: true });
  text(money(0), 177, y, { size: 14, bold: true, ...right });

  text('Thank you!', 105, 241, { size: 12, bold: true, color: ORANGE, align: 'center' });
  line(28, 246, 182);
  foot(c, company.kind);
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
