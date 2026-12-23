// JIVE Marketplace Live Configuration
const JIVE_CONFIG = {
  SUPABASE_URL: "https://" + "nkrzsalrjvvzweiomkhs.supabase.co",
  SUPABASE_KEY: "sb_publishable_WVz0SQWa_Cj79AmHpohF9w_pcMwS739",
  PAYSTACK_PUBLIC_KEY: "pk_test_6681b97aef3e5b87485382aaa85b396623cff8e3",
  CURRENCY: "GHS",
  CURRENCY_SYMBOL: "₵",
  PLATFORM_COMMISSION_RATE: 0.05 // 5% platform fee per sale
};

// Initialize Supabase Client
const supabaseClient = window.supabase.createClient(
  JIVE_CONFIG.SUPABASE_URL,
  JIVE_CONFIG.SUPABASE_KEY
);
