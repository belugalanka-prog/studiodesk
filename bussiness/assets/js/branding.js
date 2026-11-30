// Branding used on invoice PDFs. The business NAME, address, phone, email and bank details come from
// Settings (business_settings); only the things that have no Settings field live here.
// To rebrand: replace assets/img/logo.png and assets/img/signature.png (same file names) and edit below.
export const BRANDING = {
  tagline: 'CREATIVE • MEDIA • PRODUCTION',
  logo: '../img/logo.png',            // relative to assets/js/
  signature: '../img/signature.png',  // set to '' to leave the signature area blank for hand-signing
  signatoryName: 'Priyantha Heenpella',
  signatoryTitle: 'Former News Manager / News Presenter - Rhythem FM & TNL Radio Networks (Pvt) Ltd',
  thanks: 'Thank you for your business.'
};

// Extra bank accounts you can pick when downloading an invoice PDF (admin invoice page).
// "Default" always means whatever is saved in Settings > Bank / payment details.
export const BANK_ACCOUNTS = [
  { id: 'himsara', label: 'H.H.P. Himsara – Seylan Bank, Matara', phone: '0760414720',
    signer: { name: 'H.H. Pamuda Himsara', title: '', noSig: true }, // noSig: leave the signature area blank for hand-signing
    details: 'Account name: H.H.P. Himsara\nBank: Seylan Bank\nBranch: Matara\nAccount no.: 002030386666120\nContact no.: 0760414720' }
];
