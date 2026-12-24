// Logos, colours, signature and bank details are edited in the app: Businesses page.
// Extra bank accounts you can choose on an invoice ("Where the client pays"). The choice is saved with the invoice,
// so your client sees the same account in the portal. Without a choice, the business's own bank details are used.
export const BANK_ACCOUNTS = [
  { id: 'himsara', label: 'H.H.P. Himsara – Seylan Bank, Matara', phone: '0760414720',
    signer: { name: 'H.H. Pamuda Himsara', title: '', noSig: true }, // noSig: leave the signature area blank for hand-signing
    details: 'Account name: H.H.P. Himsara\nBank: Seylan Bank\nBranch: Matara\nAccount no.: 002030386666120\nContact no.: 0760414720' }
];
