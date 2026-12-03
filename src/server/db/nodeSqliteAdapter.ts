import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, StatementSync } from 'node:sqlite';
import type { D1Database, D1PreparedStatement, D1Response, D1Result } from './types.ts';

class NodeSqlitePreparedStatement implements D1PreparedStatement {
  private stmt: StatementSync;
  private boundValues: unknown[] = [];

  constructor(stmt: StatementSync, boundValues: unknown[] = []) {
    this.stmt = stmt;
    this.boundValues = boundValues;
  }

  bind(...values: unknown[]): D1PreparedStatement {
    return new NodeSqlitePreparedStatement(this.stmt, values);
  }

  async first<T = unknown>(colName?: string): Promise<T | null> {
    try {
      const row = this.stmt.get(...(this.boundValues as any[])) as Record<string, unknown> | undefined;
      if (!row) return null;
      if (colName) {
        return (row[colName] as T) ?? null;
      }
      return row as T;
    } catch (err) {
      console.error('NodeSqlitePreparedStatement.first error:', err);
      throw err;
    }
  }

  async run<T = unknown>(): Promise<D1Response> {
    try {
      const res = this.stmt.run(...(this.boundValues as any[]));
      return {
        success: true,
        meta: {
          changes: res.changes,
          last_row_id: Number(res.lastInsertRowid),
        },
      };
    } catch (err: any) {
      console.error('NodeSqlitePreparedStatement.run error:', err);
      throw err;
    }
  }

  async all<T = unknown>(): Promise<D1Result<T>> {
    try {
      const rows = this.stmt.all(...(this.boundValues as any[])) as T[];
      return {
        success: true,
        results: rows,
        meta: { count: rows.length },
      };
    } catch (err: any) {
      console.error('NodeSqlitePreparedStatement.all error:', err);
      throw err;
    }
  }

  async raw<T = unknown>(): Promise<T[]> {
    const res = await this.all<T>();
    return res.results;
  }
}

export class NodeSqliteD1Adapter implements D1Database {
  private db: DatabaseSync;

  constructor(dbPath: string, schemaSql?: string) {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');

    const safeAddCol = (table: string, colDef: string) => {
      try {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${colDef}`);
      } catch {}
    };

    const runColumnMigrations = () => {
      safeAddCol('businesses', 'contact_email TEXT');
      safeAddCol('businesses', 'contact_phone TEXT');
      safeAddCol('businesses', 'owner_user_id TEXT');
      safeAddCol('business_memberships', 'joined_at TEXT');
      safeAddCol('business_invites', 'code TEXT');
      safeAddCol('business_invites', 'employee_name_hint TEXT');

      safeAddCol('users', 'employee_code TEXT');
      safeAddCol('users', 'pin_salt TEXT');
      safeAddCol('users', 'last_login_at TEXT');
      safeAddCol('users', 'failed_login_attempts INTEGER NOT NULL DEFAULT 0');
      safeAddCol('users', 'locked_until TEXT');
      safeAddCol('users', 'business_id TEXT');
      safeAddCol('users', 'created_by TEXT');
      safeAddCol('users', 'must_change_pin INTEGER NOT NULL DEFAULT 0');

      safeAddCol('sessions', 'active_business_id TEXT');
      safeAddCol('sessions', 'pending_account_bindings_json TEXT');

      safeAddCol('deliveries', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('deliveries', 'name TEXT');
      safeAddCol('deliveries', 'version INTEGER NOT NULL DEFAULT 1');
      safeAddCol('deliveries', 'needs_review INTEGER NOT NULL DEFAULT 0');
      safeAddCol('deliveries', 'review_reason TEXT');

      safeAddCol('delivery_parts', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('delivery_parts', 'revision TEXT');
      safeAddCol('delivery_parts', 'manually_edited INTEGER NOT NULL DEFAULT 0');
      safeAddCol('delivery_parts', 'original_ocr_values TEXT');
      safeAddCol('delivery_parts', 'last_edited_by TEXT');
      safeAddCol('delivery_parts', 'last_edited_at TEXT');
      safeAddCol('delivery_parts', 'version INTEGER NOT NULL DEFAULT 1');
      safeAddCol('delivery_parts', 'last_scanned_by_id TEXT');
      safeAddCol('delivery_parts', 'last_scanned_by_name TEXT');

      safeAddCol('scan_events', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('scan_events', 'employee_name TEXT');
      safeAddCol('scan_events', 'employee_role TEXT');
      safeAddCol('scan_events', "event_action TEXT DEFAULT 'part_scan'");
      safeAddCol('scan_events', 'idempotency_key TEXT');
      safeAddCol('scan_events', 'sequence_number INTEGER');

      safeAddCol('m1_synchronisations', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('realtime_events', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('docket_groups', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('docket_group_items', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
      safeAddCol('scanning_sessions', "business_id TEXT NOT NULL DEFAULT 'biz_default'");
    };

    // Apply column additions to any pre-existing tables BEFORE schemaSql runs index creations
    runColumnMigrations();

    // Ensure global sequence & permanent never-reuse ledger exist and resolve any legacy duplicates
    // BEFORE schemaSql creates the global UNIQUE index on users(UPPER(TRIM(employee_code))).
    try {
      const hasUsersTable = this.db
        .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
        .get() as { name?: string } | undefined;

      const nowIso = new Date().toISOString();
      this.db.exec(`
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
      `);
      this.db
        .prepare(
          'INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)'
        )
        .run(nowIso);

      if (hasUsersTable?.name) {
        const allUsers = this.db
          .prepare(
            "SELECT id, employee_code, role, business_id, created_at FROM users WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '' ORDER BY CASE WHEN role = 'super_admin' THEN 0 WHEN business_id = 'biz_default' THEN 1 ELSE 2 END ASC, created_at ASC, id ASC"
          )
          .all() as Array<{
          id: string;
          employee_code: string;
          role: string;
          business_id: string | null;
          created_at: string;
        }>;

        let maxSeq = 0;
        const seqRow = this.db
          .prepare('SELECT last_allocated_number FROM employee_id_sequence WHERE id = 1')
          .get() as { last_allocated_number?: number } | undefined;
        maxSeq = Number(seqRow?.last_allocated_number || 0);

        for (const u of allUsers) {
          const m = /^EMP-(\d+)$/i.exec(String(u.employee_code || '').trim());
          if (m) {
            const num = parseInt(m[1], 10);
            if (Number.isFinite(num) && num > maxSeq) maxSeq = num;
          }
        }
        this.db
          .prepare(
            'UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?'
          )
          .run(maxSeq, nowIso, maxSeq);

        // Safely resolve any duplicate Employee IDs across businesses while preserving primary accounts
        const seenCodes = new Set<string>();
        for (const u of allUsers) {
          const norm = String(u.employee_code || '').trim().toUpperCase();
          if (!seenCodes.has(norm)) {
            seenCodes.add(norm);
            const m = /^EMP-(\d+)$/i.exec(norm);
            const seqVal = m ? parseInt(m[1], 10) : null;
            this.db
              .prepare(
                'INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
              )
              .run(norm, seqVal, u.id, nowIso);
          } else {
            let newCode = '';
            let newSeq = 0;
            while (true) {
              const inc = this.db
                .prepare(
                  'UPDATE employee_id_sequence SET last_allocated_number = last_allocated_number + 1, updated_at = ? WHERE id = 1 RETURNING last_allocated_number'
                )
                .get(nowIso) as { last_allocated_number: number };
              newSeq = Number(inc.last_allocated_number);
              newCode = `EMP-${String(newSeq).padStart(3, '0')}`;
              if (!seenCodes.has(newCode)) {
                const existsAllocated = this.db
                  .prepare('SELECT employee_code FROM allocated_employee_ids WHERE employee_code = ?')
                  .get(newCode);
                if (!existsAllocated) break;
              }
            }
            seenCodes.add(newCode);
            this.db
              .prepare('UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?')
              .run(newCode, nowIso, u.id);
            this.db
              .prepare(
                'INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
              )
              .run(newCode, newSeq, u.id, nowIso);
            console.info(
              `[EmployeeID Migration] Resolved duplicate Employee ID "${norm}" for user ${u.id} -> "${newCode}"`
            );
          }
        }
      }
    } catch (err) {
      console.warn('Pre-schema Employee ID audit notice:', err);
    }

    if (schemaSql) {
      this.db.exec(schemaSql);
    }

    runColumnMigrations();

    // Upgrade users table non-destructively if an older local SQLite table has a restrictive role CHECK constraint
    // or lacks the global UNIQUE constraint/index on employee_code
    try {
      const tblInfo = this.db
        .prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='users'")
        .get() as { sql?: string } | undefined;
      const idxInfo = this.db
        .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_users_employee_code'")
        .get() as { sql?: string } | undefined;

      const needsRoleUpgrade = Boolean(
        tblInfo?.sql &&
          tblInfo.sql.includes('CHECK') &&
          (!tblInfo.sql.includes('super_admin') ||
            !tblInfo.sql.includes('supervisor') ||
            !tblInfo.sql.includes('business_owner'))
      );
      const missingGlobalUniqueCol = Boolean(
        tblInfo?.sql && !/employee_code\s+TEXT\s+UNIQUE/i.test(tblInfo.sql)
      );

      const userCols = this.db
        .prepare('PRAGMA table_info(users)')
        .all() as Array<{ name: string }>;
      const hasMustChangePin = userCols.some((c) => c.name === 'must_change_pin');

      if (needsRoleUpgrade || missingGlobalUniqueCol) {
        this.db.exec('PRAGMA foreign_keys = OFF;');
        this.db.exec(`
          CREATE TABLE users_new (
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
          INSERT INTO users_new (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, must_change_pin, business_id, created_by, created_at, updated_at
          )
          SELECT
            id, employee_name,
            CASE WHEN employee_code IS NOT NULL THEN UPPER(TRIM(employee_code)) ELSE NULL END,
            pin_hash, pin_salt,
            CASE WHEN role IN ('receiver', 'operator') THEN 'employee' ELSE role END,
            active, COALESCE(failed_login_attempts, 0), locked_until, last_login_at,
            ${hasMustChangePin ? 'COALESCE(must_change_pin, 0)' : '0'},
            business_id, created_by, created_at, updated_at
          FROM users;
          DROP TABLE users;
          ALTER TABLE users_new RENAME TO users;
          CREATE INDEX IF NOT EXISTS idx_users_active ON users(active);
          CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '';
        `);
        this.db.exec('PRAGMA foreign_keys = ON;');
      } else if (!idxInfo?.sql || !/CREATE\s+UNIQUE\s+INDEX/i.test(idxInfo.sql) || !/UPPER\(TRIM\(employee_code\)\)/i.test(idxInfo.sql)) {
        this.db.exec(`
          DROP INDEX IF EXISTS idx_users_employee_code;
          CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != '';
        `);
      }
    } catch (err) {
      console.warn('Users table constraint upgrade notice:', err);
      try {
        this.db.exec('PRAGMA foreign_keys = ON;');
      } catch {}
    }
  }

  prepare(query: string): D1PreparedStatement {
    const stmt = this.db.prepare(query);
    return new NodeSqlitePreparedStatement(stmt);
  }

  async batch<T = unknown>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]> {
    this.db.exec('BEGIN TRANSACTION;');
    try {
      const results: D1Result<T>[] = [];
      for (const st of statements) {
        const res = await st.all<T>();
        results.push(res);
      }
      this.db.exec('COMMIT;');
      return results;
    } catch (err) {
      this.db.exec('ROLLBACK;');
      throw err;
    }
  }

  async exec(query: string): Promise<{ count: number; duration: number }> {
    const start = performance.now();
    this.db.exec(query);
    const duration = performance.now() - start;
    return { count: 1, duration };
  }
}

let singletonInstance: NodeSqliteD1Adapter | null = null;

export function getLocalDevDatabase(customDbPath?: string): D1Database {
  if (customDbPath) {
    const rootDir = process.cwd();
    const schemaFile = path.resolve(rootDir, 'schema.sql');
    let schemaSql = '';
    if (fs.existsSync(schemaFile)) {
      schemaSql = fs.readFileSync(schemaFile, 'utf-8');
    }
    return new NodeSqliteD1Adapter(customDbPath, schemaSql);
  }
  if (!singletonInstance) {
    const rootDir = process.cwd();
    const dbPath = path.resolve(rootDir, '.data', 'pallettrack.db');
    const schemaFile = path.resolve(rootDir, 'schema.sql');
    let schemaSql = '';
    if (fs.existsSync(schemaFile)) {
      schemaSql = fs.readFileSync(schemaFile, 'utf-8');
    }
    singletonInstance = new NodeSqliteD1Adapter(dbPath, schemaSql);
  }
  return singletonInstance;
}
