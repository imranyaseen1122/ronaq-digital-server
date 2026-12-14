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
    "urdu": "Professional editing for short videos — with fast cuts, captions and music",
    "category": "video",
    "icon": "🎬",
    "includes": ["Fast cuts & smooth transitions", "Urdu / English captions (subtitles)", "Music & sound effects add", "Strong hook start — first 3 seconds"],
    "best": "For TikTok, Instagram Reels and YouTube Shorts",
    "whatsapp_enabled": true
  },
  {
    "name": "Long Video Editing — YouTube",
    "urdu": "Complete editing for YouTube videos — vlog, review or informational video",
    "category": "video",
    "icon": "📺",
    "includes": ["Intro / outro & clean cuts", "Captions, titles & overlays", "Background music (balanced volume)", "Frame suggestions for your thumbnail"],
    "best": "For YouTube channels",
    "whatsapp_enabled": true
  },
  {
    "name": "Logo Design",
    "urdu": "A unique logo for your business, shop or page",
    "category": "design",
    "icon": "👑",
    "includes": ["Design matched to your business name", "Choose from 2–3 design options", "Final logo in a clear file", "Also prepared in profile photo size"],
    "best": "For new businesses, shops and pages",
    "whatsapp_enabled": true
  },
  {
    "name": "Post & Banner Design",
    "urdu": "Facebook / Instagram posts, sale banners and offer designs",
    "category": "design",
    "icon": "🖼️",
    "includes": ["Product or offer post design", "Sale / discount banner", "WhatsApp status size also available", "Text in Urdu or English — as you like"],
    "best": "For store offers and daily posts",
    "whatsapp_enabled": true
  },
  {
    "name": "TikTok Account Setup",
    "urdu": "TikTok account fully ready — everything set, from profile to bio",
    "category": "setup",
    "icon": "🎵",
    "includes": ["Profile photo & name set", "Bio written and ready", "Category & basic settings", "Guidance for your first video"],
    "best": "For anyone starting a new TikTok",
    "whatsapp_enabled": true
  },
  {
    "name": "Facebook Page Setup",
    "urdu": "Business or creator Facebook page — complete setup",
    "category": "setup",
    "icon": "📘",
    "includes": ["Profile + cover photo set", "About / bio & contact info", "Category, timing & page settings", "WhatsApp button linked on the page"],
    "best": "For business and shop pages",
    "whatsapp_enabled": true
  },
  {
    "name": "Complete Account Setup — All Platforms",
    "urdu": "TikTok, Facebook, Instagram, YouTube — all accounts set up together",
    "category": "setup",
    "icon": "🌐",
    "includes": ["Same name & branding on all platforms", "Profile, bio & links set everywhere", "Pages connected to each other", "Everything ready — just start posting"],
    "best": "For anyone starting everywhere at once",
    "whatsapp_enabled": true
  },
  {
    "name": "Social Media Management — Monthly",
    "urdu": "Monthly care of your pages — posts, design and schedule",
    "category": "social",
    "icon": "📈",
    "includes": ["Regular posting schedule", "Post design included", "Posts for offers & campaigns", "Monthly progress on WhatsApp"],
    "best": "For busy shop owners",
    "whatsapp_enabled": true
  },
  {
    "name": "Premium Account",
    "urdu": "Premium accounts are available — details and price on WhatsApp",
    "category": "extra",
    "icon": "⭐",
    "includes": ["Ask on WhatsApp for the account you need", "Availability is confirmed first", "Price is confirmed on WhatsApp", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details and price only on WhatsApp — confirm first, then order",
    "whatsapp_enabled": true
  },
  {
    "name": "Service — Any Digital Service",
    "urdu": "Need another digital service not in the list above? Tell us on WhatsApp",
    "category": "extra",
    "icon": "🧰",
    "includes": ["Send your requirement on WhatsApp", "If it can be done, price and time will be confirmed", "Small or big job — ask first", "Payment advance — JazzCash / Easypaisa"],
    "best": "You can also ask for a service not in the list",
    "whatsapp_enabled": true
  },
  {
    "name": "Digital Marketing Course",
    "urdu": "A course to learn digital marketing is available — details on WhatsApp",
    "category": "extra",
    "icon": "🎓",
    "includes": ["Course details are given on WhatsApp", "Price is confirmed on WhatsApp", "If you have a question, ask on WhatsApp first", "Payment advance — JazzCash / Easypaisa"],
    "best": "For anyone who wants to learn digital marketing",
    "whatsapp_enabled": true
  },
  {
    "name": "TikTok Accounts — UK & All Countries",
    "urdu": "TikTok UK accounts and accounts for other countries are available — details on WhatsApp",
    "category": "extra",
    "icon": "🌍",
    "includes": ["TikTok UK account available", "USA, Canada and other countries — ask on WhatsApp", "Availability is confirmed first", "Price is confirmed on WhatsApp", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details and price only on WhatsApp — confirm first, then order",
    "whatsapp_enabled": true
  },
  {
    "name": "Muse AI Account",
    "urdu": "Muse AI accounts are available — details and price on WhatsApp",
    "category": "extra",
    "icon": "🤖",
    "includes": ["Muse AI account available", "Availability is confirmed first", "Price is confirmed on WhatsApp", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details and price only on WhatsApp — confirm first, then order",
    "whatsapp_enabled": true
  },
  {
    "name": "Muse AI Tokens",
    "urdu": "Muse AI tokens are available — details and price on WhatsApp",
    "category": "extra",
    "icon": "🔑",
    "includes": ["Muse AI tokens — ask on WhatsApp", "Availability is confirmed first", "Price is confirmed on WhatsApp", "Payment advance — JazzCash / Easypaisa"],
    "best": "Details and price only on WhatsApp — confirm first, then order",
    "whatsapp_enabled": true
  },
];

const SETTINGS = [
  ['store_whatsapp', process.env.STORE_WHATSAPP || '+923372856143'],
  ['store_city', 'Mailsi, District Vehari, Punjab'],
  ['jazzcash_instructions', 'You will get the JazzCash number on WhatsApp. Please contact us on WhatsApp after placing your order.'],
  ['easypaisa_instructions', 'You will get the Easypaisa number on WhatsApp. Please contact us on WhatsApp after placing your order.'],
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
