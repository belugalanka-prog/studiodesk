// The empty Invoice Maker. Your letterhead, bank accounts and signature come from the database after you sign in
// (table invoice_maker). Never write them here: every file of the website can be opened by anyone.
export const EMPTY = {
  v: 2, brand: 'beluga', logoUrl: 'assets/img/beluga-logo.png', fromName: 'Beluga Lanka', tagline: '', fromAddress: '', fromTel: '', fromEmail: '', fromWeb: '', regNo: '',
  invoiceNo: '', invoiceDate: '', dueDate: '', terms: 'Due upon receipt', currency: 'LKR', billName: '', billAddress: '',
  items: [{ title: '', details: '', qty: 1, rate: 0 }], discount: 0, paid: 0, acctId: 'custom', accName: '', bank: '', branch: '', accNo: '', payNote: '', notes: '',
  signDate: '', signName: '', signTitle: '', footerNote: 'Thank you for your business.'
};
