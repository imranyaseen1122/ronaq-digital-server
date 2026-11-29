// Ronaq Digital - Express app: services storefront API + server-side admin panel.
//
// Services have NO prices on the store: details and price are confirmed on
// WhatsApp only. There is NO Cash on Delivery on digital services - payment
// is advance JazzCash / Easypaisa, and the number is shared on WhatsApp.
//
// All admin authentication happens here on the server. No password, secret or
// credential is ever sent to the browser. The storefront never shows the
// store contact email address. Both stores (Ronaq Deals + Ronaq Digital)
// share one Supabase database, so one admin login works for both.

require('dotenv').config();
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const session = require('express-session');
const pgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const speakeasy = require('speakeasy');
const QRCode = require('qrcode');
const { Pool } = require('pg');

// Seeding from the admin panel (POST /api/admin/seed) reuses the same
// idempotent upsert as `npm run seed`. Requiring the module does not run
// the seed - db/seed.js only seeds when run directly.
const { seedDatabase } = require('./db/seed');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

// ---------------------------------------------------------------------------
// Database (shared with Ronaq Deals - one Supabase project, "ronaq-stores")
// ---------------------------------------------------------------------------

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || '',
  ssl: process.env.DATABASE_URL ? { rejectUnauthorized: false } : false,
});

pool.on('error', (err) => console.error('Database pool error:', err.message));

function dbAvailable() {
  return Boolean(process.env.DATABASE_URL);
}

async function query(text, params) {
  if (!dbAvailable()) {
    const err = new Error('Database is not configured (DATABASE_URL is missing).');
    err.code = 'DB_NOT_CONFIGURED';
    throw err;
  }
  return pool.query(text, params);
}

// ---------------------------------------------------------------------------
// Middleware
// ---------------------------------------------------------------------------

app.use(express.json({ limit: '512kb' }));
app.use(express.urlencoded({ extended: false, limit: '512kb' }));

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});

// Public catalogue responses are the same for every visitor, so the edge may
// cache them briefly (60s, stale served while revalidating). New services
// then appear publicly within a minute of saving. Admin, checkout and
// per-order endpoints must never use this.
function setPublicCache(res) {
  res.set('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
}

const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.SESSION_SECRET) {
  console.warn('WARNING: SESSION_SECRET is not set. Admin sessions will not survive a restart.');
}

// Sessions live in Postgres (connect-pg-simple) so an admin login survives
// across serverless invocations on Vercel, where each request may run in a
// fresh instance and in-memory sessions would be lost. The `session` table
// is created by migrations/003-session-table.sql - run it in Supabase once,
// next to the base schema and migration 002. When no DATABASE_URL is set
// (local boot without a database) the built-in memory store is used instead,
// exactly as before, and the app still boots with an honest 503.
const sessionStore = dbAvailable()
  ? new pgSession({ pool, tableName: 'session', createTableIfMissing: false })
  : undefined;
if (sessionStore) {
  sessionStore.on('error', (err) => console.error('Session store error:', err.message));
}

app.use(
  session({
    name: 'ronaq_digital_admin',
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: sessionStore,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 12 * 60 * 60 * 1000,
    },
  })
);

// Simple in-memory login rate limit: 8 attempts per IP per 15 minutes.
const loginAttempts = new Map();
function loginRateLimit(req, res, next) {
  const key = req.ip || 'unknown';
  const now = Date.now();
  const entry = loginAttempts.get(key) || { count: 0, resetAt: now + 15 * 60 * 1000 };
  if (now > entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + 15 * 60 * 1000;
  }
  entry.count += 1;
  loginAttempts.set(key, entry);
  if (entry.count > 8) {
    return res.status(429).json({ error: 'Too many login attempts. Please wait 15 minutes and try again.' });
  }
  next();
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const SERVICE_CATEGORIES = [
  { slug: 'video', label: 'Video Editing' },
  { slug: 'design', label: 'Design' },
  { slug: 'setup', label: 'Account Setup' },
  { slug: 'social', label: 'Social Media' },
  { slug: 'extra', label: 'More Services' },
];
const SERVICE_CATEGORY_SLUGS = SERVICE_CATEGORIES.map((c) => c.slug);

const DEFAULT_SETTINGS = {
  jazzcash_instructions: 'JazzCash number WhatsApp par milega. Order ke baad WhatsApp par rabta karein.',
  easypaisa_instructions: 'Easypaisa number WhatsApp par milega. Order ke baad WhatsApp par rabta karein.',
  store_whatsapp: '+923372856143',
  store_city: 'Mailsi, District Vehari, Punjab',
};

let settingsCache = null;
let settingsCacheAt = 0;

async function getSettings() {
  const now = Date.now();
  if (settingsCache && now - settingsCacheAt < 60 * 1000) return settingsCache;
  const merged = { ...DEFAULT_SETTINGS };
  try {
    const res = await query('SELECT key, value FROM settings', []);
    for (const row of res.rows) merged[row.key] = row.value;
  } catch (err) {
    if (err.code !== 'DB_NOT_CONFIGURED') throw err;
  }
  settingsCache = merged;
  settingsCacheAt = now;
  return merged;
}

function clearSettingsCache() {
  settingsCache = null;
}

function publicService(row) {
  return {
    id: row.id,
    name: row.name,
    urdu: row.urdu,
    category: row.category,
    icon: row.icon,
    image: row.image || '',
    includes: Array.isArray(row.includes) ? row.includes : [],
    best: row.best,
    // The public store only shows a WhatsApp order button for this service
    // when whatsapp_enabled is true (set in the admin panel, default Yes).
    whatsapp_enabled: row.whatsapp_enabled !== false,
  };
}

function requireAdmin(req, res, next) {
  if (!req.session || !req.session.adminId) {
    return res.status(401).json({ error: 'Admin login required.' });
  }
  next();
}

function handleError(res, err) {
  if (err.code === 'DB_NOT_CONFIGURED') {
    return res.status(503).json({ error: 'Database is not set up yet. Please finish the Supabase + Render setup in the README.' });
  }
  console.error(err);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
}

// ---------------------------------------------------------------------------
// Public pages
// ---------------------------------------------------------------------------

app.use(express.static(path.join(__dirname, 'public')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'index.html'));
});

app.get('/admin', (req, res) => {
  res.sendFile(path.join(__dirname, 'admin.html'));
});

// ---------------------------------------------------------------------------
// Public API: services + settings (never the contact email)
// ---------------------------------------------------------------------------

app.get('/api/services', async (req, res) => {
  setPublicCache(res);
  try {
    const category = String(req.query.category || '').trim();
    const search = String(req.query.q || '').trim();
    const clauses = ['active = TRUE'];
    const params = [];
    if (category && SERVICE_CATEGORY_SLUGS.includes(category)) {
      params.push(category);
      clauses.push('category = $' + params.length);
    }
    if (search) {
      params.push('%' + search.toLowerCase() + '%');
      clauses.push('(LOWER(name) LIKE $' + params.length + ' OR LOWER(urdu) LIKE $' + params.length + ')');
    }
    const result = await query(
      'SELECT id, name, urdu, category, icon, image, includes, best, whatsapp_enabled FROM services WHERE ' +
        clauses.join(' AND ') + ' ORDER BY id ASC',
      params
    );
    res.json({ services: result.rows.map(publicService), categories: SERVICE_CATEGORIES });
  } catch (err) {
    handleError(res, err);
  }
});

app.get('/api/services/:id', async (req, res) => {
  setPublicCache(res);
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid service.' });
    const result = await query(
      'SELECT id, name, urdu, category, icon, image, includes, best, whatsapp_enabled FROM services WHERE id = $1 AND active = TRUE',
      [id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Service not found.' });
    res.json({ service: publicService(result.rows[0]) });
  } catch (err) {
    handleError(res, err);
  }
});

// Only safe, public settings are exposed here. The contact email is never sent.
app.get('/api/public-settings', async (req, res) => {
  setPublicCache(res);
  try {
    const settings = await getSettings();
    res.json({
      jazzcash_instructions: settings.jazzcash_instructions,
      easypaisa_instructions: settings.easypaisa_instructions,
      store_whatsapp: settings.store_whatsapp,
      store_city: settings.store_city,
    });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Admin: setup, login, TOTP
// ---------------------------------------------------------------------------

app.get('/api/admin/status', async (req, res) => {
  try {
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    // The admin email address is NEVER sent to the browser, so it can never
    // appear on any page. The panel only needs to know whether someone is in.
    res.json({
      has_admin: count.rows[0].n > 0,
      logged_in: Boolean(req.session && req.session.adminId),
      totp_enabled: Boolean(req.session && req.session.totpEnabled),
    });
  } catch (err) {
    handleError(res, err);
  }
});

// Create the FIRST admin account. Only works when no admin exists yet.
// There is no preset password anywhere in this code.
app.post('/api/admin/setup', loginRateLimit, async (req, res) => {
  try {
    // The admin login name is an email address. It is stored in admin_users
    // and is never shown on any page.
    const username = String(req.body.email || req.body.username || '').trim().slice(0, 120);
    const password = String(req.body.password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(username)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters.' });
    }
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    if (count.rows[0].n > 0) {
      return res.status(403).json({ error: 'An admin account already exists. Please log in.' });
    }
    const hash = await bcrypt.hash(password, 12);
    const created = await query(
      'INSERT INTO admin_users (username, password_hash) VALUES ($1, $2) RETURNING id, username',
      [username, hash]
    );
    req.session.adminId = created.rows[0].id;
    req.session.username = created.rows[0].username;
    req.session.totpEnabled = false;
    res.json({ ok: true, message: 'Admin account created. Please set up the authenticator code next.' });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(400).json({ error: 'That email already has an admin account.' });
    }
    handleError(res, err);
  }
});

app.post('/api/admin/login', loginRateLimit, async (req, res) => {
  try {
    const username = String(req.body.email || req.body.username || '').trim();
    const password = String(req.body.password || '');
    const token = String(req.body.token || '').trim();
    const result = await query(
      'SELECT id, username, password_hash, totp_secret, totp_enabled FROM admin_users WHERE username = $1',
      [username]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    const admin = result.rows[0];
    const passwordOk = await bcrypt.compare(password, admin.password_hash);
    if (!passwordOk) {
      return res.status(401).json({ error: 'Wrong email or password.' });
    }
    if (admin.totp_enabled) {
      if (!token) {
        req.session.pendingAdminId = admin.id;
        return res.json({ need_totp: true });
      }
      const verified = speakeasy.totp.verify({
        secret: admin.totp_secret,
        encoding: 'base32',
        token,
        window: 1,
      });
      if (!verified) {
        return res.status(401).json({ error: 'Wrong authenticator code.' });
      }
    }
    req.session.adminId = admin.id;
    req.session.username = admin.username;
    req.session.totpEnabled = Boolean(admin.totp_enabled);
    delete req.session.pendingAdminId;
    res.json({ ok: true, totp_setup_required: !admin.totp_enabled });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/admin/totp-verify', loginRateLimit, async (req, res) => {
  try {
    const token = String(req.body.token || '').trim();
    const pendingId = req.session ? req.session.pendingAdminId : null;
    if (!pendingId) {
      return res.status(400).json({ error: 'Please log in with your password first.' });
    }
    const result = await query(
      'SELECT id, username, totp_secret, totp_enabled FROM admin_users WHERE id = $1',
      [pendingId]
    );
    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Admin account not found.' });
    }
    const admin = result.rows[0];
    const verified = speakeasy.totp.verify({
      secret: admin.totp_secret,
      encoding: 'base32',
      token,
      window: 1,
    });
    if (!verified) {
      return res.status(401).json({ error: 'Wrong authenticator code.' });
    }
    req.session.adminId = admin.id;
    req.session.username = admin.username;
    req.session.totpEnabled = true;
    delete req.session.pendingAdminId;
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// Step 1 of 2FA setup: show the QR code. Only for a logged-in admin.
app.get('/api/admin/totp-setup', requireAdmin, async (req, res) => {
  try {
    const secret = speakeasy.generateSecret({ name: 'Ronaq Digital Admin' });
    // NOTE: the secret name never contains the admin email address.
    req.session.totpTempSecret = secret.base32;
    const qr = await QRCode.toDataURL(secret.otpauth_url);
    res.json({ qr, manual_key: secret.base32 });
  } catch (err) {
    handleError(res, err);
  }
});

// Step 2 of 2FA setup: confirm the first code, then turn 2FA on.
app.post('/api/admin/totp-enable', requireAdmin, async (req, res) => {
  try {
    const token = String(req.body.token || '').trim();
    const tempSecret = req.session ? req.session.totpTempSecret : null;
    if (!tempSecret) {
      return res.status(400).json({ error: 'Please open the QR code step first.' });
    }
    const verified = speakeasy.totp.verify({
      secret: tempSecret,
      encoding: 'base32',
      token,
      window: 1,
    });
    if (!verified) {
      return res.status(401).json({ error: 'Wrong code. Please try the current code from your authenticator app.' });
    }
    await query(
      'UPDATE admin_users SET totp_secret = $1, totp_enabled = TRUE WHERE id = $2',
      [tempSecret, req.session.adminId]
    );
    req.session.totpEnabled = true;
    delete req.session.totpTempSecret;
    res.json({ ok: true, message: 'Two-factor authentication is now on.' });
  } catch (err) {
    handleError(res, err);
  }
});

app.post('/api/admin/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('ronaq_digital_admin');
    res.json({ ok: true });
  });
});

// Seed the store data from the admin panel (Vercel has no server shell, so
// `npm run seed` cannot be run there). Admin-only: requires a logged-in
// admin session, exactly like every other admin API. Runs the same
// idempotent upsert as `npm run seed` and returns the counts, so the admin
// can fill a fresh database from the panel itself.
app.post('/api/admin/seed', requireAdmin, async (req, res) => {
  try {
    const counts = await seedDatabase(pool);
    res.json({ ok: true, ...counts });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Admin API: services
// ---------------------------------------------------------------------------

app.get('/api/admin/services', requireAdmin, async (req, res) => {
  try {
    const result = await query(
      'SELECT id, name, urdu, category, icon, image, includes, best, whatsapp_enabled, active, created_at FROM services ORDER BY id ASC',
      []
    );
    res.json({ services: result.rows, categories: SERVICE_CATEGORIES });
  } catch (err) {
    handleError(res, err);
  }
});

function validateServiceInput(body) {
  const name = String(body.name || '').trim().slice(0, 120);
  const urdu = String(body.urdu || '').trim().slice(0, 1000);
  const category = String(body.category || '').trim();
  const icon = String(body.icon || '').trim().slice(0, 10);
  const rawIncludes = Array.isArray(body.includes)
    ? body.includes
    : String(body.includes || '').split('\n');
  const includes = rawIncludes
    .map((item) => String(item || '').trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((item) => item.slice(0, 120));
  const best = String(body.best || '').trim().slice(0, 200);
  const image = String(body.image || '').trim().slice(0, 400000);
  const active = body.active !== false && body.active !== 'false';
  // WhatsApp button toggle from the admin form: Yes (default) = the service
  // shows a WhatsApp order button on the public store; No = it does not.
  const whatsappEnabled = body.whatsapp_enabled !== false && body.whatsapp_enabled !== 'false' && body.whatsapp_enabled !== 'no';
  if (!name) return { error: 'Service name is required.' };
  if (!SERVICE_CATEGORY_SLUGS.includes(category)) return { error: 'Please choose a valid category.' };
  return { name, urdu, category, icon, image, includes, best, active, whatsapp_enabled: whatsappEnabled };
}

app.post('/api/admin/services', requireAdmin, async (req, res) => {
  try {
    const input = validateServiceInput(req.body);
    if (input.error) return res.status(400).json({ error: input.error });
    const result = await query(
      'INSERT INTO services (name, urdu, category, icon, image, includes, best, whatsapp_enabled, active) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id',
      [input.name, input.urdu, input.category, input.icon, input.image, input.includes, input.best, input.whatsapp_enabled, input.active]
    );
    res.json({ ok: true, id: result.rows[0].id });
  } catch (err) {
    handleError(res, err);
  }
});

app.put('/api/admin/services/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid service.' });
    const input = validateServiceInput(req.body);
    if (input.error) return res.status(400).json({ error: input.error });
    const result = await query(
      'UPDATE services SET name = $2, urdu = $3, category = $4, icon = $5, image = $6, includes = $7, best = $8, whatsapp_enabled = $9, active = $10, updated_at = NOW() WHERE id = $1',
      [id, input.name, input.urdu, input.category, input.icon, input.image, input.includes, input.best, input.whatsapp_enabled, input.active]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: 'Service not found.' });
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

app.delete('/api/admin/services/:id', requireAdmin, async (req, res) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (Number.isNaN(id)) return res.status(400).json({ error: 'Invalid service.' });
    await query('DELETE FROM services WHERE id = $1', [id]);
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------------------------------------------------------------------------
// Admin API: settings
// ---------------------------------------------------------------------------

const EDITABLE_SETTINGS = ['jazzcash_instructions', 'easypaisa_instructions'];

app.get('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const settings = await getSettings();
    const out = {};
    for (const key of EDITABLE_SETTINGS) out[key] = settings[key];
    res.json({ settings: out });
  } catch (err) {
    handleError(res, err);
  }
});

app.put('/api/admin/settings', requireAdmin, async (req, res) => {
  try {
    const updates = req.body.settings || {};
    for (const key of EDITABLE_SETTINGS) {
      if (typeof updates[key] !== 'string') continue;
      const value = updates[key].slice(0, 2000);
      await query(
        'INSERT INTO settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
        [key, value]
      );
    }
    clearSettingsCache();
    res.json({ ok: true });
  } catch (err) {
    handleError(res, err);
  }
});

// ---------------------------------------------------------------------------
// First admin from environment variables.
// ---------------------------------------------------------------------------

async function ensureAdminFromEnv() {
  const email = String(process.env.ADMIN_EMAIL || '').trim();
  const password = String(process.env.ADMIN_PASSWORD || '');
  if (!email || !password) return 'skipped-no-env';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    console.warn('WARNING: ADMIN_EMAIL is not a valid email address. Admin was not created.');
    return 'skipped-bad-email';
  }
  if (password.length < 8) {
    console.warn('WARNING: ADMIN_PASSWORD must be at least 8 characters. Admin was not created.');
    return 'skipped-short-password';
  }
  if (!dbAvailable()) {
    console.warn('WARNING: DATABASE_URL is not set, so the admin account could not be created yet.');
    return 'skipped-no-db';
  }
  try {
    const count = await query('SELECT COUNT(*)::int AS n FROM admin_users', []);
    if (count.rows[0].n > 0) return 'already-exists';
    const hash = await bcrypt.hash(password, 12);
    await query('INSERT INTO admin_users (username, password_hash) VALUES ($1, $2)', [email, hash]);
    console.log('Admin account created from environment (first admin).');
    return 'created';
  } catch (err) {
    console.error('Could not create the admin account from environment:', err.message);
    return 'error';
  }
}

// ---------------------------------------------------------------------------
// Fallback + error handler
// ---------------------------------------------------------------------------

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Not found.' });
  }
  res.status(404).sendFile(path.join(__dirname, 'index.html'));
});

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

module.exports = app;
module.exports.ensureAdminFromEnv = ensureAdminFromEnv;
