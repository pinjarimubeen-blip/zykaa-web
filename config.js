// Zaika Configuration
// Safe to expose in frontend because Supabase RLS protects all tables & storage.
const Zaika_CONFIG = {
  SUPABASE_URL: "https://tcanjloriaebmkpywkju.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_EMIRHB0d0B4X8geS6bl25Q_2G3YzP6z",
  DEFAULT_WHATSAPP: "919702975311", // Your WhatsApp number (e.g., 919702975311)
  CAMPUS_NAME: "AVIT Campus, Paiyanur, Chennai"
};

// Initialize Supabase Client
const supabaseClient = window.supabase.createClient(
  Zaika_CONFIG.SUPABASE_URL,
  Zaika_CONFIG.SUPABASE_ANON_KEY
);