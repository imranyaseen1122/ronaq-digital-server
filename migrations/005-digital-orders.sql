-- 005: digital service orders (Ronaq Digital)
-- Orders placed on the Digital storefront (name + phone + service +
-- advance payment method) are saved here and shown in the admin panel's
-- Orders tab. The app itself runs this same CREATE TABLE IF NOT EXISTS on
-- first use (see app.js ensureDigitalOrdersTable), so this file is the
-- record / manual-run copy for Supabase SQL Editor.
-- Payment is advance only (no COD on digital services): the famous local
-- model is 50% advance, 50% on delivery, so payment_status tracks
-- Unpaid -> Advance Paid -> Paid.

CREATE TABLE IF NOT EXISTS digital_orders (
  id SERIAL PRIMARY KEY,
  order_number TEXT UNIQUE NOT NULL,
  service_id INTEGER,
  service_name TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT 'JazzCash',
  payment_status TEXT NOT NULL DEFAULT 'Unpaid',
  status TEXT NOT NULL DEFAULT 'Pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
