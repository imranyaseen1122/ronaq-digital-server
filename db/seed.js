// Ronaq Digital - seed the 14 live services (names and descriptions exactly as
// shown on the live store). Run once after creating the tables and running
// migrations/002-whatsapp-and-services.sql:  npm run seed   (or: node db/seed.js)
// Safe to run again: services are matched by name and updated, never duplicated.
//
// Services have NO prices on the store - details and price are confirmed on
// WhatsApp only. NO Cash on Delivery on digital services: payment is advance
// JazzCash / Easypaisa, and the number is shared on WhatsApp.
// whatsapp_enabled defaults to TRUE for every service - the admin can switch any
// service's WhatsApp button off in the panel.

require('dotenv').config();
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

const SERVICES = [
  {
    "name": "Short Video Editing — TikTok / Reels / Shorts",
    "urdu": "Chhoti videos ki professional editing — fast cuts, captions aur music ke saath",
    "category": "video",
    "icon": "🎬",
    "includes": ["Fast cuts & smooth transitions", "Urdu / English captions (subtitles)", "Music & sound effects add", "Hook start — pehle 3 seconds mazboot"],
    "best": "TikTok, Instagram Reels, YouTube Shorts ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Long Video Editing — YouTube",
    "urdu": "YouTube videos ki mukammal editing — vlog, review ya informational video",
    "category": "video",
    "icon": "📺",
    "includes": ["Intro / outro & clean cuts", "Captions, titles & overlays", "Background music (balanced volume)", "Thumbnail ke liye frame suggestions"],
    "best": "YouTube channels ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Logo Design",
    "urdu": "Apne business, shop ya page ke liye unique logo",
    "category": "design",
    "icon": "👑",
    "includes": ["Business naam ke hisaab se design", "2–3 design options mein se choice", "Final logo clear file mein", "Profile photo ke size mein bhi tayyar"],
    "best": "Naye business, shop aur pages ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Post & Banner Design",
    "urdu": "Facebook / Instagram posts, sale banners aur offer designs",
    "category": "design",
    "icon": "🖼️",
    "includes": ["Product ya offer post design", "Sale / discount banner", "WhatsApp status size bhi available", "Text Urdu ya English — jaise chahiye"],
    "best": "Store offers aur roz ki posts ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "TikTok Account Setup",
    "urdu": "TikTok account bilkul ready — profile se bio tak sab set",
    "category": "setup",
    "icon": "🎵",
    "includes": ["Profile photo & naam set", "Bio likh kar tayyar", "Category & basic settings", "Pehli video ke liye guidance"],
    "best": "Naya TikTok shuru karne walon ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Facebook Page Setup",
    "urdu": "Business ya creator Facebook page — mukammal setup",
    "category": "setup",
    "icon": "📘",
    "includes": ["Profile + cover photo set", "About / bio & contact info", "Category, timing & page settings", "WhatsApp button page par link"],
    "best": "Business aur shop pages ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Complete Account Setup — All Platforms",
    "urdu": "TikTok, Facebook, Instagram, YouTube — sab accounts ek saath handle / setup",
    "category": "setup",
    "icon": "🌐",
    "includes": ["Sab platforms par same naam & branding", "Har jagah profile, bio & links set", "Ek doosre se connected pages", "Sab kuch ready — bas post karein"],
    "best": "Jo sab jagah ek saath shuru karna chahte hain",
    "whatsapp_enabled": true
  },
  {
    "name": "Social Media Management — Monthly",
    "urdu": "Aap ke pages ki monthly dekh bhaal — posts, design aur schedule",
    "category": "social",
    "icon": "📈",
    "includes": ["Regular posts ka schedule", "Post design included", "Offers & campaigns ki posts", "Monthly progress WhatsApp par"],
    "best": "Busy shop owners ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "Premium Account",
    "urdu": "Premium accounts available hain — tafseel aur price WhatsApp par",
    "category": "extra",
    "icon": "⭐",
    "includes": ["Jo account chahiye, WhatsApp par poochhein", "Availability pehle confirm ki jayegi", "Price WhatsApp par confirm hogi", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details aur price sirf WhatsApp par — pehle confirm, phir order",
    "whatsapp_enabled": true
  },
  {
    "name": "Service — Koi Bhi Digital Service",
    "urdu": "Upar wali list ke ilawa koi aur digital service chahiye? WhatsApp par bata dein",
    "category": "extra",
    "icon": "🧰",
    "includes": ["Apni requirement WhatsApp par bhejein", "Ho sakegi to price aur time confirm kar diya jayega", "Chhota ya bara kaam — pehle poochh lein", "Payment advance — JazzCash / Easypaisa"],
    "best": "Jo service list mein nahi, woh bhi poochh sakte hain",
    "whatsapp_enabled": true
  },
  {
    "name": "Digital Marketing Course",
    "urdu": "Digital marketing seekhne ke liye course available hai — tafseel WhatsApp par",
    "category": "extra",
    "icon": "🎓",
    "includes": ["Course ki tafseel WhatsApp par milegi", "Price WhatsApp par confirm hogi", "Sawal ho to pehle WhatsApp par poochh lein", "Payment advance — JazzCash / Easypaisa"],
    "best": "Digital marketing seekhne walon ke liye",
    "whatsapp_enabled": true
  },
  {
    "name": "TikTok Accounts — UK & All Countries",
    "urdu": "TikTok UK account aur doosre countries ke accounts available hain — tafseel WhatsApp par",
    "category": "extra",
    "icon": "🌍",
    "includes": ["TikTok UK account available", "USA, Canada aur doosre countries — WhatsApp par poochhein", "Availability pehle confirm ki jayegi", "Price WhatsApp par confirm hogi", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details aur price sirf WhatsApp par — pehle confirm, phir order",
    "whatsapp_enabled": true
  },
  {
    "name": "Muse AI Account",
    "urdu": "Muse AI account available hai — tafseel aur price WhatsApp par",
    "category": "extra",
    "icon": "🤖",
    "includes": ["Muse AI account available", "Availability pehle confirm ki jayegi", "Price WhatsApp par confirm hogi", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details aur price sirf WhatsApp par — pehle confirm, phir order",
    "whatsapp_enabled": true
  },
  {
    "name": "Muse AI Tokens",
    "urdu": "Muse AI tokens available hain — tafseel aur price WhatsApp par",
    "category": "extra",
    "icon": "🔑",
    "includes": ["Muse AI tokens — WhatsApp par poochhein", "Availability pehle confirm ki jayegi", "Price WhatsApp par confirm hogi", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details aur price sirf WhatsApp par — pehle confirm, phir order",
    "whatsapp_enabled": true
  },
];

const SETTINGS = [
  ['store_whatsapp', process.env.STORE_WHATSAPP || '+923372856143'],
  ['store_city', 'Mailsi, District Vehari, Punjab'],
  ['jazzcash_instructions', 'JazzCash number WhatsApp par milega. Order ke baad WhatsApp par rabta karein.'],
  ['easypaisa_instructions', 'Easypaisa number WhatsApp par milega. Order ke baad WhatsApp par rabta karein.'],
];

// Runs the seed against the given pool (defaults to this file's own pool)
// and returns the counts, e.g. { services: 14 }. Safe to run again:
// services are matched by name and updated, never duplicated. Exported so
// the admin panel (POST /api/admin/seed) can run the same seed without a
// server shell. A pool passed in by the caller (the running server) is left
// open; only this file's own pool is closed, and only on the CLI path.
async function seedDatabase(externalPool) {
  const seedPool = externalPool || pool;
  const client = await seedPool.connect();
  try {
    await client.query('BEGIN');
    for (const s of SERVICES) {
      const existing = await client.query('SELECT id FROM services WHERE name = $1', [s.name]);
      if (existing.rows.length === 0) {
        await client.query(
          'INSERT INTO services (name, urdu, category, icon, includes, best, whatsapp_enabled, active) VALUES ($1, $2, $3, $4, $5, $6, $7, TRUE)',
          [s.name, s.urdu, s.category, s.icon, s.includes, s.best, s.whatsapp_enabled]
        );
      } else {
        await client.query(
          'UPDATE services SET urdu = $2, category = $3, icon = $4, includes = $5, best = $6, whatsapp_enabled = $7, updated_at = NOW() WHERE id = $1',
          [existing.rows[0].id, s.urdu, s.category, s.icon, s.includes, s.best, s.whatsapp_enabled]
        );
      }
    }
    for (const [key, value] of SETTINGS) {
      await client.query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING',
        [key, value]
      );
    }
    await client.query('COMMIT');
    const count = await seedPool.query('SELECT COUNT(*)::int AS n FROM services');
    return { services: count.rows[0].n };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    if (!externalPool) await pool.end();
  }
}

// CLI entry point: `npm run seed` (or `node db/seed.js`).
async function main() {
  try {
    const counts = await seedDatabase();
    console.log('Seed complete. Services in database:', counts.services);
  } catch (err) {
    console.error('Seed failed:', err.message);
    process.exitCode = 1;
  }
}

if (require.main === module) {
  main();
}

module.exports = { seedDatabase };
