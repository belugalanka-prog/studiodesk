// Built-in preset for the Invoice Maker. Edit the text here, or empty it and upload your own
// logo/signature inside the tool (those stay only in your own browser).
export const DEFAULTS = {
  v: 2,
  brand: 'beluga',
  logoUrl: 'assets/img/beluga-logo.png',
  signatureUrl: 'assets/img/signature.png',
  fromName: 'Beluga Lanka',
  tagline: 'CREATIVE • MEDIA • PRODUCTION',
  fromAddress: '20/D, Samagi Mawatha, Godagama, Matara',
  fromTel: '071-8844402',
  fromEmail: '',
  fromWeb: '',
  regNo: '',
  invoiceNo: 'INV-26008',
  invoiceDate: '2025-12-15',
  dueDate: '',
  terms: 'Due upon receipt',
  currency: 'LKR',
  billName: 'Matara District Private Pharmacy Owners Association',
  billAddress: 'Matara, Sri Lanka',
  items: [{
    title: 'Video Documentary Production Services',
    details: 'Scriptwriting and content development\nAI-assisted video production and animation\nProfessional voice-over\nVideo editing and post-production',
    qty: 1, rate: 35000
  }],
  discount: 15000,
  paid: 0,
  acctId: 'priyantha',
  accName: 'H.H. Priyantha',
  bank: "People's Bank",
  branch: 'Uyanwatta',
  accNo: '032-2-001-3-0018605',
  payNote: 'Please draw cheques in favour of "H.H. PRIYANTHA".',
  notes: '',
  signDate: '2025-12-15',
  signName: 'Priyantha Heenpella',
  signTitle: 'Former News Manager / News Presenter - Rhythem FM & TNL Radio Networks (Pvt) Ltd\nBeluga Lanka',
  footerNote: 'Thank you for your business.'
};
export const DEFAULT_PRESET_NAME = 'Beluga Lanka – Pharmacy Owners Association';

// Bank accounts you can choose from in "Payment details". Add more here if needed.
export const ACCOUNTS = [
  { id: 'priyantha', label: "H.H. Priyantha – People's Bank, Uyanwatta", accName: 'H.H. Priyantha', bank: "People's Bank", branch: 'Uyanwatta', accNo: '032-2-001-3-0018605', payNote: 'Please draw cheques in favour of "H.H. PRIYANTHA".', signName: 'Priyantha Heenpella', signTitle: 'Former News Manager / News Presenter - Rhythem FM & TNL Radio Networks (Pvt) Ltd\nBeluga Lanka', signImg: true, tel: '071-8844402' },
  { id: 'himsara', label: 'H.H.P. Himsara – Seylan Bank, Matara', accName: 'H.H.P. Himsara', bank: 'Seylan Bank', branch: 'Matara', accNo: '002030386666120', payNote: 'Contact no.: 0760414720', signName: 'H.H. Pamuda Himsara', signTitle: 'Beluga Lanka', signImg: false, tel: '0760414720' }
];
