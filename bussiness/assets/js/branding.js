// Bank accounts you can choose on an invoice ("Where the client pays"). They are kept in the database
// (table bank_accounts), never in this file, because every file of the website can be opened by anyone.
import { supabase } from './supabase.js';
let list;
export const bankAccounts = () => list ||= supabase.from('bank_accounts').select('*').order('label').then(({ data, error }) => {
  if (!error) return data;
  list = null;
  if (/bank_accounts/.test(error.message || '')) return [];      // private-details.sql has not been run yet
  throw error;
});
