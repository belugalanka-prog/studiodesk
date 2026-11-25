// Built-in preset for the Invoice Maker. Edit the text here, or delete this file's contents
// and upload your own logo/signature inside the tool (saved only in your own browser).
export const DEFAULTS = {
  logoUrl: 'assets/img/beluga-logo.png',
  signatureUrl: 'assets/img/signature.png',
  fromName: 'Beluga Lanka',
  fromAddress: '20D Samagi Mawatha, Godagama, Matara.',
  fromTel: '071-8844402',
  invoiceNo: '',
  invoiceDate: '',
  consignee: 'Matara District Private Pharmacy Owners Association, Matara',
  items: [{
    desc: 'Charges for Production of Video Documentary\n(Script writing / AI Videography & Animation / Voice over / Productions)',
    qty: 1, rate: 35000
  }],
  discount: 15000,
  payNote: 'Payments - please draw the cheque under "H.H.PRIYANTHA"\nPeoples Bank-Uyanwatta Branch - Account No.032-2-001-3-0018605',
  signDate: '2025/12/15',
  signName: '(Priyantha Heenpella)',
  signTitle: 'Former News Manager/News Presenter - Rhythem FM &\nTNL Radio Networks(pvt) Ltd'
};
export const DEFAULT_PRESET_NAME = 'Beluga Lanka – Pharmacy Owners Association';
