// The two companies that bill the fees. Details as given by the client on 28 Dec 2026.
export const COMPANIES = {
  /** Everything at the KK Nagar centre. The fee includes 18% GST, shown as CGST and SGST. */
  VADR: {
    name: 'VADR Active Learning',
    logo: { src: '/assets/company-vadr.jpg', w: 393, h: 168 },
    title: 'INVOICE',
    numberLabel: 'Invoice no',
    dateLabel: 'Invoice date',
    kind: 'invoice',
    note: '',
    showTax: true,
    address: '#1063, First Floor, Munusamy Salai, KK Nagar, Chennai 600078',
    phone: '9176902920 / 19',
    email: 'hello@littlespartans.co.in',
    gstin: '33AAQFV4896D1ZO',
  },
  /** Every other centre. It may not charge tax, so none is shown and the title is Bill of Supply. */
  ACTIVE_KIDS: {
    name: 'Active Kids',
    logo: { src: '/assets/company-active-kids.jpg', w: 473, h: 653 },
    title: 'BILL OF SUPPLY',
    numberLabel: 'Bill no',
    dateLabel: 'Bill date',
    kind: 'bill of supply',
    note: 'Composition Taxable Person, not eligible to collect tax on supplies',
    showTax: false,
    address: '18/2, Thirunagar, Villivakkam, Chennai 600049',
    phone: '9176902920 / 19',
    email: 'hello@littlespartans.co.in',
    gstin: '33ACCFA5035B1Z6',
  },
};
