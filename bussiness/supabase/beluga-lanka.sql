-- Sets the business details printed on invoice PDFs to Beluga Lanka.
-- Run once in the Supabase SQL editor. You can also edit any of these later in Settings (the business name included).
update public.business_settings set
  business_name = 'Beluga Lanka',
  currency      = 'LKR',
  address       = E'20/D, Samagi Mawatha, Godagama,\nMatara',
  phone         = '071-8844402',
  email         = 'belugalanka@gmail.com',
  payment_terms = 'Due upon receipt',
  bank_details  = E'Account name: H.H. Priyantha\nBank: People''s Bank\nBranch: Uyanwatta\nAccount no.: 032-2-001-3-0018605\nPlease draw cheques in favour of "H.H. PRIYANTHA".'
where id;
