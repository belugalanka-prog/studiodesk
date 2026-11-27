// Branding used on invoice PDFs. The business NAME, address, phone, email and bank details come from
// Settings (business_settings); only the things that have no Settings field live here.
// To rebrand: replace assets/img/logo.png and assets/img/signature.png (same file names) and edit below.
export const BRANDING = {
  tagline: 'CREATIVE • MEDIA • PRODUCTION',
  logo: '../img/logo.png',            // relative to assets/js/
  signature: '../img/signature.png',  // set to '' to leave the signature area blank for hand-signing
  signatoryName: 'Priyantha Heenpella',
  signatoryTitle: 'Former News Manager / News Presenter',
  thanks: 'Thank you for your business.'
};
