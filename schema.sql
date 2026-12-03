-- PalletTrack / SlipTrack Multi-Business Centralised Database Schema
-- Cloudflare D1 (SQLite) Relational Foundation

PRAGMA foreign_keys = ON;

-- 0. Businesses Table (Multi-Tenant Workspaces)
CREATE TABLE IF NOT EXISTS businesses (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE,
  industry TEXT,
  abn TEXT,
  contact_email TEXT,
  contact_phone TEXT,
  address TEXT,
  settings_json TEXT,
  owner_user_id TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 1. Users Table
-- Individual employee & admin accounts (can belong to one or multiple businesses via business_memberships)
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  employee_name TEXT NOT NULL,
  employee_code TEXT UNIQUE,
  pin_hash TEXT,
  pin_salt TEXT,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('super_admin', 'business_owner', 'admin', 'supervisor', 'employee', 'operator')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  failed_login_attempts INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  last_login_at TEXT,
  must_change_pin INTEGER NOT NULL DEFAULT 0 CHECK (must_change_pin IN (0, 1)),
  business_id TEXT,
  created_by TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 1A. Global Employee ID Monotonic Sequence & Never-Reuse Ledger
CREATE TABLE IF NOT EXISTS employee_id_sequence (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_allocated_number INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS allocated_employee_ids (
  employee_code TEXT PRIMARY KEY,
  sequence_number INTEGER,
  user_id TEXT,
  allocated_at TEXT NOT NULL
);

-- 1B. Business Memberships Table (Per-Business Roles & Isolation)
CREATE TABLE IF NOT EXISTS business_memberships (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('business_owner', 'admin', 'supervisor', 'employee')),
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  invited_by TEXT,
  joined_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE(business_id, user_id)
);

-- 1C. Business Invites Table (Employee Onboarding & Multi-Business Linking)
CREATE TABLE IF NOT EXISTS business_invites (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  code TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL DEFAULT 'employee' CHECK (role IN ('business_owner', 'admin', 'supervisor', 'employee')),
  employee_name_hint TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'revoked', 'expired')),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 2. Sessions Table
-- Stores active employee sessions with SHA-256 hashed session tokens & active business context
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  active_business_id TEXT REFERENCES businesses(id) ON DELETE SET NULL,
  pending_account_bindings_json TEXT,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  last_activity_at TEXT NOT NULL,
  user_agent TEXT,
  ip_address TEXT
);

-- 3. Deliveries Table
-- Central delivery records, dockets, and receiving status (strictly scoped by business_id)
CREATE TABLE IF NOT EXISTS deliveries (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  docket_number TEXT NOT NULL,
  name TEXT,
  supplier TEXT NOT NULL,
  purchase_order_number TEXT,
  delivery_date TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'receiving' CHECK (delivery_status IN ('receiving', 'completed')),
  carrier TEXT,
  pallet_count INTEGER NOT NULL DEFAULT 1 CHECK (pallet_count >= 1),
  supplier_profile TEXT NOT NULL DEFAULT 'laser_central',
  notes TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  needs_review INTEGER NOT NULL DEFAULT 0 CHECK (needs_review IN (0, 1)),
  review_reason TEXT,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 4. Delivery Parts Table
-- Individual physical pieces / trackable line items on each delivery docket
CREATE TABLE IF NOT EXISTS delivery_parts (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  part_number TEXT NOT NULL,
  item_number TEXT NOT NULL,
  docket_line_index INTEGER NOT NULL DEFAULT 1,
  description TEXT NOT NULL,
  revision TEXT,
  required_quantity INTEGER NOT NULL DEFAULT 1 CHECK (required_quantity >= 0),
  received_quantity INTEGER NOT NULL DEFAULT 0 CHECK (received_quantity >= 0),
  verification_status TEXT NOT NULL DEFAULT 'unscanned' CHECK (verification_status IN ('unscanned', 'verified', 'quantity_mismatch')),
  status TEXT NOT NULL DEFAULT 'outstanding' CHECK (status IN ('outstanding', 'received')),
  material TEXT,
  thickness TEXT,
  dimensions TEXT,
  weight TEXT,
  pallet_number TEXT,
  scanned_at TEXT,
  scanned_via TEXT,
  scanned_code TEXT,
  last_scanned_by_id TEXT,
  last_scanned_by_name TEXT,
  notes TEXT,
  flagged_for_review INTEGER NOT NULL DEFAULT 0 CHECK (flagged_for_review IN (0, 1)),
  ocr_confidence TEXT,
  manually_edited INTEGER NOT NULL DEFAULT 0,
  original_ocr_values TEXT,
  last_edited_by TEXT,
  last_edited_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 5. Scan Events Table
-- Complete audit trail for every barcode, QR, OCR, manual tick, or override event
CREATE TABLE IF NOT EXISTS scan_events (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  part_id TEXT REFERENCES delivery_parts(id) ON DELETE SET NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  employee_name TEXT,
  employee_role TEXT,
  event_action TEXT NOT NULL DEFAULT 'part_scan',
  timestamp TEXT NOT NULL,
  code TEXT NOT NULL,
  scan_type TEXT NOT NULL CHECK (scan_type IN ('qr', 'barcode', 'ocr_label', 'manual')),
  scan_status TEXT NOT NULL,
  quantity_added INTEGER NOT NULL DEFAULT 0,
  received_quantity_after INTEGER,
  scan_result TEXT,
  raw_ocr_text TEXT,
  idempotency_key TEXT,
  sequence_number INTEGER,
  created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
);

-- 6. M1 Synchronisation Table
-- Tracks downstream ERP / M1 sync status and receipts
CREATE TABLE IF NOT EXISTS m1_synchronisations (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  m1_receipt_reference TEXT,
  sync_status TEXT NOT NULL DEFAULT 'pending' CHECK (sync_status IN ('pending', 'submitted', 'success', 'failed')),
  submission_timestamp TEXT,
  response_info TEXT,
  error_info TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- 7. Real-Time Events Table
-- Monotonically ordered real-time event log for multi-user synchronisation & catch-up (scoped by business_id)
CREATE TABLE IF NOT EXISTS realtime_events (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  event_type TEXT NOT NULL,
  delivery_id TEXT,
  part_id TEXT,
  user_id TEXT,
  employee_name TEXT,
  employee_role TEXT,
  delivery_version INTEGER,
  payload TEXT NOT NULL,
  created_at TEXT NOT NULL
);

-- 8. Docket Groups Tables
-- Manually curated groups of independent delivery dockets for combined scanning/reporting
CREATE TABLE IF NOT EXISTS docket_groups (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  name TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS docket_group_items (
  group_id TEXT NOT NULL REFERENCES docket_groups(id) ON DELETE CASCADE,
  delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  added_at TEXT NOT NULL,
  PRIMARY KEY (group_id, delivery_id)
);

-- 9. Active Scanning Sessions Table
-- Records genuine active scanning intervals per business for dashboard productivity analytics
CREATE TABLE IF NOT EXISTS scanning_sessions (
  id TEXT PRIMARY KEY,
  business_id TEXT NOT NULL DEFAULT 'biz_default',
  delivery_id TEXT,
  delivery_ids_json TEXT,
  group_id TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  employee_name TEXT,
  started_at TEXT NOT NULL,
  ended_at TEXT,
  last_heartbeat_at TEXT NOT NULL,
  active_duration_ms INTEGER NOT NULL DEFAULT 0,
  intervals_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'completed',
  client_clock_offset_ms INTEGER DEFAULT 0,
  server_received_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Indexes for multi-tenant isolation and high-frequency scan queries
CREATE INDEX IF NOT EXISTS idx_businesses_active ON businesses(active);
CREATE INDEX IF NOT EXISTS idx_memberships_business ON business_memberships(business_id, active);
CREATE INDEX IF NOT EXISTS idx_memberships_user ON business_memberships(user_id, active);
CREATE INDEX IF NOT EXISTS idx_invites_business ON business_invites(business_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_invites_code ON business_invites(code);
CREATE INDEX IF NOT EXISTS idx_users_active ON users(active);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '';
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_business ON sessions(active_business_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_deliveries_business ON deliveries(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_deliveries_docket ON deliveries(business_id, docket_number);
CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(business_id, delivery_status);
CREATE INDEX IF NOT EXISTS idx_deliveries_created_at ON deliveries(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_parts_business ON delivery_parts(business_id, delivery_id);
CREATE INDEX IF NOT EXISTS idx_parts_delivery ON delivery_parts(delivery_id);
CREATE INDEX IF NOT EXISTS idx_parts_part_number ON delivery_parts(part_number);
CREATE INDEX IF NOT EXISTS idx_parts_item_number ON delivery_parts(item_number);
CREATE INDEX IF NOT EXISTS idx_parts_status ON delivery_parts(delivery_id, status);
CREATE INDEX IF NOT EXISTS idx_scans_business ON scan_events(business_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_scans_delivery ON scan_events(delivery_id);
CREATE INDEX IF NOT EXISTS idx_scans_part ON scan_events(part_id);
CREATE INDEX IF NOT EXISTS idx_scans_user ON scan_events(user_id);
CREATE INDEX IF NOT EXISTS idx_scans_timestamp ON scan_events(timestamp DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_events_idempotency ON scan_events(idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_m1_business ON m1_synchronisations(business_id, delivery_id);
CREATE INDEX IF NOT EXISTS idx_m1_delivery ON m1_synchronisations(delivery_id);
CREATE INDEX IF NOT EXISTS idx_realtime_events_seq ON realtime_events(seq ASC);
CREATE INDEX IF NOT EXISTS idx_realtime_events_business_seq ON realtime_events(business_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_realtime_events_delivery_seq ON realtime_events(delivery_id, seq ASC);
CREATE INDEX IF NOT EXISTS idx_docket_groups_business ON docket_groups(business_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_docket_groups_created_at ON docket_groups(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_docket_group_items_business ON docket_group_items(business_id, group_id);
CREATE INDEX IF NOT EXISTS idx_docket_group_items_delivery ON docket_group_items(delivery_id);
CREATE INDEX IF NOT EXISTS idx_docket_group_items_group ON docket_group_items(group_id);
CREATE INDEX IF NOT EXISTS idx_scanning_sessions_business ON scanning_sessions(business_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_scanning_sessions_delivery ON scanning_sessions(delivery_id);
