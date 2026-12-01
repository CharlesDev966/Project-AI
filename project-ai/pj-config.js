/* Project AI settings. Edit this file, not the code. */
window.PJ_CONFIG = {
  /* Supabase project. This is the Project AI Supabase project. The anon key is public by design; the SQL file turns on the row security that protects the data. */
  supabaseUrl: "https://oebpehpqvyrapcjsdzaq.supabase.co",
  supabaseKey: "sb_publishable_ga5_gakso17PartQOIZuYw_2zUdU4gG",
  /* Where students send money */
  bank: { name: "OPay", no: "8062084388", holder: "ETIM UBONG CHARLES" },
  /* Optional: your WhatsApp number with country code, digits only (e.g. 2348012345678). Leave empty to hide the receipt button. */
  whatsapp: "",
  /* Access length is set in pj-referrals.sql (pj_grant). Prices here must match the pricing section. */
  plans: [
    { id: "monthly",  name: "Monthly",  price: 8000,  note: "30 days" },
    { id: "semester", name: "Semester", price: 30000, note: "Best for final year" },
    { id: "group",    name: "Group of 5", price: 25000, note: "each, split with coursemates" }
  ]
};/* Project AI settings. Edit this file, not the code. */
window.PJ_CONFIG = {
  /* Supabase project. This is the same project NUASA Library uses, so one account and one referrals list work on both sites. The anon key is public by design; the SQL file turns on the row security that protects the data. */
  supabaseUrl: "https://wcikankedtelqbojzjdm.supabase.co",
  supabaseKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6IndjaWthbmtlZHRlbHFib2p6amRtIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE4NzQ4ODAsImV4cCI6MjEwNzQ1MDg4MH0.lo1ZscA3uVBsggtxHW9U2YPPDhQAWYa3pATioq83wQ4",
  /* Where students send money */
  bank: { name: "OPay", no: "8062084388", holder: "ETIM UBONG CHARLES" },
  /* Optional: your WhatsApp number with country code, digits only (e.g. 2348012345678). Leave empty to hide the receipt button. */
  whatsapp: "",
  /* Access length is set in pj-referrals.sql (pj_grant). Prices here must match the pricing section. */
  plans: [
    { id: "monthly",  name: "Monthly",  price: 8000,  note: "30 days" },
    { id: "semester", name: "Semester", price: 30000, note: "Best for final year" },
    { id: "group",    name: "Group of 5", price: 25000, note: "each, split with coursemates" }
  ]
};
