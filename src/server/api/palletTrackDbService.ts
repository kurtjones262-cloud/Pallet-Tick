import type {
  D1Database,
  DeliveryRow,
  DeliveryPartRow,
  ScanEventRow,
  UserRow,
  SessionRow,
  UserRole,
  BusinessMemberRole,
  BusinessRow,
  BusinessMembershipRow,
  BusinessInviteRow,
  DocketGroupRow,
  DocketGroupItemRow,
} from '../db/types.ts';
import {
  hashPin,
  verifyPin,
  generateSessionToken,
  hashSessionToken,
  verifySetupSecretConstantTime,
} from '../auth/crypto.ts';
import { isIgnoredNonPartQrPayload } from '../../utils/ignoredQrCodes.ts';

export interface BusinessSummaryDto {
  id: string;
  name: string;
  slug?: string | null;
  industry?: string | null;
  siteName?: string | null;
  siteCode?: string | null;
  role: UserRole;
  active: boolean;
  memberCount?: number;
}

export interface BusinessSettingsDto {
  siteName?: string;
  siteCode?: string;
  defaultSupplierProfile?: 'laser_central' | 'gci' | 'ocr_label';
  allowEmployeeDocketUpload?: boolean;
  requirePinForManualOverride?: boolean;
  logoDataUrl?: string | null;
}

export interface AuthenticatedUser {
  id: string;
  employeeName: string;
  employeeCode: string;
  role: UserRole;
  globalRole: UserRole;
  activeBusinessId: string | null;
  activeBusinessName: string | null;
  businesses: BusinessSummaryDto[];
  active: boolean;
  lastLoginAt?: string | null;
  mustChangePin?: boolean;
  createdAt?: string;
}

export interface EmployeeIdAvailabilityResult {
  available: boolean;
  normalizedCode: string;
  conflictScope?:
    | 'empty'
    | 'invalid_format'
    | 'protected'
    | 'other_business'
    | 'current_business'
    | 'reserved';
  message?: string;
}

export interface CreateDeliveryInput {
  id?: string;
  docketNumber: string;
  name?: string | null;
  supplier: string;
  purchaseOrderNumber?: string;
  orderNumber?: string;
  deliveryDate: string;
  carrier?: string;
  palletCount?: number;
  supplierProfile?: string;
  notes?: string;
  needsReview?: boolean;
  separationReason?: string;
  createdBy?: string;
  parts: Array<{
    id?: string;
    partNumber: string;
    itemNumber: string;
    docketLineIndex?: number;
    description: string;
    revision?: string;
    quantity?: number;
    receivedQuantity?: number;
    verificationStatus?: 'unscanned' | 'verified' | 'quantity_mismatch';
    status?: 'outstanding' | 'received';
    material?: string;
    thickness?: string;
    dimensions?: string;
    weight?: string;
    palletNumber?: string | number;
    scannedAt?: string;
    scannedVia?: 'qr' | 'barcode' | 'ocr_label' | 'manual';
    scannedCode?: string;
    notes?: string;
    flaggedForReview?: boolean;
    ocrConfidence?: string;
    manuallyEdited?: boolean;
    lastEditedBy?: string;
    lastEditedAt?: string;
    originalOcrValues?: {
      partNumber: string;
      itemNumber?: string;
      description: string;
      revision?: string;
      quantity: number;
    };
  }>;
  scanHistory?: Array<{
    id?: string;
    timestamp?: string;
    code: string;
    codeType?: 'qr' | 'barcode' | 'ocr_label' | 'manual';
    status?: string;
    partId?: string;
    quantityAdded?: number;
    receivedQuantity?: number;
    message?: string;
    rawOcrText?: string;
  }>;
}

export interface UpdateDeliveryInput {
  docketNumber?: string;
  name?: string | null;
  supplier?: string;
  purchaseOrderNumber?: string;
  deliveryDate?: string;
  deliveryStatus?: 'receiving' | 'completed';
  status?: 'receiving' | 'completed';
  carrier?: string;
  palletCount?: number;
  notes?: string;
  needsReview?: boolean;
  separationReason?: string | null;
}

export interface ReceivePartInput {
  receivedQuantity: number;
  mode?: 'set' | 'increment';
  idempotencyKey?: string;
  scannedVia?: 'qr' | 'barcode' | 'ocr_label' | 'manual';
  scannedCode?: string;
  status?: 'received' | 'outstanding';
  notes?: string;
  userId?: string;
  employeeName?: string;
  employeeRole?: string;
  eventAction?: string;
  rawOcrText?: string;
}

export interface RecordScanInput {
  code: string;
  scanType: 'qr' | 'barcode' | 'ocr_label' | 'manual';
  scanStatus: string;
  partId?: string;
  userId?: string;
  employeeName?: string;
  employeeRole?: string;
  eventAction?: string;
  quantityAdded?: number;
  receivedQuantityAfter?: number;
  scanResult?: string;
  rawOcrText?: string;
  timestamp?: string;
}

export class PalletTrackDbService {
  public static readonly DEFAULT_BUSINESS_ID = 'biz_default';
  public static readonly DEFAULT_BUSINESS_NAME = 'Default Workshop';

  private db: D1Database;
  private defaultSuperAdminPin?: string;

  constructor(db: D1Database, options?: { defaultSuperAdminPin?: string }) {
    this.db = db;
    this.defaultSuperAdminPin = options?.defaultSuperAdminPin;
  }

  private requireBusinessId(businessId?: string | null): string {
    const clean = (businessId || '').trim();
    if (!clean) {
      const err: any = new Error('An active business workspace must be selected.');
      err.code = 'BUSINESS_SELECTION_REQUIRED';
      err.status = 409;
      throw err;
    }
    return clean;
  }

  private getRoleRank(role?: string | null): number {
    const r = this.normalizeRole(role);
    switch (r) {
      case 'super_admin':
        return 5;
      case 'business_owner':
        return 4;
      case 'admin':
        return 3;
      case 'supervisor':
        return 2;
      default:
        return 1;
    }
  }

  private isAdminOrOwner(role?: string | null): boolean {
    const r = this.normalizeRole(role);
    return r === 'super_admin' || r === 'business_owner' || r === 'admin';
  }

  /**
   * Helper to format delivery parts from DB row to frontend object
   */
  private mapPartRow(row: DeliveryPartRow) {
    let parsedOriginalOcr:
      | {
          partNumber: string;
          itemNumber?: string;
          description: string;
          revision?: string;
          quantity: number;
        }
      | undefined = undefined;
    if (row.original_ocr_values) {
      try {
        parsedOriginalOcr = JSON.parse(row.original_ocr_values);
      } catch {
        parsedOriginalOcr = undefined;
      }
    }

    return {
      id: row.id,
      deliveryId: row.delivery_id,
      partNumber: row.part_number,
      itemNumber: row.item_number,
      docketLineIndex: row.docket_line_index,
      description: row.description,
      revision: row.revision || undefined,
      quantity: row.required_quantity,
      receivedQuantity: row.received_quantity,
      verificationStatus: row.verification_status,
      status: row.status,
      material: row.material || undefined,
      thickness: row.thickness || undefined,
      dimensions: row.dimensions || undefined,
      weight: row.weight || undefined,
      palletNumber: row.pallet_number || undefined,
      scannedAt: row.scanned_at || undefined,
      scannedVia: (row.scanned_via as any) || undefined,
      scannedCode: row.scanned_code || undefined,
      lastScannedById: row.last_scanned_by_id || undefined,
      lastScannedByName: row.last_scanned_by_name || undefined,
      notes: row.notes || undefined,
      flaggedForReview: Boolean(row.flagged_for_review),
      ocrConfidence: (row.ocr_confidence as any) || undefined,
      manuallyEdited: Boolean(row.manually_edited),
      lastEditedBy: row.last_edited_by || undefined,
      lastEditedAt: row.last_edited_at || undefined,
      originalOcrValues: parsedOriginalOcr,
      version: Number(row.version || 1),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  /**
   * Helper to format scan event from DB row to frontend object
   */
  private mapScanRow(row: ScanEventRow) {
    return {
      id: row.id,
      deliveryId: row.delivery_id,
      partId: row.part_id || undefined,
      userId: row.user_id || undefined,
      employeeName: row.employee_name || undefined,
      employeeRole: row.employee_role || undefined,
      eventAction: row.event_action || undefined,
      timestamp: row.timestamp,
      code: row.code,
      codeType: row.scan_type,
      status: row.scan_status,
      quantityAdded: row.quantity_added,
      receivedQuantity: row.received_quantity_after || undefined,
      message: row.scan_result || '',
      rawOcrText: row.raw_ocr_text || undefined,
    };
  }

  /**
   * Build chronological multi-user scan attributions for a specific part from scan_events.
   * Ensures subsequent scans by another user NEVER erase prior scanners' attribution.
   */
  private buildPartScanAttributions(
    partId: string,
    deliveryScans: ScanEventRow[],
    partRow?: DeliveryPartRow
  ): Array<{
    userId?: string;
    employeeName: string;
    quantityScanned: number;
    lastScannedAt: string;
    scanCount: number;
  }> {
    const relevant = deliveryScans
      .filter(
        (s) =>
          s.part_id === partId &&
          s.scan_status !== 'part_added' &&
          s.scan_status !== 'part_edited' &&
          s.scan_status !== 'part_deleted' &&
          s.scan_status !== 'duplicate_blocked'
      )
      .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

    const byUser = new Map<
      string,
      {
        userId?: string;
        employeeName: string;
        quantityScanned: number;
        lastScannedAt: string;
        scanCount: number;
      }
    >();

    for (const s of relevant) {
      if (s.scan_status === 'undo_performed' || Number(s.received_quantity_after) === 0) {
        if (Number(s.received_quantity_after || 0) === 0) {
          byUser.clear();
        }
        continue;
      }
      const empName = (s.employee_name || '').trim() || 'Worker';
      const key = s.user_id ? `uid:${s.user_id}` : `name:${empName.toLowerCase()}`;
      const qtyAdded =
        Number(s.quantity_added) > 0
          ? Number(s.quantity_added)
          : Number(s.received_quantity_after) > 0 && byUser.size === 0
          ? Number(s.received_quantity_after)
          : 0;
      const existing = byUser.get(key);
      if (existing) {
        existing.quantityScanned += qtyAdded;
        existing.lastScannedAt = s.timestamp;
        existing.scanCount += 1;
      } else {
        byUser.set(key, {
          userId: s.user_id || undefined,
          employeeName: empName,
          quantityScanned: qtyAdded,
          lastScannedAt: s.timestamp,
          scanCount: 1,
        });
      }
    }

    if (
      byUser.size === 0 &&
      partRow &&
      (partRow.status === 'received' || Number(partRow.received_quantity) > 0) &&
      partRow.last_scanned_by_name
    ) {
      return [
        {
          userId: partRow.last_scanned_by_id || undefined,
          employeeName: partRow.last_scanned_by_name,
          quantityScanned: Number(partRow.received_quantity) || 0,
          lastScannedAt: partRow.scanned_at || partRow.updated_at,
          scanCount: 1,
        },
      ];
    }

    return Array.from(byUser.values());
  }

  /**
   * Helper to format delivery header from DB row
   */
  private mapDeliveryRow(
    row: DeliveryRow,
    stats?: { totalParts: number; receivedParts: number; verifiedParts: number },
    parts: any[] = [],
    scanHistory: any[] = []
  ) {
    return {
      id: row.id,
      docketNumber: row.docket_number,
      name: row.name || undefined,
      supplier: row.supplier,
      orderNumber: row.purchase_order_number || undefined,
      purchaseOrderNumber: row.purchase_order_number || undefined,
      deliveryDate: row.delivery_date,
      status: row.delivery_status,
      deliveryStatus: row.delivery_status,
      carrier: row.carrier || undefined,
      palletCount: row.pallet_count,
      supplierProfile: (row.supplier_profile as any) || 'laser_central',
      notes: row.notes || undefined,
      needsReview: Boolean(row.needs_review),
      separationReason: row.review_reason || undefined,
      version: Number(row.version || 1),
      createdBy: row.created_by || undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      totalParts: stats?.totalParts ?? parts.length,
      receivedParts: stats?.receivedParts ?? parts.filter((p) => p.status === 'received').length,
      verifiedParts: stats?.verifiedParts ?? parts.filter((p) => p.verificationStatus === 'verified').length,
      stats: stats || { totalParts: parts.length, receivedParts: 0, verifiedParts: 0 },
      parts,
      scanHistory,
      unexpectedParts: [] as any[],
      docketAttachments: [] as any[],
    };
  }

  /**
   * List all deliveries scoped strictly to a single business with aggregated stats, full parts array, and scan attribution
   */
  async listDeliveries(businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const deliveriesQuery = `
      SELECT d.*,
             COUNT(p.id) AS total_parts,
             SUM(CASE WHEN p.status = 'received' THEN 1 ELSE 0 END) AS received_parts,
             SUM(CASE WHEN p.verification_status = 'verified' THEN 1 ELSE 0 END) AS verified_parts
      FROM deliveries d
      LEFT JOIN delivery_parts p ON d.id = p.delivery_id AND p.business_id = d.business_id
      WHERE d.business_id = ?
      GROUP BY d.id
      ORDER BY d.created_at DESC
    `;
    const res = await this.db
      .prepare(deliveriesQuery)
      .bind(bizId)
      .all<DeliveryRow & { total_parts: number; received_parts: number; verified_parts: number }>();

    const allPartsRes = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE business_id = ? ORDER BY docket_line_index ASC')
      .bind(bizId)
      .all<DeliveryPartRow>();

    const allScansRes = await this.db
      .prepare('SELECT * FROM scan_events WHERE business_id = ? ORDER BY timestamp DESC LIMIT 5000')
      .bind(bizId)
      .all<ScanEventRow>();

    const rawScansByDelivery = new Map<string, ScanEventRow[]>();
    for (const s of allScansRes.results || []) {
      const arr = rawScansByDelivery.get(s.delivery_id) || [];
      arr.push(s);
      rawScansByDelivery.set(s.delivery_id, arr);
    }

    const partsByDelivery = new Map<string, any[]>();
    for (const p of allPartsRes.results || []) {
      const delScans = rawScansByDelivery.get(p.delivery_id) || [];
      const mapped = {
        ...this.mapPartRow(p),
        scannedByUsers: this.buildPartScanAttributions(p.id, delScans, p),
      };
      const arr = partsByDelivery.get(p.delivery_id) || [];
      arr.push(mapped);
      partsByDelivery.set(p.delivery_id, arr);
    }

    return (res.results || []).map((row) => {
      const parts = partsByDelivery.get(row.id) || [];
      const delScans = (rawScansByDelivery.get(row.id) || [])
        .slice(0, 300)
        .map((s) => this.mapScanRow(s));
      return {
        businessId: row.business_id || bizId,
        ...this.mapDeliveryRow(
          row,
          {
            totalParts: Number(row.total_parts) || parts.length,
            receivedParts:
              Number(row.received_parts) || parts.filter((p) => p.status === 'received').length,
            verifiedParts:
              Number(row.verified_parts) ||
              parts.filter((p) => p.verificationStatus === 'verified').length,
          },
          parts,
          delScans
        ),
      };
    });
  }

  /**
   * Get single delivery by ID scoped strictly to businessId, including parts, attribution, and scan history
   */
  async getDeliveryById(id: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const delivery = await this.db
      .prepare('SELECT * FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(id, bizId)
      .first<DeliveryRow>();

    if (!delivery) return null;

    const partsRes = await this.db
      .prepare(
        'SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC'
      )
      .bind(id, bizId)
      .all<DeliveryPartRow>();

    const scansRes = await this.db
      .prepare(
        'SELECT * FROM scan_events WHERE delivery_id = ? AND business_id = ? ORDER BY timestamp DESC LIMIT 500'
      )
      .bind(id, bizId)
      .all<ScanEventRow>();

    const rawScans = scansRes.results || [];
    const parts = (partsRes.results || []).map((p) => ({
      ...this.mapPartRow(p),
      scannedByUsers: this.buildPartScanAttributions(p.id, rawScans, p),
    }));
    const scanHistory = rawScans.map((s) => this.mapScanRow(s));

    const totalParts = parts.length;
    const receivedParts = parts.filter((p) => p.status === 'received').length;
    const verifiedParts = parts.filter((p) => p.verificationStatus === 'verified').length;

    return {
      businessId: delivery.business_id || bizId,
      ...this.mapDeliveryRow(delivery, { totalParts, receivedParts, verifiedParts }, parts, scanHistory),
      parts,
      scanHistory,
      unexpectedParts: [],
      docketAttachments: [],
    };
  }

  /**
   * Create a delivery with parts and optional initial scans atomically inside businessId
   */
  async createDelivery(input: CreateDeliveryInput, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const id = input.id || `del_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const docketNumber = (input.docketNumber || '').trim();
    const name =
      input.name !== undefined && input.name !== null
        ? String(input.name).trim().slice(0, 120) || null
        : null;
    const supplier = (input.supplier || 'Standard Supplier').trim();
    const po = input.purchaseOrderNumber || input.orderNumber || null;
    const deliveryDate = (input.deliveryDate || now.slice(0, 10)).trim();
    const carrier = input.carrier || null;
    const palletCount = Math.max(1, Number(input.palletCount) || 1);
    const supplierProfile = input.supplierProfile || 'laser_central';
    const notes = input.notes || null;
    const createdBy = input.createdBy || null;

    if (!docketNumber) {
      throw new Error('docketNumber is required');
    }

    // Prevent duplicate docket creation WITHIN THE SAME BUSINESS ONLY (case-insensitive trimmed check)
    const duplicateDocket = await this.db
      .prepare(
        'SELECT id, docket_number FROM deliveries WHERE business_id = ? AND LOWER(TRIM(docket_number)) = LOWER(TRIM(?)) LIMIT 1'
      )
      .bind(bizId, docketNumber)
      .first<{ id: string; docket_number: string }>();

    if (duplicateDocket) {
      const dupErr: any = new Error(
        `Docket #${docketNumber} already exists in this business. Duplicate docket creation is blocked.`
      );
      dupErr.code = 'DUPLICATE_DOCKET';
      dupErr.status = 409;
      dupErr.existingDeliveryId = duplicateDocket.id;
      throw dupErr;
    }

    const stmts: any[] = [];
    const needsReviewFlag = input.needsReview ? 1 : 0;
    const reviewReason = input.separationReason ? String(input.separationReason).trim() : null;

    // 1. Insert delivery header
    stmts.push(
      this.db
        .prepare(
          `INSERT INTO deliveries (
            id, business_id, docket_number, name, supplier, purchase_order_number, delivery_date,
            delivery_status, carrier, pallet_count, supplier_profile, notes,
            needs_review, review_reason,
            created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          id,
          bizId,
          docketNumber,
          name,
          supplier,
          po,
          deliveryDate,
          'receiving',
          carrier,
          palletCount,
          supplierProfile,
          notes,
          needsReviewFlag,
          reviewReason,
          createdBy,
          now,
          now
        )
    );

    // 2. Insert parts
    const parts = Array.isArray(input.parts) ? input.parts : [];
    parts.forEach((p, idx) => {
      const partId = p.id || `part_${id}_${idx + 1}`;
      const lineIndex = typeof p.docketLineIndex === 'number' ? p.docketLineIndex : idx + 1;
      const reqQty = Math.max(0, Math.round(Number(p.quantity ?? 1)));
      const recQty = Math.max(0, Math.round(Number(p.receivedQuantity ?? 0)));
      const status = p.status === 'received' || recQty > 0 ? 'received' : 'outstanding';
      const verStatus =
        status === 'received'
          ? recQty === reqQty
            ? 'verified'
            : 'quantity_mismatch'
          : 'unscanned';

      const originalOcrObj = p.originalOcrValues || {
        partNumber: p.partNumber.trim().toUpperCase(),
        itemNumber: p.itemNumber.trim(),
        description: p.description.trim(),
        revision: p.revision ? String(p.revision).trim() : undefined,
        quantity: reqQty,
      };

      stmts.push(
        this.db
          .prepare(
            `INSERT INTO delivery_parts (
              id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
              required_quantity, received_quantity, verification_status, status,
              material, thickness, dimensions, weight, pallet_number,
              scanned_at, scanned_via, scanned_code, notes, flagged_for_review,
              ocr_confidence, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(
            partId,
            bizId,
            id,
            p.partNumber.trim().toUpperCase(),
            p.itemNumber.trim(),
            lineIndex,
            p.description.trim(),
            p.revision ? String(p.revision).trim() : null,
            reqQty,
            recQty,
            verStatus,
            status,
            p.material || null,
            p.thickness || null,
            p.dimensions || null,
            p.weight || null,
            p.palletNumber ? String(p.palletNumber) : null,
            p.scannedAt || null,
            p.scannedVia ? this.normalizeScanType(p.scannedVia) : null,
            p.scannedCode || null,
            p.notes || null,
            p.flaggedForReview ? 1 : 0,
            p.ocrConfidence || null,
            p.manuallyEdited ? 1 : 0,
            JSON.stringify(originalOcrObj),
            p.lastEditedBy || null,
            p.lastEditedAt || null,
            now,
            now
          )
      );
    });

    // 3. Insert initial scans if provided
    if (Array.isArray(input.scanHistory)) {
      input.scanHistory.forEach((s) => {
        const scanId = s.id || `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        stmts.push(
          this.db
            .prepare(
              `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, raw_ocr_text
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              scanId,
              bizId,
              id,
              s.partId || null,
              createdBy,
              s.timestamp || now,
              s.code,
              this.normalizeScanType(s.codeType || 'barcode'),
              s.status || 'match_success',
              s.quantityAdded ?? 0,
              s.receivedQuantity ?? null,
              s.message || null,
              s.rawOcrText || null
            )
        );
      });
    }

    await this.db.batch(stmts);
    return await this.getDeliveryById(id, bizId);
  }

  /**
   * Update delivery header fields (e.g. status, notes, carrier) scoped strictly to businessId
   */
  async updateDelivery(id: string, updates: UpdateDeliveryInput, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const existing = await this.db
      .prepare('SELECT * FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(id, bizId)
      .first<DeliveryRow>();

    if (!existing) {
      throw new Error(`Delivery not found: ${id}`);
    }

    const now = new Date().toISOString();
    const deliveryStatus =
      updates.deliveryStatus || updates.status || existing.delivery_status;
    const docketNumber =
      updates.docketNumber !== undefined ? updates.docketNumber : existing.docket_number;
    const name =
      updates.name !== undefined
        ? updates.name === null
          ? null
          : String(updates.name).trim().slice(0, 120) || null
        : existing.name ?? null;
    const supplier = updates.supplier !== undefined ? updates.supplier : existing.supplier;
    const po =
      updates.purchaseOrderNumber !== undefined
        ? updates.purchaseOrderNumber
        : existing.purchase_order_number;
    const deliveryDate =
      updates.deliveryDate !== undefined ? updates.deliveryDate : existing.delivery_date;
    const carrier = updates.carrier !== undefined ? updates.carrier : existing.carrier;
    const palletCount =
      updates.palletCount !== undefined ? updates.palletCount : existing.pallet_count;
    const notes = updates.notes !== undefined ? updates.notes : existing.notes;
    const needsReview =
      updates.needsReview !== undefined
        ? updates.needsReview
          ? 1
          : 0
        : Number(existing.needs_review || 0);
    const reviewReason =
      updates.separationReason !== undefined
        ? updates.separationReason
        : existing.review_reason ?? null;

    await this.db
      .prepare(
        `UPDATE deliveries
         SET docket_number = ?, name = ?, supplier = ?, purchase_order_number = ?, delivery_date = ?,
             delivery_status = ?, carrier = ?, pallet_count = ?, notes = ?,
             needs_review = ?, review_reason = ?,
             version = COALESCE(version, 1) + 1, updated_at = ?
         WHERE id = ? AND business_id = ?`
      )
      .bind(
        docketNumber,
        name,
        supplier,
        po,
        deliveryDate,
        deliveryStatus,
        carrier,
        palletCount,
        notes,
        needsReview,
        reviewReason,
        now,
        id,
        bizId
      )
      .run();

    return await this.getDeliveryById(id, bizId);
  }

  /**
   * Get all delivery parts for a delivery scoped strictly to businessId
   */
  async getDeliveryParts(deliveryId: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const delivery = await this.db
      .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(deliveryId, bizId)
      .first();
    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }

    const res = await this.db
      .prepare(
        'SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC'
      )
      .bind(deliveryId, bizId)
      .all<DeliveryPartRow>();

    return (res.results || []).map((p) => this.mapPartRow(p));
  }

  /**
   * Helper: Determine if an actor has supervisor, business owner, or administrator privileges
   */
  private isSupervisorOrAdmin(role?: string): boolean {
    const r = (role || '').trim().toLowerCase();
    return (
      r === 'super_admin' ||
      r === 'business_owner' ||
      r === 'admin' ||
      r === 'supervisor'
    );
  }

  private normalizeScanType(
    raw?: string | null
  ): 'qr' | 'barcode' | 'ocr_label' | 'manual' {
    const val = (raw || '').trim().toLowerCase();
    if (val === 'qr') return 'qr';
    if (val === 'barcode') return 'barcode';
    if (val === 'label' || val === 'ocr_label') return 'ocr_label';
    return 'manual';
  }

  /**
   * Determines whether two part entries with the same normalized partNumber represent an
   * accidental duplicate conflict vs. a legitimate multi-line docket split (distinct non-empty
   * Revision or distinct non-empty Pallet allocation).
   */
  private isSamePartConflict(
    existing: {
      partNumber: string;
      itemNumber?: string | null;
      revision?: string | null;
      palletNumber?: string | null;
    },
    incoming: {
      partNumber: string;
      explicitItemNumber?: string | null;
      revision?: string | null;
      palletNumber?: string | null;
    }
  ): boolean {
    // Repeated parts with distinct rows/quantities on the same docket are legitimately allowed.
    void existing;
    void incoming;
    return false;
  }

  /**
   * Manually add a new part to an existing delivery docket with validation and audit logging
   */
  async addDeliveryPart(
    deliveryId: string,
    input: {
      id?: string;
      partNumber: string;
      itemNumber?: string;
      description?: string;
      revision?: string;
      quantity?: number;
      material?: string;
      thickness?: string;
      dimensions?: string;
      weight?: string;
      palletNumber?: string | number;
      notes?: string;
      allowDuplicatePartNumber?: boolean;
    },
    actor: { id?: string; employeeName?: string; role?: string } | undefined,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const delivery = await this.db
      .prepare('SELECT id, delivery_status FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(deliveryId, bizId)
      .first<DeliveryRow>();

    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }

    const partNumber = String(input.partNumber || '')
      .trim()
      .toUpperCase();
    if (!partNumber) {
      throw new Error('Part Number is required when adding a part.');
    }
    if (partNumber.length > 120) {
      throw new Error('Part Number cannot exceed 120 characters.');
    }

    const rawQty = input.quantity === undefined || input.quantity === null ? 1 : Number(input.quantity);
    if (!Number.isFinite(rawQty) || rawQty < 1 || rawQty > 100000) {
      throw new Error('Quantity must be a valid positive number (between 1 and 100,000).');
    }
    const reqQty = Math.max(1, Math.round(rawQty));

    const existingParts = await this.db
      .prepare(
        'SELECT id, part_number, item_number, docket_line_index, revision, pallet_number FROM delivery_parts WHERE delivery_id = ? ORDER BY docket_line_index DESC'
      )
      .bind(deliveryId)
      .all<{
        id: string;
        part_number: string;
        item_number: string;
        docket_line_index: number;
        revision: string | null;
        pallet_number: string | null;
      }>();

    const existingList = existingParts.results || [];

    const maxLineIndex = existingList.reduce(
      (max, r) => Math.max(max, Number(r.docket_line_index) || 0),
      0
    );
    const maxItemNum = existingList.reduce((max, r) => {
      const parsed = parseInt(String(r.item_number || '').replace(/\D+/g, ''), 10);
      return Number.isNaN(parsed) ? max : Math.max(max, parsed);
    }, 0);

    const nextIndex = maxLineIndex + 1;
    const explicitItemNumber = String(input.itemNumber || '').trim();
    const itemNumber = explicitItemNumber || String(Math.max(nextIndex, maxItemNum + 1));
    const description = String(input.description || '').trim() || `Part ${partNumber}`;
    const revision = input.revision ? String(input.revision).trim() : null;
    const palletNumber =
      input.palletNumber !== undefined && input.palletNumber !== null && String(input.palletNumber).trim() !== ''
        ? String(input.palletNumber).trim()
        : null;

    // Prevent accidental duplicate part entries in the same delivery while permitting legitimate
    // multi-line docket entries where the same partNumber has an explicitly distinct Revision or Pallet allocation
    // (or when allowDuplicatePartNumber is explicitly set).
    if (!input.allowDuplicatePartNumber) {
      const duplicatePart = existingList.find((r) =>
        this.isSamePartConflict(
          {
            partNumber: r.part_number,
            itemNumber: r.item_number,
            revision: r.revision,
            palletNumber: r.pallet_number,
          },
          {
            partNumber,
            explicitItemNumber,
            revision,
            palletNumber,
          }
        )
      );
      if (duplicatePart) {
        throw new Error(
          `Duplicate part number "${partNumber}" already exists in this delivery (Docket No. ${duplicatePart.item_number}). Specify a distinct Revision or Pallet Number for multi-line parts, or edit the existing part row.`
        );
      }
    }

    const now = new Date().toISOString();
    const partId = input.id || `part_${deliveryId}_manual_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const actorName = actor?.employeeName || 'Authorized User';
    const actorId = actor?.id || null;
    const actorRole = actor?.role || 'supervisor';

    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const auditMessage = `Manually added part ${partNumber} (No. ${itemNumber}${
      revision ? `, Rev ${revision}` : ''
    }) — "${description}" (Qty ${reqQty}) by ${actorName}`;

    // Adding an unscanned part means the delivery now has an outstanding item; ensure status is 'receiving'
    const stmts = [
      this.db
        .prepare(
          `INSERT INTO delivery_parts (
            id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
            required_quantity, received_quantity, verification_status, status,
            material, thickness, dimensions, weight, pallet_number,
            notes, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
            created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unscanned', 'outstanding', ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?, ?)`
        )
        .bind(
          partId,
          bizId,
          deliveryId,
          partNumber,
          itemNumber,
          nextIndex,
          description,
          revision,
          reqQty,
          input.material ? String(input.material).trim() : null,
          input.thickness ? String(input.thickness).trim() : null,
          input.dimensions ? String(input.dimensions).trim() : null,
          input.weight ? String(input.weight).trim() : null,
          input.palletNumber ? String(input.palletNumber).trim() : null,
          input.notes ? String(input.notes).trim() : null,
          actorName,
          now,
          now,
          now
        ),
      this.db
        .prepare(
          `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_added', ?, 0, ?, ?, ?, 'part_added')`
        )
        .bind(scanId, bizId, deliveryId, partId, actorId, now, partNumber, reqQty, auditMessage, actorName, actorRole),
      this.db
        .prepare("UPDATE deliveries SET delivery_status = 'receiving', version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?")
        .bind(now, deliveryId, bizId),
    ];

    await this.db.batch(stmts);

    const createdPartRow = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?')
      .bind(partId, bizId)
      .first<DeliveryPartRow>();

    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);

    return {
      status: 'added',
      part: createdPartRow ? this.mapPartRow(createdPartRow) : null,
      delivery: updatedDelivery,
    };
  }

  /**
   * Manually edit an existing part on a delivery docket.
   * Preserves original OCR values, keeps scanning/verification status consistent if already scanned,
   * enforces supervisor/admin RBAC when modifying already-scanned parts, and records an audit event in scan_events.
   */
  async updateDeliveryPart(
    deliveryId: string,
    partId: string,
    updates: {
      partNumber?: string;
      itemNumber?: string;
      description?: string;
      revision?: string | null;
      quantity?: number;
      material?: string | null;
      thickness?: string | null;
      dimensions?: string | null;
      weight?: string | null;
      palletNumber?: string | number | null;
      notes?: string | null;
      allowDuplicatePartNumber?: boolean;
      supervisorApproved?: boolean;
    },
    actor: { id?: string; employeeName?: string; role?: string } | undefined,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const existing = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
      .bind(deliveryId, partId, bizId)
      .first<DeliveryPartRow>();

    if (!existing) {
      throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
    }

    const recQty = Math.max(0, Number(existing.received_quantity) || 0);
    const hasScanEventsRes = await this.db
      .prepare(
        "SELECT COUNT(*) as count FROM scan_events WHERE delivery_id = ? AND part_id = ? AND scan_status NOT IN ('part_added', 'part_edited', 'part_deleted')"
      )
      .bind(deliveryId, partId)
      .first<{ count: number }>();
    const hasScanHistory = Number(hasScanEventsRes?.count || 0) > 0;
    const isScanned = existing.status === 'received' || recQty > 0 || hasScanHistory;

    // Require Supervisor or Admin privileges (or explicit supervisor approval) to edit a part that has already been scanned
    if (isScanned && actor && !this.isSupervisorOrAdmin(actor.role) && !updates.supervisorApproved) {
      throw new Error(
        'Forbidden: Supervisor or Administrator approval is required to edit a part that has already been scanned.'
      );
    }

    const newPartNumber =
      updates.partNumber !== undefined
        ? String(updates.partNumber).trim().toUpperCase()
        : existing.part_number;
    if (!newPartNumber) {
      throw new Error('Part Number cannot be empty.');
    }
    if (newPartNumber.length > 120) {
      throw new Error('Part Number cannot exceed 120 characters.');
    }

    const newItemNumber =
      updates.itemNumber !== undefined
        ? String(updates.itemNumber).trim() || existing.item_number
        : existing.item_number;

    const newDescription =
      updates.description !== undefined
        ? String(updates.description).trim()
        : existing.description;

    const newRevision =
      updates.revision !== undefined
        ? updates.revision
          ? String(updates.revision).trim()
          : null
        : existing.revision || null;

    const effectivePalletForDup =
      updates.palletNumber !== undefined
        ? updates.palletNumber !== null && String(updates.palletNumber).trim() !== ''
          ? String(updates.palletNumber).trim()
          : null
        : existing.pallet_number || null;

    // Check for accidental duplicate against other rows in the same delivery
    if (
      !updates.allowDuplicatePartNumber &&
      (newPartNumber !== existing.part_number ||
        (newRevision || '') !== (existing.revision || '') ||
        (effectivePalletForDup || '') !== (existing.pallet_number || ''))
    ) {
      const otherRowsRes = await this.db
        .prepare(
          'SELECT id, part_number, item_number, revision, pallet_number FROM delivery_parts WHERE delivery_id = ? AND id != ? AND UPPER(part_number) = ?'
        )
        .bind(deliveryId, partId, newPartNumber)
        .all<{
          id: string;
          part_number: string;
          item_number: string;
          revision: string | null;
          pallet_number: string | null;
        }>();

      const duplicateRow = (otherRowsRes.results || []).find((r) =>
        this.isSamePartConflict(
          {
            partNumber: r.part_number,
            itemNumber: r.item_number,
            revision: r.revision,
            palletNumber: r.pallet_number,
          },
          {
            partNumber: newPartNumber,
            explicitItemNumber: updates.itemNumber !== undefined ? newItemNumber : null,
            revision: newRevision,
            palletNumber: effectivePalletForDup,
          }
        )
      );

      if (duplicateRow) {
        throw new Error(
          `Duplicate part number "${newPartNumber}" already exists in this delivery (Docket No. ${duplicateRow.item_number}). Specify a distinct Revision or Pallet Number for multi-line parts.`
        );
      }
    }

    let newReqQty = existing.required_quantity;
    if (updates.quantity !== undefined && updates.quantity !== null) {
      const parsedQty = Number(updates.quantity);
      if (!Number.isFinite(parsedQty) || parsedQty < 1 || parsedQty > 100000) {
        throw new Error('Quantity must be a positive number (between 1 and 100,000).');
      }
      newReqQty = Math.max(1, Math.round(parsedQty));
    }

    const newMaterial =
      updates.material !== undefined
        ? updates.material
          ? String(updates.material).trim()
          : null
        : existing.material;
    const newThickness =
      updates.thickness !== undefined
        ? updates.thickness
          ? String(updates.thickness).trim()
          : null
        : existing.thickness;
    const newDimensions =
      updates.dimensions !== undefined
        ? updates.dimensions
          ? String(updates.dimensions).trim()
          : null
        : existing.dimensions;
    const newWeight =
      updates.weight !== undefined
        ? updates.weight
          ? String(updates.weight).trim()
          : null
        : existing.weight;
    const newPalletNumber =
      updates.palletNumber !== undefined
        ? updates.palletNumber !== null && String(updates.palletNumber).trim() !== ''
          ? String(updates.palletNumber).trim()
          : null
        : existing.pallet_number;
    const newNotes =
      updates.notes !== undefined
        ? updates.notes
          ? String(updates.notes).trim()
          : null
        : existing.notes;

    // Preserve original OCR values before applying manual edits
    let originalOcrJson = existing.original_ocr_values;
    if (!originalOcrJson) {
      originalOcrJson = JSON.stringify({
        partNumber: existing.part_number,
        itemNumber: existing.item_number,
        description: existing.description,
        revision: existing.revision || undefined,
        quantity: existing.required_quantity,
      });
    }

    const changesSummary: string[] = [];
    if (newPartNumber !== existing.part_number) {
      changesSummary.push(`Part#: ${existing.part_number} → ${newPartNumber}`);
    }
    if (newItemNumber !== existing.item_number) {
      changesSummary.push(`No: ${existing.item_number} → ${newItemNumber}`);
    }
    if (newDescription !== existing.description) {
      changesSummary.push(`Desc: "${existing.description}" → "${newDescription}"`);
    }
    if ((newRevision || '') !== (existing.revision || '')) {
      changesSummary.push(`Rev: ${existing.revision || '—'} → ${newRevision || '—'}`);
    }
    if (newReqQty !== existing.required_quantity) {
      changesSummary.push(
        `Qty: ${existing.required_quantity} → ${newReqQty}${
          recQty > 0 ? ` (Received: ${recQty})` : ''
        }`
      );
    }
    if ((newPalletNumber || '') !== (existing.pallet_number || '')) {
      changesSummary.push(`Pallet: ${existing.pallet_number || '—'} → ${newPalletNumber || '—'}`);
    }
    if ((newMaterial || '') !== (existing.material || '')) {
      changesSummary.push(`Mat: ${existing.material || '—'} → ${newMaterial || '—'}`);
    }
    if ((newThickness || '') !== (existing.thickness || '')) {
      changesSummary.push(`Thk: ${existing.thickness || '—'} → ${newThickness || '—'}`);
    }

    const now = new Date().toISOString();
    const actorName = actor?.employeeName || 'Authorized User';
    const actorId = actor?.id || null;
    const actorRole = actor?.role || 'supervisor';
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const auditMessage =
      changesSummary.length > 0
        ? `Manually edited part ${newPartNumber} (No. ${newItemNumber}): ${changesSummary.join('; ')} by ${actorName}`
        : `Saved part ${newPartNumber} (No. ${newItemNumber}) by ${actorName}`;

    // Compute status and verification_status in SQL against live received_quantity to prevent scan/edit race conditions
    const stmts: any[] = [
      this.db
        .prepare(
          `UPDATE delivery_parts
           SET part_number = ?, item_number = ?, description = ?, revision = ?,
               required_quantity = ?,
               status = CASE WHEN status = 'received' OR received_quantity > 0 THEN 'received' ELSE 'outstanding' END,
               verification_status = CASE
                 WHEN status = 'received' OR received_quantity > 0 THEN
                   CASE WHEN received_quantity = ? THEN 'verified' ELSE 'quantity_mismatch' END
                 ELSE 'unscanned'
               END,
               material = ?, thickness = ?, dimensions = ?, weight = ?, pallet_number = ?,
               notes = ?, manually_edited = 1, original_ocr_values = ?,
               last_edited_by = ?, last_edited_at = ?, updated_at = ?,
               version = COALESCE(version, 1) + 1
           WHERE delivery_id = ? AND id = ? AND business_id = ?`
        )
        .bind(
          newPartNumber,
          newItemNumber,
          newDescription,
          newRevision,
          newReqQty,
          newReqQty,
          newMaterial,
          newThickness,
          newDimensions,
          newWeight,
          newPalletNumber,
          newNotes,
          originalOcrJson,
          actorName,
          now,
          now,
          deliveryId,
          partId,
          bizId
        ),
      this.db
        .prepare(
          `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_edited', 0, ?, ?, ?, ?, 'part_edited')`
        )
        .bind(
          scanId,
          bizId,
          deliveryId,
          partId,
          actorId,
          now,
          newPartNumber,
          recQty,
          auditMessage,
          actorName,
          actorRole
        ),
      this.db
        .prepare(
          `UPDATE deliveries
           SET delivery_status = CASE
             WHEN EXISTS (
               SELECT 1 FROM delivery_parts
               WHERE delivery_id = ? AND business_id = ? AND (status != 'received' OR verification_status != 'verified')
             ) THEN 'receiving'
             ELSE delivery_status
           END,
           updated_at = ?,
           version = COALESCE(version, 1) + 1
           WHERE id = ? AND business_id = ?`
        )
        .bind(deliveryId, bizId, now, deliveryId, bizId),
    ];

    await this.db.batch(stmts);

    const updatedPartRow = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?')
      .bind(partId, bizId)
      .first<DeliveryPartRow>();

    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);

    return {
      status: 'updated',
      part: updatedPartRow ? this.mapPartRow(updatedPartRow) : null,
      delivery: updatedDelivery,
    };
  }

  /**
   * Delete a part from a delivery docket and record an audit trail entry in scan_events.
   * Historical scan events for the deleted part remain intact (part_id set to NULL).
   */
  async deleteDeliveryPart(
    deliveryId: string,
    partId: string,
    actor: { id?: string; employeeName?: string; role?: string } | undefined,
    options: { supervisorApproved?: boolean } | undefined,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const existing = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
      .bind(deliveryId, partId, bizId)
      .first<DeliveryPartRow>();

    if (!existing) {
      throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
    }

    const recQty = Math.max(0, Number(existing.received_quantity) || 0);
    const hasScanEventsRes = await this.db
      .prepare(
        "SELECT COUNT(*) as count FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? AND scan_status NOT IN ('part_added', 'part_edited', 'part_deleted')"
      )
      .bind(deliveryId, partId, bizId)
      .first<{ count: number }>();
    const hasScanHistory = Number(hasScanEventsRes?.count || 0) > 0;
    const isScanned = existing.status === 'received' || recQty > 0 || hasScanHistory;

    if (isScanned && actor && !this.isSupervisorOrAdmin(actor.role) && !options?.supervisorApproved) {
      throw new Error(
        'Forbidden: Supervisor or Administrator approval is required to delete a part that has already been scanned.'
      );
    }

    const now = new Date().toISOString();
    const actorName = actor?.employeeName || 'Authorized User';
    const actorId = actor?.id || null;
    const actorRole = actor?.role || 'supervisor';
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const wasScannedNote = isScanned
      ? ` [Was already scanned: ${recQty}/${existing.required_quantity}]`
      : '';
    const auditMessage = `Deleted part ${existing.part_number} (No. ${existing.item_number}${
      existing.revision ? `, Rev ${existing.revision}` : ''
    }) — "${existing.description}" (Qty ${existing.required_quantity})${wasScannedNote} by ${actorName}`;

    const stmts = [
      this.db
        .prepare('UPDATE scan_events SET part_id = NULL WHERE delivery_id = ? AND part_id = ? AND business_id = ?')
        .bind(deliveryId, partId, bizId),
      this.db
        .prepare('DELETE FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
        .bind(deliveryId, partId, bizId),
      this.db
        .prepare(
          `INSERT INTO scan_events (
            id, business_id, delivery_id, part_id, user_id, timestamp, code,
            scan_type, scan_status, quantity_added, received_quantity_after,
            scan_result, employee_name, employee_role, event_action
          ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'manual', 'part_deleted', 0, ?, ?, ?, ?, 'part_deleted')`
        )
        .bind(scanId, bizId, deliveryId, actorId, now, existing.part_number, recQty, auditMessage, actorName, actorRole),
      this.db
        .prepare('UPDATE deliveries SET version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?')
        .bind(now, deliveryId, bizId),
    ];

    await this.db.batch(stmts);

    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);

    return {
      status: 'deleted',
      deletedPartId: partId,
      delivery: updatedDelivery,
    };
  }

  /**
   * Batch save an entire delivery's parts list atomically in a single D1 transaction
   * (supports multi-row inline edits, additions, and deletions).
   */
  async batchSaveDeliveryParts(
    deliveryId: string,
    partsInput: Array<{
      id?: string;
      partNumber: string;
      itemNumber?: string;
      docketLineIndex?: number;
      description?: string;
      revision?: string | null;
      quantity?: number;
      material?: string | null;
      thickness?: string | null;
      dimensions?: string | null;
      weight?: string | null;
      palletNumber?: string | number | null;
      notes?: string | null;
      allowDuplicatePartNumber?: boolean;
      supervisorApproved?: boolean;
    }>,
    actor: { id?: string; employeeName?: string; role?: string } | undefined,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const delivery = await this.db
      .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(deliveryId, bizId)
      .first<DeliveryRow>();

    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }

    if (!Array.isArray(partsInput)) {
      throw new Error('parts array is required');
    }

    const existingRowsRes = await this.db
      .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND business_id = ? ORDER BY docket_line_index ASC')
      .bind(deliveryId, bizId)
      .all<DeliveryPartRow>();
    const existingRows = existingRowsRes.results || [];
    const existingById = new Map<string, DeliveryPartRow>(existingRows.map((r) => [r.id, r]));

    // Pre-validate every part in the batch before executing any database statements
    const incomingIds = new Set<string>();
    const validatedBatchItems: Array<{
      partNumber: string;
      itemNumber?: string | null;
      revision?: string | null;
      palletNumber?: string | null;
    }> = [];

    for (let i = 0; i < partsInput.length; i++) {
      const p = partsInput[i];
      const cleanPartNo = String(p?.partNumber || '')
        .trim()
        .toUpperCase();
      if (!cleanPartNo) {
        throw new Error(`Row ${i + 1}: All parts must have a non-empty Part Number.`);
      }
      if (cleanPartNo.length > 120) {
        throw new Error(`Row ${i + 1}: Part Number cannot exceed 120 characters.`);
      }
      const q = Number(p.quantity ?? 1);
      if (!Number.isFinite(q) || q < 1 || q > 100000) {
        throw new Error(
          `Row ${i + 1}: Invalid quantity for part ${cleanPartNo}: must be between 1 and 100,000.`
        );
      }
      const normRev = p.revision ? String(p.revision).trim() : null;
      const normPallet =
        p.palletNumber !== undefined && p.palletNumber !== null && String(p.palletNumber).trim() !== ''
          ? String(p.palletNumber).trim()
          : null;

      if (!p.allowDuplicatePartNumber) {
        const conflict = validatedBatchItems.find((prev) =>
          this.isSamePartConflict(prev, {
            partNumber: cleanPartNo,
            explicitItemNumber: p.itemNumber ? String(p.itemNumber).trim() : null,
            revision: normRev,
            palletNumber: normPallet,
          })
        );
        if (conflict) {
          throw new Error(
            `Duplicate part number "${cleanPartNo}" found in the parts list. Specify a distinct Revision or Pallet Number for multi-line parts, or combine quantities.`
          );
        }
      }
      validatedBatchItems.push({
        partNumber: cleanPartNo,
        itemNumber: p.itemNumber ? String(p.itemNumber).trim() : null,
        revision: normRev,
        palletNumber: normPallet,
      });
      if (p.id) incomingIds.add(p.id);
    }

    const now = new Date().toISOString();
    const actorName = actor?.employeeName || 'Authorized User';
    const actorId = actor?.id || null;
    const actorRole = actor?.role || 'supervisor';
    const isSupOrAdmin = this.isSupervisorOrAdmin(actor?.role);

    const stmts: any[] = [];

    // 1. Prepare deletion statements for any existing parts removed in the batch
    for (const existing of existingRows) {
      if (!incomingIds.has(existing.id)) {
        const recQty = Math.max(0, Number(existing.received_quantity) || 0);
        const isScanned = existing.status === 'received' || recQty > 0;
        if (isScanned && actor && !isSupOrAdmin) {
          throw new Error(
            `Forbidden: Supervisor or Administrator approval is required to delete scanned part ${existing.part_number}.`
          );
        }
        const scanId = `ev_${Date.now()}_del_${Math.random().toString(36).slice(2, 6)}`;
        const wasScannedNote = isScanned
          ? ` [Was already scanned: ${recQty}/${existing.required_quantity}]`
          : '';
        const auditMessage = `Deleted part ${existing.part_number} (No. ${existing.item_number}${
          existing.revision ? `, Rev ${existing.revision}` : ''
        }) — "${existing.description}" (Qty ${existing.required_quantity})${wasScannedNote} by ${actorName}`;

        stmts.push(
          this.db
            .prepare('UPDATE scan_events SET part_id = NULL WHERE delivery_id = ? AND part_id = ? AND business_id = ?')
            .bind(deliveryId, existing.id, bizId),
          this.db
            .prepare('DELETE FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
            .bind(deliveryId, existing.id, bizId),
          this.db
            .prepare(
              `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, NULL, ?, ?, ?, 'manual', 'part_deleted', 0, ?, ?, ?, ?, 'part_deleted')`
            )
            .bind(scanId, bizId, deliveryId, actorId, now, existing.part_number, recQty, auditMessage, actorName, actorRole)
        );
      }
    }

    // 2. Prepare UPDATE or INSERT statements for all parts in the batch
    for (let idx = 0; idx < partsInput.length; idx++) {
      const item = partsInput[idx];
      const existing = item.id ? existingById.get(item.id) : undefined;
      if (existing) {
        const cleanPartNo = String(item.partNumber).trim().toUpperCase();
        const cleanItemNo = String(item.itemNumber ?? existing.item_number).trim() || existing.item_number;
        const cleanDesc = String(item.description ?? existing.description).trim();
        const cleanRev = item.revision ? String(item.revision).trim() : null;
        const cleanQty = Math.max(1, Math.round(Number(item.quantity ?? existing.required_quantity)));
        const cleanPallet =
          item.palletNumber !== undefined && item.palletNumber !== null && String(item.palletNumber).trim() !== ''
            ? String(item.palletNumber).trim()
            : null;
        const cleanMat = item.material ? String(item.material).trim() : null;
        const cleanThk = item.thickness ? String(item.thickness).trim() : null;
        const cleanDim = item.dimensions ? String(item.dimensions).trim() : existing.dimensions;
        const cleanWt = item.weight ? String(item.weight).trim() : existing.weight;
        const cleanNotes = item.notes !== undefined ? (item.notes ? String(item.notes).trim() : null) : existing.notes;

        const hasChanged =
          cleanPartNo !== existing.part_number ||
          cleanItemNo !== existing.item_number ||
          cleanDesc !== existing.description ||
          (cleanRev || '') !== (existing.revision || '') ||
          cleanQty !== existing.required_quantity ||
          (cleanPallet || '') !== (existing.pallet_number || '') ||
          (cleanMat || '') !== (existing.material || '') ||
          (cleanThk || '') !== (existing.thickness || '');

        if (hasChanged) {
          const recQty = Math.max(0, Number(existing.received_quantity) || 0);
          const isScanned = existing.status === 'received' || recQty > 0;
          if (isScanned && actor && !isSupOrAdmin && !item.supervisorApproved) {
            throw new Error(
              `Forbidden: Supervisor or Administrator approval is required to edit scanned part ${existing.part_number}.`
            );
          }

          let originalOcrJson = existing.original_ocr_values;
          if (!originalOcrJson) {
            originalOcrJson = JSON.stringify({
              partNumber: existing.part_number,
              itemNumber: existing.item_number,
              description: existing.description,
              revision: existing.revision || undefined,
              quantity: existing.required_quantity,
            });
          }

          const changesSummary: string[] = [];
          if (cleanPartNo !== existing.part_number) changesSummary.push(`Part#: ${existing.part_number} → ${cleanPartNo}`);
          if (cleanItemNo !== existing.item_number) changesSummary.push(`No: ${existing.item_number} → ${cleanItemNo}`);
          if (cleanDesc !== existing.description) changesSummary.push(`Desc: "${existing.description}" → "${cleanDesc}"`);
          if ((cleanRev || '') !== (existing.revision || '')) changesSummary.push(`Rev: ${existing.revision || '—'} → ${cleanRev || '—'}`);
          if (cleanQty !== existing.required_quantity) {
            changesSummary.push(
              `Qty: ${existing.required_quantity} → ${cleanQty}${recQty > 0 ? ` (Received: ${recQty})` : ''}`
            );
          }
          if ((cleanPallet || '') !== (existing.pallet_number || '')) changesSummary.push(`Pallet: ${existing.pallet_number || '—'} → ${cleanPallet || '—'}`);
          if ((cleanMat || '') !== (existing.material || '')) changesSummary.push(`Mat: ${existing.material || '—'} → ${cleanMat || '—'}`);
          if ((cleanThk || '') !== (existing.thickness || '')) changesSummary.push(`Thk: ${existing.thickness || '—'} → ${cleanThk || '—'}`);

          const scanId = `ev_${Date.now()}_upd_${idx}_${Math.random().toString(36).slice(2, 6)}`;
          const auditMessage = `Manually edited part ${cleanPartNo} (No. ${cleanItemNo}): ${changesSummary.join('; ')} by ${actorName}`;

          stmts.push(
            this.db
              .prepare(
                `UPDATE delivery_parts
                 SET part_number = ?, item_number = ?, description = ?, revision = ?,
                     required_quantity = ?,
                     status = CASE WHEN status = 'received' OR received_quantity > 0 THEN 'received' ELSE 'outstanding' END,
                     verification_status = CASE
                       WHEN status = 'received' OR received_quantity > 0 THEN
                         CASE WHEN received_quantity = ? THEN 'verified' ELSE 'quantity_mismatch' END
                       ELSE 'unscanned'
                     END,
                     material = ?, thickness = ?, dimensions = ?, weight = ?, pallet_number = ?,
                     notes = ?, manually_edited = 1, original_ocr_values = ?,
                     last_edited_by = ?, last_edited_at = ?, updated_at = ?
                 WHERE delivery_id = ? AND id = ? AND business_id = ?`
              )
              .bind(
                cleanPartNo,
                cleanItemNo,
                cleanDesc,
                cleanRev,
                cleanQty,
                cleanQty,
                cleanMat,
                cleanThk,
                cleanDim,
                cleanWt,
                cleanPallet,
                cleanNotes,
                originalOcrJson,
                actorName,
                now,
                now,
                deliveryId,
                existing.id,
                bizId
              ),
            this.db
              .prepare(
                `INSERT INTO scan_events (
                  id, business_id, delivery_id, part_id, user_id, timestamp, code,
                  scan_type, scan_status, quantity_added, received_quantity_after,
                  scan_result, employee_name, employee_role, event_action
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_edited', 0, ?, ?, ?, ?, 'part_edited')`
              )
              .bind(scanId, bizId, deliveryId, existing.id, actorId, now, cleanPartNo, recQty, auditMessage, actorName, actorRole)
          );
        }
      } else {
        const cleanPartNo = String(item.partNumber).trim().toUpperCase();
        const cleanItemNo = String(item.itemNumber || idx + 1).trim();
        const cleanDesc = String(item.description || '').trim() || `Part ${cleanPartNo}`;
        const cleanRev = item.revision ? String(item.revision).trim() : null;
        const cleanQty = Math.max(1, Math.round(Number(item.quantity ?? 1)));
        const partId = item.id || `part_${deliveryId}_manual_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        const scanId = `ev_${Date.now()}_add_${idx}_${Math.random().toString(36).slice(2, 6)}`;
        const auditMessage = `Manually added part ${cleanPartNo} (No. ${cleanItemNo}${
          cleanRev ? `, Rev ${cleanRev}` : ''
        }) — "${cleanDesc}" (Qty ${cleanQty}) by ${actorName}`;

        stmts.push(
          this.db
            .prepare(
              `INSERT INTO delivery_parts (
                id, business_id, delivery_id, part_number, item_number, docket_line_index, description, revision,
                required_quantity, received_quantity, verification_status, status,
                material, thickness, dimensions, weight, pallet_number,
                notes, manually_edited, original_ocr_values, last_edited_by, last_edited_at,
                created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'unscanned', 'outstanding', ?, ?, ?, ?, ?, ?, 1, NULL, ?, ?, ?, ?)`
            )
            .bind(
              partId,
              bizId,
              deliveryId,
              cleanPartNo,
              cleanItemNo,
              idx + 1,
              cleanDesc,
              cleanRev,
              cleanQty,
              item.material ? String(item.material).trim() : null,
              item.thickness ? String(item.thickness).trim() : null,
              item.dimensions ? String(item.dimensions).trim() : null,
              item.weight ? String(item.weight).trim() : null,
              item.palletNumber ? String(item.palletNumber).trim() : null,
              item.notes ? String(item.notes).trim() : null,
              actorName,
              now,
              now,
              now
            ),
          this.db
            .prepare(
              `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, ?, ?, ?, ?, 'manual', 'part_added', ?, 0, ?, ?, ?, 'part_added')`
            )
            .bind(scanId, bizId, deliveryId, partId, actorId, now, cleanPartNo, cleanQty, auditMessage, actorName, actorRole)
        );
      }
    }

    if (stmts.length > 0) {
      stmts.push(
        this.db
          .prepare(
            `UPDATE deliveries
             SET delivery_status = CASE
               WHEN EXISTS (
                 SELECT 1 FROM delivery_parts
                 WHERE delivery_id = ? AND business_id = ? AND (status != 'received' OR verification_status != 'verified')
               ) THEN 'receiving'
               ELSE delivery_status
             END,
             version = COALESCE(version, 1) + 1,
             updated_at = ?
             WHERE id = ? AND business_id = ?`
          )
          .bind(deliveryId, bizId, now, deliveryId, bizId)
      );
      await this.db.batch(stmts);
    }

    const updatedDelivery = await this.getDeliveryById(deliveryId, bizId);
    return {
      status: 'batch_saved',
      delivery: updatedDelivery,
    };
  }

  private static partReceiveLocks = new Map<string, Promise<any>>();

  /**
   * Update received quantity for a specific part with atomic scan logging,
   * idempotency key deduplication, per-part concurrency serialization, and
   * strict SQL-level race-condition protection.
   */
  async updatePartReceivedQuantity(
    deliveryId: string,
    partId: string,
    input: ReceivePartInput,
    businessId: string
  ) {
    const bizId = this.requireBusinessId(businessId);
    const lockKey = `${bizId}:${deliveryId}:${partId}`;
    const prevLock = PalletTrackDbService.partReceiveLocks.get(lockKey) || Promise.resolve();

    let releaseLock!: () => void;
    const currentLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    PalletTrackDbService.partReceiveLocks.set(
      lockKey,
      prevLock.then(() => currentLock).catch(() => currentLock)
    );

    await prevLock.catch(() => {});

    try {
      return await this.executeUpdatePartReceivedQuantityAtomic(deliveryId, partId, input, bizId);
    } finally {
      releaseLock();
      if (PalletTrackDbService.partReceiveLocks.get(lockKey) === currentLock) {
        PalletTrackDbService.partReceiveLocks.delete(lockKey);
      }
    }
  }

  /**
   * Delete a delivery and its associated parts, scan events, M1 sync rows, and docket group links atomically
   * Strictly scoped to businessId.
   */
  async deleteDelivery(id: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const existing = await this.db
      .prepare('SELECT id, docket_number, delivery_status FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(id, bizId)
      .first<{ id: string; docket_number: string; delivery_status: string }>();

    if (!existing) {
      return { deleted: false, id };
    }

    await this.db.batch([
      this.db.prepare('DELETE FROM docket_group_items WHERE delivery_id = ? AND business_id = ?').bind(id, bizId),
      this.db.prepare('DELETE FROM scan_events WHERE delivery_id = ? AND business_id = ?').bind(id, bizId),
      this.db.prepare('DELETE FROM delivery_parts WHERE delivery_id = ? AND business_id = ?').bind(id, bizId),
      this.db.prepare('DELETE FROM m1_synchronisations WHERE delivery_id = ? AND business_id = ?').bind(id, bizId),
      this.db.prepare('DELETE FROM deliveries WHERE id = ? AND business_id = ?').bind(id, bizId),
    ]);

    return {
      deleted: true,
      id,
      docketNumber: existing.docket_number,
      previousStatus: existing.delivery_status,
    };
  }

  /**
   * Clear ALL delivery dockets, parts, scan events, M1 sync records, and docket groups
   * STRICTLY FOR THIS BUSINESS ONLY — never affects any other business.
   */
  async clearAllDeliveries(businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const countRow = await this.db
      .prepare('SELECT COUNT(*) as count FROM deliveries WHERE business_id = ?')
      .bind(bizId)
      .first<{ count: number }>();

    const groupCountRow = await this.db
      .prepare('SELECT COUNT(*) as count FROM docket_groups WHERE business_id = ?')
      .bind(bizId)
      .first<{ count: number }>();

    await this.db.batch([
      this.db.prepare('DELETE FROM docket_group_items WHERE business_id = ?').bind(bizId),
      this.db.prepare('DELETE FROM docket_groups WHERE business_id = ?').bind(bizId),
      this.db.prepare('DELETE FROM scan_events WHERE business_id = ?').bind(bizId),
      this.db.prepare('DELETE FROM delivery_parts WHERE business_id = ?').bind(bizId),
      this.db.prepare('DELETE FROM m1_synchronisations WHERE business_id = ?').bind(bizId),
      this.db.prepare('DELETE FROM deliveries WHERE business_id = ?').bind(bizId),
    ]);

    return {
      cleared: true,
      deletedDeliveriesCount: Number(countRow?.count || 0),
      deletedGroupsCount: Number(groupCountRow?.count || 0),
    };
  }

  private async executeUpdatePartReceivedQuantityAtomic(
    deliveryId: string,
    partId: string,
    input: ReceivePartInput,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const cleanIdempotencyKey =
      typeof input.idempotencyKey === 'string' && input.idempotencyKey.trim()
        ? `${bizId}:${input.idempotencyKey.trim()}`.slice(0, 140)
        : null;

    // Server-side validation: Quantities cannot be negative
    const enteredQty = Number(input.receivedQuantity);
    if (Number.isNaN(enteredQty) || enteredQty < 0) {
      throw new Error('Received quantity cannot be negative or invalid');
    }

    const MAX_CAS_ATTEMPTS = 5;

    for (let attempt = 1; attempt <= MAX_CAS_ATTEMPTS; attempt++) {
      if (cleanIdempotencyKey) {
        const existingScan = await this.db
          .prepare('SELECT * FROM scan_events WHERE idempotency_key = ? AND business_id = ? LIMIT 1')
          .bind(cleanIdempotencyKey, bizId)
          .first<ScanEventRow>();

        if (existingScan) {
          const currentPart = await this.db
            .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
            .bind(deliveryId, partId, bizId)
            .first<DeliveryPartRow>();
          const currentDelivery = await this.db
            .prepare('SELECT version FROM deliveries WHERE id = ? AND business_id = ?')
            .bind(deliveryId, bizId)
            .first<{ version: number }>();
          const partScansRes = await this.db
            .prepare('SELECT * FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? ORDER BY timestamp ASC')
            .bind(deliveryId, partId, bizId)
            .all<ScanEventRow>();
          const scannedByUsers = this.buildPartScanAttributions(
            partId,
            partScansRes.results || [],
            currentPart || undefined
          );

          return {
            duplicate: false,
            idempotentReplay: true,
            status: 'updated',
            deliveryVersion: Number(currentDelivery?.version || 1),
            part: currentPart
              ? {
                  ...this.mapPartRow(currentPart),
                  scannedByUsers,
                }
              : null,
            scanEvent: this.mapScanRow(existingScan),
          };
        }
      }

      const part = await this.db
        .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
        .bind(deliveryId, partId, bizId)
        .first<DeliveryPartRow>();

      if (!part) {
        throw new Error(`Part ${partId} not found in delivery ${deliveryId}`);
      }

      const now = new Date().toISOString();
      const reqQty = Math.max(0, part.required_quantity);
      const currentRecQty = Math.max(0, Number(part.received_quantity) || 0);
      const currentVersion = Number(part.version || 1);
      const isIncrementMode = input.mode === 'increment';
      const isScanAttempt = input.scannedVia !== 'manual';

      const recQty = isIncrementMode
        ? currentRecQty + Math.round(enteredQty)
        : Math.round(enteredQty);

      const targetStatus =
        input.status || (recQty > 0 ? 'received' : 'outstanding');

      const isAlreadyFulfilled =
        part.status === 'received' && currentRecQty >= reqQty && reqQty > 0;
      const isRedundantSameScan =
        isScanAttempt &&
        part.status === 'received' &&
        targetStatus === 'received' &&
        currentRecQty > 0 &&
        (!isIncrementMode && recQty <= currentRecQty);

      if (isScanAttempt && targetStatus === 'received' && (isAlreadyFulfilled || isRedundantSameScan)) {
        const alreadyScannedBy = part.last_scanned_by_name || 'Another worker';
        const alreadyScannedAt = part.scanned_at || part.updated_at;
        const dupScanId = `ev_dup_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const dupMsg = `Duplicate scan – part ${part.part_number} (No. ${part.item_number}) has already been received by ${alreadyScannedBy}`;

        try {
          await this.db
            .prepare(
              `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, employee_name, employee_role, event_action
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'duplicate_blocked', 0, ?, ?, ?, ?, 'duplicate_blocked')`
            )
            .bind(
              dupScanId,
              bizId,
              deliveryId,
              partId,
              input.userId || null,
              now,
              input.scannedCode || part.part_number,
              this.normalizeScanType(input.scannedVia || 'qr'),
              currentRecQty,
              dupMsg,
              input.employeeName || null,
              input.employeeRole || null
            )
            .run();
        } catch {
          // Ignore audit insert error on duplicate
        }

        return {
          duplicate: true,
          status: 'duplicate',
          message: 'Duplicate scan – this part has already been received by another worker',
          error: 'Duplicate scan – this part has already been received by another worker',
          detailMessage: dupMsg,
          alreadyScannedBy,
          alreadyScannedAt,
          part: this.mapPartRow(part),
        };
      }

      const isQtyMatch = targetStatus === 'received' && recQty === reqQty;
      const verificationStatus =
        targetStatus === 'received'
          ? isQtyMatch
            ? 'verified'
            : 'quantity_mismatch'
          : 'unscanned';

      const scannedVia =
        targetStatus === 'received'
          ? this.normalizeScanType(input.scannedVia || 'manual')
          : null;
      const scannedCode =
        targetStatus === 'received'
          ? input.scannedCode || part.scanned_code || (scannedVia === 'qr' ? part.part_number : part.item_number)
          : null;
      const scannedAt = targetStatus === 'received' ? now : null;
      const lastScannedById =
        targetStatus === 'received' ? input.userId || part.last_scanned_by_id || null : null;
      const lastScannedByName =
        targetStatus === 'received'
          ? input.employeeName || part.last_scanned_by_name || 'Worker'
          : null;

      const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const addedQty = Math.max(0, recQty - currentRecQty);
      const scanStatus =
        targetStatus === 'received'
          ? isQtyMatch
            ? 'match_success'
            : 'quantity_mismatch'
          : 'undo_performed';

      const scanResultMsg =
        targetStatus === 'received'
          ? isQtyMatch
            ? `Verified ${part.part_number} (No. ${part.item_number}) - Qty ${recQty}/${reqQty} matched`
            : `Quantity mismatch for ${part.part_number}: Received ${recQty} of ${reqQty} required`
          : `Unticked ${part.part_number} (${part.item_number})`;

      const updateRes = await this.db
        .prepare(
          `UPDATE delivery_parts
           SET received_quantity = ?, verification_status = ?, status = ?,
               scanned_via = ?, scanned_code = ?, scanned_at = ?,
               last_scanned_by_id = ?, last_scanned_by_name = ?,
               notes = COALESCE(?, notes),
               version = COALESCE(version, 1) + 1,
               updated_at = ?
           WHERE delivery_id = ? AND id = ? AND business_id = ? AND COALESCE(version, 1) = ?`
        )
        .bind(
          recQty,
          verificationStatus,
          targetStatus,
          scannedVia,
          scannedCode,
          scannedAt,
          lastScannedById,
          lastScannedByName,
          input.notes || null,
          now,
          deliveryId,
          partId,
          bizId,
          currentVersion
        )
        .run();

      const rowsChanged = Number(updateRes.meta?.changes ?? 1);
      if (rowsChanged === 0) {
        if (attempt < MAX_CAS_ATTEMPTS) {
          continue;
        }
        const latestPart = await this.db
          .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
          .bind(deliveryId, partId, bizId)
          .first<DeliveryPartRow>();

        return {
          duplicate: true,
          status: 'duplicate',
          message: 'Duplicate scan – this part has already been received by another worker',
          error: 'Duplicate scan – this part has already been received by another worker',
          alreadyScannedBy: latestPart?.last_scanned_by_name || 'Another worker',
          alreadyScannedAt: latestPart?.scanned_at || latestPart?.updated_at,
          part: latestPart ? this.mapPartRow(latestPart) : this.mapPartRow(part),
        };
      }

      try {
        await this.db.batch([
          this.db
            .prepare(
              `INSERT INTO scan_events (
                id, business_id, delivery_id, part_id, user_id, timestamp, code,
                scan_type, scan_status, quantity_added, received_quantity_after,
                scan_result, raw_ocr_text, employee_name, employee_role, event_action, idempotency_key
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
            )
            .bind(
              scanId,
              bizId,
              deliveryId,
              partId,
              input.userId || null,
              now,
              scannedCode || part.part_number,
              scannedVia || 'manual',
              scanStatus,
              addedQty,
              recQty,
              scanResultMsg,
              input.rawOcrText || null,
              input.employeeName || null,
              input.employeeRole || null,
              input.eventAction || (recQty > 0 ? 'part_scan' : 'part_untick'),
              cleanIdempotencyKey
            ),
          this.db
            .prepare(
              'UPDATE deliveries SET version = COALESCE(version, 1) + 1, updated_at = ? WHERE id = ? AND business_id = ?'
            )
            .bind(now, deliveryId, bizId),
        ]);
      } catch (batchErr: any) {
        if (cleanIdempotencyKey && String(batchErr?.message || '').includes('UNIQUE')) {
          continue;
        }
        throw batchErr;
      }

      const updatedPart = await this.db
        .prepare('SELECT * FROM delivery_parts WHERE id = ? AND business_id = ?')
        .bind(partId, bizId)
        .first<DeliveryPartRow>();

      const updatedDeliveryRow = await this.db
        .prepare('SELECT version, delivery_status FROM deliveries WHERE id = ? AND business_id = ?')
        .bind(deliveryId, bizId)
        .first<{ version: number; delivery_status: string }>();

      const statsRow = await this.db
        .prepare(
          `SELECT
             COUNT(*) as total_count,
             SUM(CASE WHEN status = 'received' THEN 1 ELSE 0 END) as received_count
           FROM delivery_parts
           WHERE delivery_id = ? AND business_id = ?`
        )
        .bind(deliveryId, bizId)
        .first<{ total_count: number; received_count: number }>();

      const totalCount = Number(statsRow?.total_count || 0);
      const receivedCount = Number(statsRow?.received_count || 0);
      const outstandingCount = Math.max(0, totalCount - receivedCount);

      const partScansRes = await this.db
        .prepare('SELECT * FROM scan_events WHERE delivery_id = ? AND part_id = ? AND business_id = ? ORDER BY timestamp ASC')
        .bind(deliveryId, partId, bizId)
        .all<ScanEventRow>();
      const scannedByUsers = this.buildPartScanAttributions(
        partId,
        partScansRes.results || [],
        updatedPart || undefined
      );

      return {
        duplicate: false,
        status: 'updated',
        deliveryVersion: Number(updatedDeliveryRow?.version || 1),
        deliveryStats: {
          totalCount,
          receivedCount,
          outstandingCount,
        },
        part: updatedPart
          ? {
              ...this.mapPartRow(updatedPart),
              scannedByUsers,
            }
          : null,
        scanEvent: {
          id: scanId,
          deliveryId,
          partId,
          userId: input.userId,
          employeeName: input.employeeName,
          employeeRole: input.employeeRole,
          eventAction: input.eventAction || (recQty > 0 ? 'part_scan' : 'part_untick'),
          timestamp: now,
          code: scannedCode || part.part_number,
          codeType: scannedVia || 'manual',
          status: scanStatus,
          quantityAdded: addedQty,
          receivedQuantity: recQty,
          message: scanResultMsg,
          idempotencyKey: cleanIdempotencyKey || undefined,
        },
      };
    }

    throw new Error('Failed to commit part quantity after concurrent retries');
  }

  // =========================================================================
  // DOCKET GROUPS (Manually created grouping without merging underlying dockets)
  // =========================================================================

  async listGroups(businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const groupsRes = await this.db
      .prepare('SELECT * FROM docket_groups WHERE business_id = ? ORDER BY created_at DESC')
      .bind(bizId)
      .all<DocketGroupRow>();

    const itemsRes = await this.db
      .prepare('SELECT * FROM docket_group_items WHERE business_id = ? ORDER BY added_at ASC')
      .bind(bizId)
      .all<DocketGroupItemRow>();

    const deliveryIdsByGroup = new Map<string, string[]>();
    for (const item of itemsRes.results || []) {
      const arr = deliveryIdsByGroup.get(item.group_id) || [];
      arr.push(item.delivery_id);
      deliveryIdsByGroup.set(item.group_id, arr);
    }

    return (groupsRes.results || []).map((g) => ({
      id: g.id,
      businessId: g.business_id,
      name: g.name,
      deliveryIds: deliveryIdsByGroup.get(g.id) || [],
      createdBy: g.created_by || null,
      createdAt: g.created_at,
      updatedAt: g.updated_at,
    }));
  }

  async getGroupById(groupId: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db
      .prepare('SELECT * FROM docket_groups WHERE id = ? AND business_id = ?')
      .bind(groupId, bizId)
      .first<DocketGroupRow>();
    if (!group) return null;

    const itemsRes = await this.db
      .prepare('SELECT delivery_id FROM docket_group_items WHERE group_id = ? AND business_id = ? ORDER BY added_at ASC')
      .bind(groupId, bizId)
      .all<{ delivery_id: string }>();

    return {
      id: group.id,
      businessId: group.business_id,
      name: group.name,
      deliveryIds: (itemsRes.results || []).map((r) => r.delivery_id),
      createdBy: group.created_by || null,
      createdAt: group.created_at,
      updatedAt: group.updated_at,
    };
  }

  async createGroup(
    input: { name: string; deliveryIds?: string[]; createdBy?: string },
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const cleanName = String(input.name || '').trim().slice(0, 120);
    if (!cleanName) {
      throw Object.assign(new Error('Group name is required.'), {
        status: 400,
        code: 'VALIDATION_ERROR',
      });
    }
    const id = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const now = new Date().toISOString();
    const uniqueIds = Array.from(
      new Set((Array.isArray(input.deliveryIds) ? input.deliveryIds : []).map((d) => String(d).trim()).filter(Boolean))
    );

    const stmts: any[] = [
      this.db
        .prepare('INSERT INTO docket_groups (id, business_id, name, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, bizId, cleanName, input.createdBy || null, now, now),
    ];

    for (const delId of uniqueIds) {
      const exists = await this.db
        .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
        .bind(delId, bizId)
        .first<{ id: string }>();
      if (exists) {
        stmts.push(
          this.db
            .prepare(
              'INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)'
            )
            .bind(id, delId, bizId, input.createdBy || null, now)
        );
      }
    }

    await this.db.batch(stmts);
    return await this.getGroupById(id, bizId);
  }

  async updateGroup(
    groupId: string,
    updates: { name?: string; deliveryIds?: string[] },
    businessId: string,
    actorId?: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db
      .prepare('SELECT * FROM docket_groups WHERE id = ? AND business_id = ?')
      .bind(groupId, bizId)
      .first<DocketGroupRow>();
    if (!existing) {
      throw new Error(`Docket group not found: ${groupId}`);
    }

    const now = new Date().toISOString();
    let nextName = existing.name;
    if (updates.name !== undefined) {
      const trimmedName = String(updates.name ?? '').trim().slice(0, 120);
      if (!trimmedName) {
        throw Object.assign(new Error('Group name cannot be empty.'), {
          status: 400,
          code: 'VALIDATION_ERROR',
        });
      }
      nextName = trimmedName;
    }

    const stmts: any[] = [
      this.db
        .prepare('UPDATE docket_groups SET name = ?, updated_at = ? WHERE id = ? AND business_id = ?')
        .bind(nextName, now, groupId, bizId),
    ];

    if (Array.isArray(updates.deliveryIds)) {
      stmts.push(
        this.db.prepare('DELETE FROM docket_group_items WHERE group_id = ? AND business_id = ?').bind(groupId, bizId)
      );
      const uniqueIds = Array.from(
        new Set(updates.deliveryIds.map((d) => String(d).trim()).filter(Boolean))
      );
      for (const delId of uniqueIds) {
        const exists = await this.db
          .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
          .bind(delId, bizId)
          .first<{ id: string }>();
        if (exists) {
          stmts.push(
            this.db
              .prepare(
                'INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)'
              )
              .bind(groupId, delId, bizId, actorId || null, now)
          );
        }
      }
    }

    await this.db.batch(stmts);
    return await this.getGroupById(groupId, bizId);
  }

  async addDeliveryToGroup(groupId: string, deliveryId: string, businessId: string, addedBy?: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db
      .prepare('SELECT id FROM docket_groups WHERE id = ? AND business_id = ?')
      .bind(groupId, bizId)
      .first();
    if (!group) throw new Error(`Docket group not found: ${groupId}`);

    const delivery = await this.db
      .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(deliveryId, bizId)
      .first();
    if (!delivery) throw new Error(`Delivery docket not found: ${deliveryId}`);

    const now = new Date().toISOString();
    await this.db.batch([
      this.db
        .prepare(
          'INSERT OR IGNORE INTO docket_group_items (group_id, delivery_id, business_id, added_by, added_at) VALUES (?, ?, ?, ?, ?)'
        )
        .bind(groupId, deliveryId, bizId, addedBy || null, now),
      this.db
        .prepare('UPDATE docket_groups SET updated_at = ? WHERE id = ? AND business_id = ?')
        .bind(now, groupId, bizId),
    ]);

    return await this.getGroupById(groupId, bizId);
  }

  async removeDeliveryFromGroup(groupId: string, deliveryId: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const group = await this.db
      .prepare('SELECT id FROM docket_groups WHERE id = ? AND business_id = ?')
      .bind(groupId, bizId)
      .first();
    if (!group) throw new Error(`Docket group not found: ${groupId}`);

    const now = new Date().toISOString();
    await this.db.batch([
      this.db
        .prepare('DELETE FROM docket_group_items WHERE group_id = ? AND delivery_id = ? AND business_id = ?')
        .bind(groupId, deliveryId, bizId),
      this.db
        .prepare('UPDATE docket_groups SET updated_at = ? WHERE id = ? AND business_id = ?')
        .bind(now, groupId, bizId),
    ]);

    return await this.getGroupById(groupId, bizId);
  }

  async deleteGroup(groupId: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const existing = await this.db
      .prepare('SELECT id, name FROM docket_groups WHERE id = ? AND business_id = ?')
      .bind(groupId, bizId)
      .first<{ id: string; name: string }>();
    if (!existing) {
      return { deleted: false, id: groupId };
    }

    // Non-destructive: deletes only the group and memberships, never the underlying dockets
    await this.db.batch([
      this.db.prepare('DELETE FROM docket_group_items WHERE group_id = ? AND business_id = ?').bind(groupId, bizId),
      this.db.prepare('DELETE FROM docket_groups WHERE id = ? AND business_id = ?').bind(groupId, bizId),
    ]);

    return { deleted: true, id: groupId, name: existing.name };
  }

  private normalizePartMatchCode(raw: string): string {
    return String(raw || '')
      .trim()
      .toUpperCase()
      .replace(/^P(?:ART)?\s*[:#-]?\s*/i, '')
      .trim();
  }

  /**
   * Scan a part code against a manually curated Docket Group.
   * Strictly tenant-scoped to `businessId`.
   */
  async scanGroupPart(
    groupId: string,
    input: {
      code: string;
      scannedVia?: 'qr' | 'barcode' | 'ocr_label' | 'manual';
      receivedQuantity?: number;
      mode?: 'set' | 'increment';
      targetDeliveryId?: string;
      targetPartId?: string;
      idempotencyKey?: string;
      notes?: string;
      rawOcrText?: string;
      userId?: string;
      employeeName?: string;
      employeeRole?: string;
    },
    businessId: string
  ) {
    const bizId = this.requireBusinessId(businessId);
    const group = await this.getGroupById(groupId, bizId);
    if (!group) {
      throw new Error(`Docket group not found: ${groupId}`);
    }
    if (group.deliveryIds.length === 0) {
      return {
        status: 'not_found',
        matched: false,
        message: `Group "${group.name}" has no dockets assigned.`,
      };
    }

    const cleanCode = String(input.code || '').trim();
    if (!cleanCode) {
      throw new Error('Scanned code is required.');
    }
    if (isIgnoredNonPartQrPayload(cleanCode)) {
      return {
        status: 'ignored_non_part_qr',
        matched: false,
        message: 'Ignored protective film QR payload.',
      };
    }

    // If operator already selected a specific member docket + part to resolve a multi-docket conflict:
    if (input.targetDeliveryId && input.targetPartId) {
      if (!group.deliveryIds.includes(input.targetDeliveryId)) {
        throw new Error(
          `Forbidden: Docket ${input.targetDeliveryId} is not a member of group "${group.name}".`
        );
      }
      const delivery = await this.db
        .prepare('SELECT id, docket_number, supplier FROM deliveries WHERE id = ? AND business_id = ?')
        .bind(input.targetDeliveryId, bizId)
        .first<{ id: string; docket_number: string; supplier: string }>();
      const part = await this.db
        .prepare('SELECT * FROM delivery_parts WHERE delivery_id = ? AND id = ? AND business_id = ?')
        .bind(input.targetDeliveryId, input.targetPartId, bizId)
        .first<DeliveryPartRow>();
      if (!delivery || !part) {
        throw new Error('Selected target part could not be found on the chosen docket.');
      }
      const qtyToCommit =
        input.receivedQuantity !== undefined ? Number(input.receivedQuantity) : part.required_quantity;
      const commitRes = await this.updatePartReceivedQuantity(
        delivery.id,
        part.id,
        {
          receivedQuantity: qtyToCommit,
          mode: input.mode,
          idempotencyKey: input.idempotencyKey,
          scannedVia: input.scannedVia || 'qr',
          scannedCode: cleanCode,
          status: 'received',
          notes: input.notes,
          rawOcrText: input.rawOcrText,
          userId: input.userId,
          employeeName: input.employeeName,
          employeeRole: input.employeeRole,
          eventAction: 'group_part_scan',
        },
        bizId
      );
      return {
        ...commitRes,
        matched: true,
        deliveryId: delivery.id,
        docketNumber: delivery.docket_number,
        supplier: delivery.supplier,
        groupId,
      };
    }

    // Load all member deliveries & their parts scoped to this business
    const placeholders = group.deliveryIds.map(() => '?').join(', ');
    const deliveriesRes = await this.db
      .prepare(`SELECT id, docket_number, name, supplier FROM deliveries WHERE business_id = ? AND id IN (${placeholders})`)
      .bind(bizId, ...group.deliveryIds)
      .all<{ id: string; docket_number: string; name?: string | null; supplier: string }>();
    const partsRes = await this.db
      .prepare(
        `SELECT * FROM delivery_parts WHERE business_id = ? AND delivery_id IN (${placeholders}) ORDER BY docket_line_index ASC`
      )
      .bind(bizId, ...group.deliveryIds)
      .all<DeliveryPartRow>();

    const delById = new Map((deliveriesRes.results || []).map((d) => [d.id, d]));
    const normUpper = cleanCode.toUpperCase();
    const normCode = this.normalizePartMatchCode(cleanCode);
    const barcodeIdxMatch = cleanCode.match(/^\d{4,10}-(\d{1,5})$/);
    const docketNoSuffix = barcodeIdxMatch ? String(parseInt(barcodeIdxMatch[1], 10)) : null;

    type CandidateMatch = {
      deliveryId: string;
      docketNumber: string;
      deliveryName?: string;
      supplier: string;
      part: DeliveryPartRow;
      matchedMode: 'exact-part' | 'exact-description' | 'docket-no' | 'exact-item';
    };

    const genericDescriptions = new Set([
      'LASER CUT PART',
      'UNSPECIFIED PART',
      'UNLISTED PART',
      'PART',
      'N/A',
      'NONE',
    ]);

    const candidates: CandidateMatch[] = [];
    for (const part of partsRes.results || []) {
      const del = delById.get(part.delivery_id);
      if (!del) continue;
      const pNorm = this.normalizePartMatchCode(part.part_number);
      const pRawUpper = String(part.part_number || '').trim().toUpperCase();
      const descRawUpper = String(part.description || '').trim().toUpperCase().replace(/\s+/g, ' ');
      const descNorm = this.normalizePartMatchCode(part.description || '');
      const itemNorm = String(part.item_number || '').trim();

      let matchedMode: CandidateMatch['matchedMode'] | null = null;
      if (pRawUpper === normUpper || (normCode && pNorm === normCode)) {
        matchedMode = 'exact-part';
      } else if (docketNoSuffix && itemNorm === docketNoSuffix) {
        matchedMode = 'docket-no';
      } else if (itemNorm === cleanCode) {
        matchedMode = 'exact-item';
      } else if (
        descRawUpper &&
        !genericDescriptions.has(descRawUpper) &&
        (descRawUpper === normUpper || (normCode.length >= 4 && descNorm === normCode))
      ) {
        matchedMode = 'exact-description';
      }

      if (matchedMode) {
        candidates.push({
          deliveryId: del.id,
          docketNumber: del.docket_number,
          deliveryName: del.name || undefined,
          supplier: del.supplier,
          part,
          matchedMode,
        });
      }
    }

    if (candidates.length === 0) {
      return {
        status: 'not_found',
        matched: false,
        message: `Part "${cleanCode}" does not belong to any docket in group "${group.name}".`,
      };
    }

    const uncompletedCandidates = candidates.filter((c) => {
      const req = Math.max(1, c.part.required_quantity ?? 1);
      const rec = c.part.status === 'received' ? (c.part.received_quantity ?? req) : 0;
      return !(c.part.status === 'received' && rec >= req);
    });

    const distinctDeliveries = new Set(uncompletedCandidates.map((c) => c.deliveryId));
    if (uncompletedCandidates.length > 1) {
      return {
        status: 'ambiguous',
        ambiguous: true,
        matched: true,
        message:
          distinctDeliveries.size > 1
            ? `Part "${cleanCode}" appears in ${distinctDeliveries.size} dockets in group "${group.name}". Please select which docket to allocate this scan to.`
            : `Part "${cleanCode}" appears on ${uncompletedCandidates.length} lines in Docket #${uncompletedCandidates[0].docketNumber}. Please select which line to confirm.`,
        conflictCandidates: uncompletedCandidates.map((c) => ({
          deliveryId: c.deliveryId,
          docketNumber: c.docketNumber,
          deliveryName: c.deliveryName,
          supplier: c.supplier,
          partId: c.part.id,
          partNumber: c.part.part_number,
          itemNumber: c.part.item_number,
          description: c.part.description,
          requiredQuantity: c.part.required_quantity,
          receivedQuantity: c.part.received_quantity,
          status: c.part.status,
          matchedMode: c.matchedMode,
        })),
      };
    }

    const chosen = uncompletedCandidates[0] || candidates[0];
    const qtyToCommit =
      input.receivedQuantity !== undefined
        ? Number(input.receivedQuantity)
        : chosen.part.required_quantity;

    const commitRes = await this.updatePartReceivedQuantity(
      chosen.deliveryId,
      chosen.part.id,
      {
        receivedQuantity: qtyToCommit,
        mode: input.mode,
        idempotencyKey: input.idempotencyKey,
        scannedVia: input.scannedVia || 'qr',
        scannedCode: cleanCode,
        status: 'received',
        notes: input.notes,
        rawOcrText: input.rawOcrText,
        userId: input.userId,
        employeeName: input.employeeName,
        employeeRole: input.employeeRole,
        eventAction: 'group_part_scan',
      },
      bizId
    );

    return {
      ...commitRes,
      matched: true,
      deliveryId: chosen.deliveryId,
      docketNumber: chosen.docketNumber,
      supplier: chosen.supplier,
      groupId,
    };
  }

  /**
   * Record a scan event directly into the audit log
   */
  async recordScanEvent(deliveryId: string, input: RecordScanInput, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const delivery = await this.db
      .prepare('SELECT id FROM deliveries WHERE id = ? AND business_id = ?')
      .bind(deliveryId, bizId)
      .first();

    if (!delivery) {
      throw new Error(`Delivery not found: ${deliveryId}`);
    }

    const now = input.timestamp || new Date().toISOString();
    const scanId = `ev_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const qtyAdded = Math.max(0, Math.round(Number(input.quantityAdded || 0)));

    const normScanType = this.normalizeScanType(input.scanType);

    await this.db
      .prepare(
        `INSERT INTO scan_events (
          id, business_id, delivery_id, part_id, user_id, timestamp, code,
          scan_type, scan_status, quantity_added, received_quantity_after,
          scan_result, raw_ocr_text, employee_name, employee_role, event_action
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        scanId,
        bizId,
        deliveryId,
        input.partId || null,
        input.userId || null,
        now,
        input.code,
        normScanType,
        input.scanStatus,
        qtyAdded,
        input.receivedQuantityAfter ?? null,
        input.scanResult || null,
        input.rawOcrText || null,
        input.employeeName || null,
        input.employeeRole || null,
        input.eventAction || 'scan_logged'
      )
      .run();

    return {
      id: scanId,
      deliveryId,
      partId: input.partId,
      userId: input.userId,
      employeeName: input.employeeName,
      employeeRole: input.employeeRole,
      eventAction: input.eventAction || 'scan_logged',
      timestamp: now,
      code: input.code,
      codeType: normScanType,
      status: input.scanStatus,
      quantityAdded: qtyAdded,
      receivedQuantity: input.receivedQuantityAfter,
      message: input.scanResult || '',
    };
  }

  /**
   * Retrieve scan history for a delivery (tenant-scoped)
   */
  async getScanHistory(deliveryId: string, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const res = await this.db
      .prepare('SELECT * FROM scan_events WHERE delivery_id = ? AND business_id = ? ORDER BY timestamp DESC LIMIT 500')
      .bind(deliveryId, bizId)
      .all<ScanEventRow>();

    return (res.results || []).map((s) => this.mapScanRow(s));
  }

  /**
   * Safe migration helper for existing localStorage / IndexedDB deliveries scoped to a business.
   */
  async migrateLocalDeliveries(deliveries: CreateDeliveryInput[], businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!Array.isArray(deliveries) || deliveries.length === 0) {
      return { importedCount: 0, skippedCount: 0, importedIds: [], existingIds: [] };
    }

    const importedIds: string[] = [];
    const existingIds: string[] = [];
    const seenIdsInBatch = new Set<string>();
    const seenDocketsInBatch = new Set<string>();

    for (const del of deliveries) {
      if (!del || !del.docketNumber) continue;
      const cleanId = (del.id || '').trim();
      const normDocket = del.docketNumber.trim().toLowerCase();
      if (!normDocket) continue;

      if ((cleanId && seenIdsInBatch.has(cleanId)) || seenDocketsInBatch.has(normDocket)) {
        existingIds.push(cleanId || del.docketNumber);
        continue;
      }

      const existing = await this.db
        .prepare(
          'SELECT id FROM deliveries WHERE business_id = ? AND (id = ? OR LOWER(TRIM(docket_number)) = LOWER(TRIM(?)))'
        )
        .bind(bizId, cleanId, del.docketNumber.trim())
        .first();

      if (existing) {
        existingIds.push(cleanId || del.docketNumber);
        if (cleanId) seenIdsInBatch.add(cleanId);
        seenDocketsInBatch.add(normDocket);
        continue;
      }

      // Avoid PK collision if cleanId belongs to another business
      let safeInput = del;
      if (cleanId) {
        const globalIdExists = await this.db
          .prepare('SELECT id FROM deliveries WHERE id = ?')
          .bind(cleanId)
          .first();
        if (globalIdExists) {
          safeInput = { ...del, id: undefined };
        }
      }

      const created = await this.createDelivery(safeInput, bizId);
      if (cleanId) seenIdsInBatch.add(cleanId);
      if (created?.id) seenIdsInBatch.add(created.id);
      seenDocketsInBatch.add(normDocket);
      importedIds.push(created?.id || cleanId || del.docketNumber);
    }

    return {
      importedCount: importedIds.length,
      skippedCount: existingIds.length,
      importedIds,
      existingIds,
    };
  }

  // ==========================================
  // MULTI-BUSINESS SCHEMA BOOTSTRAP & MIGRATION
  // ==========================================

  private static verifiedDbs = new WeakSet<D1Database>();
  private static inFlightSchemaInit = new WeakMap<D1Database, Promise<void>>();

  async ensureSchemaReady(): Promise<void> {
    if (PalletTrackDbService.verifiedDbs.has(this.db)) return;

    const existingPromise = PalletTrackDbService.inFlightSchemaInit.get(this.db);
    if (existingPromise) {
      return existingPromise;
    }

    const initPromise = this.runSchemaBootstrap().finally(() => {
      PalletTrackDbService.inFlightSchemaInit.delete(this.db);
    });
    PalletTrackDbService.inFlightSchemaInit.set(this.db, initPromise);
    return initPromise;
  }

  private async probeSchemaColumns(): Promise<boolean> {
    try {
      await this.db
        .prepare(
          `SELECT
            (SELECT COUNT(*) FROM (SELECT id, name, settings_json, active FROM businesses LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, user_id, role, active FROM business_memberships LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, code, role, status FROM business_invites LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, employee_code, pin_salt, role, active, failed_login_attempts, locked_until, last_login_at, must_change_pin, business_id, created_by FROM users LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, last_allocated_number FROM employee_id_sequence LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT employee_code, sequence_number FROM allocated_employee_ids LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, active_business_id, pending_account_bindings_json FROM sessions LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, revision, manually_edited, original_ocr_values, last_edited_by, last_edited_at, version, last_scanned_by_id, last_scanned_by_name FROM delivery_parts LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, name, version, needs_review, review_reason FROM deliveries LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, employee_name, employee_role, event_action, idempotency_key, sequence_number FROM scan_events LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, name FROM docket_groups LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT group_id, delivery_id, business_id FROM docket_group_items LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT seq, id, business_id FROM realtime_events LIMIT 1)) +
            (SELECT COUNT(*) FROM (SELECT id, business_id, delivery_ids_json FROM scanning_sessions LIMIT 1)) AS schema_ready`
        )
        .first();
      return true;
    } catch {
      return false;
    }
  }

  private async runSchemaBootstrap(): Promise<void> {
    const alreadyHasAllColumns = await this.probeSchemaColumns();

    if (!alreadyHasAllColumns) {
      const createStatements = [
        `CREATE TABLE IF NOT EXISTS businesses (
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
          active INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          employee_name TEXT NOT NULL,
          employee_code TEXT UNIQUE,
          pin_hash TEXT,
          pin_salt TEXT,
          role TEXT NOT NULL DEFAULT 'employee',
          active INTEGER NOT NULL DEFAULT 1,
          failed_login_attempts INTEGER NOT NULL DEFAULT 0,
          locked_until TEXT,
          last_login_at TEXT,
          must_change_pin INTEGER NOT NULL DEFAULT 0,
          business_id TEXT,
          created_by TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS employee_id_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_allocated_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS allocated_employee_ids (
          employee_code TEXT PRIMARY KEY,
          sequence_number INTEGER,
          user_id TEXT,
          allocated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS business_memberships (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role TEXT NOT NULL DEFAULT 'employee',
          active INTEGER NOT NULL DEFAULT 1,
          invited_by TEXT,
          joined_at TEXT NOT NULL,
          updated_at TEXT NOT NULL,
          UNIQUE(business_id, user_id)
        )`,
        `CREATE TABLE IF NOT EXISTS business_invites (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
          code TEXT NOT NULL UNIQUE,
          role TEXT NOT NULL DEFAULT 'employee',
          employee_name_hint TEXT,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          accepted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          active_business_id TEXT,
          pending_account_bindings_json TEXT,
          created_at TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          last_activity_at TEXT NOT NULL,
          user_agent TEXT,
          ip_address TEXT
        )`,
        `CREATE TABLE IF NOT EXISTS deliveries (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          docket_number TEXT NOT NULL,
          name TEXT,
          supplier TEXT NOT NULL,
          purchase_order_number TEXT,
          delivery_date TEXT NOT NULL,
          delivery_status TEXT NOT NULL DEFAULT 'receiving',
          carrier TEXT,
          pallet_count INTEGER NOT NULL DEFAULT 1,
          supplier_profile TEXT NOT NULL DEFAULT 'laser_central',
          notes TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          needs_review INTEGER NOT NULL DEFAULT 0,
          review_reason TEXT,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS delivery_parts (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          part_number TEXT NOT NULL,
          item_number TEXT NOT NULL,
          docket_line_index INTEGER NOT NULL DEFAULT 1,
          description TEXT NOT NULL,
          revision TEXT,
          required_quantity INTEGER NOT NULL DEFAULT 1,
          received_quantity INTEGER NOT NULL DEFAULT 0,
          verification_status TEXT NOT NULL DEFAULT 'unscanned',
          status TEXT NOT NULL DEFAULT 'outstanding',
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
          flagged_for_review INTEGER NOT NULL DEFAULT 0,
          ocr_confidence TEXT,
          manually_edited INTEGER NOT NULL DEFAULT 0,
          original_ocr_values TEXT,
          last_edited_by TEXT,
          last_edited_at TEXT,
          version INTEGER NOT NULL DEFAULT 1,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS scan_events (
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
          scan_type TEXT NOT NULL,
          scan_status TEXT NOT NULL,
          quantity_added INTEGER NOT NULL DEFAULT 0,
          received_quantity_after INTEGER,
          scan_result TEXT,
          raw_ocr_text TEXT,
          idempotency_key TEXT,
          sequence_number INTEGER,
          created_at TEXT NOT NULL DEFAULT (DATETIME('now'))
        )`,
        `CREATE TABLE IF NOT EXISTS m1_synchronisations (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          m1_receipt_reference TEXT,
          sync_status TEXT NOT NULL DEFAULT 'pending',
          submission_timestamp TEXT,
          response_info TEXT,
          error_info TEXT,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS realtime_events (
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
        )`,
        `CREATE TABLE IF NOT EXISTS docket_groups (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          name TEXT NOT NULL,
          created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
        `CREATE TABLE IF NOT EXISTS docket_group_items (
          group_id TEXT NOT NULL REFERENCES docket_groups(id) ON DELETE CASCADE,
          delivery_id TEXT NOT NULL REFERENCES deliveries(id) ON DELETE CASCADE,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          added_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          added_at TEXT NOT NULL,
          PRIMARY KEY (group_id, delivery_id)
        )`,
        `CREATE TABLE IF NOT EXISTS scanning_sessions (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT,
          delivery_ids_json TEXT,
          group_id TEXT,
          user_id TEXT,
          employee_name TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          last_heartbeat_at TEXT NOT NULL,
          active_duration_ms INTEGER NOT NULL DEFAULT 0,
          intervals_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          client_clock_offset_ms INTEGER DEFAULT 0,
          server_received_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`,
      ];

      for (const sql of createStatements) {
        try {
          await this.db.prepare(sql).run();
        } catch (e) {
          console.warn('Schema table creation notice:', e);
        }
      }

      // Add any missing columns on legacy tables BEFORE creating business_id indexes
      const alterCols: Array<{ table: string; col: string; sql: string }> = [
        { table: 'users', col: 'employee_code', sql: 'ALTER TABLE users ADD COLUMN employee_code TEXT' },
        { table: 'users', col: 'pin_salt', sql: 'ALTER TABLE users ADD COLUMN pin_salt TEXT' },
        { table: 'users', col: 'last_login_at', sql: 'ALTER TABLE users ADD COLUMN last_login_at TEXT' },
        { table: 'users', col: 'must_change_pin', sql: 'ALTER TABLE users ADD COLUMN must_change_pin INTEGER NOT NULL DEFAULT 0' },
        { table: 'users', col: 'failed_login_attempts', sql: 'ALTER TABLE users ADD COLUMN failed_login_attempts INTEGER NOT NULL DEFAULT 0' },
        { table: 'users', col: 'locked_until', sql: 'ALTER TABLE users ADD COLUMN locked_until TEXT' },
        { table: 'users', col: 'business_id', sql: 'ALTER TABLE users ADD COLUMN business_id TEXT' },
        { table: 'users', col: 'created_by', sql: 'ALTER TABLE users ADD COLUMN created_by TEXT' },
        { table: 'sessions', col: 'active_business_id', sql: 'ALTER TABLE sessions ADD COLUMN active_business_id TEXT' },
        { table: 'sessions', col: 'pending_account_bindings_json', sql: 'ALTER TABLE sessions ADD COLUMN pending_account_bindings_json TEXT' },
        { table: 'deliveries', col: 'business_id', sql: "ALTER TABLE deliveries ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'deliveries', col: 'name', sql: 'ALTER TABLE deliveries ADD COLUMN name TEXT' },
        { table: 'deliveries', col: 'version', sql: 'ALTER TABLE deliveries ADD COLUMN version INTEGER NOT NULL DEFAULT 1' },
        { table: 'deliveries', col: 'needs_review', sql: 'ALTER TABLE deliveries ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0' },
        { table: 'deliveries', col: 'review_reason', sql: 'ALTER TABLE deliveries ADD COLUMN review_reason TEXT' },
        { table: 'delivery_parts', col: 'business_id', sql: "ALTER TABLE delivery_parts ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'delivery_parts', col: 'revision', sql: 'ALTER TABLE delivery_parts ADD COLUMN revision TEXT' },
        { table: 'delivery_parts', col: 'manually_edited', sql: 'ALTER TABLE delivery_parts ADD COLUMN manually_edited INTEGER NOT NULL DEFAULT 0' },
        { table: 'delivery_parts', col: 'original_ocr_values', sql: 'ALTER TABLE delivery_parts ADD COLUMN original_ocr_values TEXT' },
        { table: 'delivery_parts', col: 'last_edited_by', sql: 'ALTER TABLE delivery_parts ADD COLUMN last_edited_by TEXT' },
        { table: 'delivery_parts', col: 'last_edited_at', sql: 'ALTER TABLE delivery_parts ADD COLUMN last_edited_at TEXT' },
        { table: 'delivery_parts', col: 'version', sql: 'ALTER TABLE delivery_parts ADD COLUMN version INTEGER NOT NULL DEFAULT 1' },
        { table: 'delivery_parts', col: 'last_scanned_by_id', sql: 'ALTER TABLE delivery_parts ADD COLUMN last_scanned_by_id TEXT' },
        { table: 'delivery_parts', col: 'last_scanned_by_name', sql: 'ALTER TABLE delivery_parts ADD COLUMN last_scanned_by_name TEXT' },
        { table: 'scan_events', col: 'business_id', sql: "ALTER TABLE scan_events ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'scan_events', col: 'employee_name', sql: 'ALTER TABLE scan_events ADD COLUMN employee_name TEXT' },
        { table: 'scan_events', col: 'employee_role', sql: 'ALTER TABLE scan_events ADD COLUMN employee_role TEXT' },
        { table: 'scan_events', col: 'event_action', sql: "ALTER TABLE scan_events ADD COLUMN event_action TEXT DEFAULT 'part_scan'" },
        { table: 'scan_events', col: 'idempotency_key', sql: 'ALTER TABLE scan_events ADD COLUMN idempotency_key TEXT' },
        { table: 'scan_events', col: 'sequence_number', sql: 'ALTER TABLE scan_events ADD COLUMN sequence_number INTEGER' },
        { table: 'm1_synchronisations', col: 'business_id', sql: "ALTER TABLE m1_synchronisations ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'realtime_events', col: 'business_id', sql: "ALTER TABLE realtime_events ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'docket_groups', col: 'business_id', sql: "ALTER TABLE docket_groups ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'docket_group_items', col: 'business_id', sql: "ALTER TABLE docket_group_items ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
        { table: 'scanning_sessions', col: 'business_id', sql: "ALTER TABLE scanning_sessions ADD COLUMN business_id TEXT NOT NULL DEFAULT 'biz_default'" },
      ];

      const tablesToInspect = [
        'users',
        'sessions',
        'deliveries',
        'delivery_parts',
        'scan_events',
        'm1_synchronisations',
        'realtime_events',
        'docket_groups',
        'docket_group_items',
        'scanning_sessions',
      ];

      try {
        const pragmaBatch = await this.db.batch<{ name: string }>(
          tablesToInspect.map((t) => this.db.prepare(`PRAGMA table_info(${t})`))
        );
        const existingByTable: Record<string, Set<string>> = {};
        tablesToInspect.forEach((t, idx) => {
          existingByTable[t] = new Set((pragmaBatch[idx]?.results || []).map((r) => r.name));
        });
        const missingAlters = alterCols.filter(
          (item) =>
            existingByTable[item.table] &&
            existingByTable[item.table].size > 0 &&
            !existingByTable[item.table].has(item.col)
        );
        for (const item of missingAlters) {
          try {
            await this.db.prepare(item.sql).run();
          } catch {
            // Column already exists
          }
        }
      } catch {
        for (const item of alterCols) {
          try {
            await this.db.prepare(item.sql).run();
          } catch {
            // Column already exists
          }
        }
      }

      const indexStatements = [
        'CREATE INDEX IF NOT EXISTS idx_businesses_active ON businesses(active)',
        'CREATE INDEX IF NOT EXISTS idx_memberships_business ON business_memberships(business_id, active)',
        'CREATE INDEX IF NOT EXISTS idx_memberships_user ON business_memberships(user_id, active)',
        'CREATE INDEX IF NOT EXISTS idx_invites_business ON business_invites(business_id, status)',
        'CREATE INDEX IF NOT EXISTS idx_users_active ON users(active)',
        'CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)',
        'CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at)',
        'CREATE INDEX IF NOT EXISTS idx_deliveries_business ON deliveries(business_id, created_at DESC)',
        'CREATE INDEX IF NOT EXISTS idx_deliveries_business_docket ON deliveries(business_id, docket_number)',
        'CREATE INDEX IF NOT EXISTS idx_deliveries_docket ON deliveries(docket_number)',
        'CREATE INDEX IF NOT EXISTS idx_deliveries_status ON deliveries(delivery_status)',
        'CREATE INDEX IF NOT EXISTS idx_deliveries_created_at ON deliveries(created_at DESC)',
        'CREATE INDEX IF NOT EXISTS idx_parts_business_delivery ON delivery_parts(business_id, delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_parts_delivery ON delivery_parts(delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_parts_part_number ON delivery_parts(part_number)',
        'CREATE INDEX IF NOT EXISTS idx_parts_item_number ON delivery_parts(item_number)',
        'CREATE INDEX IF NOT EXISTS idx_parts_status ON delivery_parts(delivery_id, status)',
        'CREATE INDEX IF NOT EXISTS idx_scans_business_delivery ON scan_events(business_id, delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_scans_delivery ON scan_events(delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_scans_part ON scan_events(part_id)',
        'CREATE INDEX IF NOT EXISTS idx_scans_user ON scan_events(user_id)',
        'CREATE INDEX IF NOT EXISTS idx_scans_timestamp ON scan_events(timestamp DESC)',
        'CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_events_idempotency ON scan_events(idempotency_key) WHERE idempotency_key IS NOT NULL',
        'CREATE INDEX IF NOT EXISTS idx_m1_delivery ON m1_synchronisations(delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_realtime_events_seq ON realtime_events(seq ASC)',
        'CREATE INDEX IF NOT EXISTS idx_realtime_events_business_seq ON realtime_events(business_id, seq ASC)',
        'CREATE INDEX IF NOT EXISTS idx_realtime_events_delivery_seq ON realtime_events(delivery_id, seq ASC)',
        'CREATE INDEX IF NOT EXISTS idx_docket_groups_business ON docket_groups(business_id, created_at DESC)',
        'CREATE INDEX IF NOT EXISTS idx_docket_groups_created_at ON docket_groups(created_at DESC)',
        'CREATE INDEX IF NOT EXISTS idx_docket_group_items_delivery ON docket_group_items(delivery_id)',
        'CREATE INDEX IF NOT EXISTS idx_docket_group_items_group ON docket_group_items(group_id)',
        'CREATE INDEX IF NOT EXISTS idx_scanning_sessions_business_updated ON scanning_sessions(business_id, updated_at DESC)',
        'CREATE INDEX IF NOT EXISTS idx_scanning_sessions_updated ON scanning_sessions(updated_at DESC)',
      ];

      for (const sql of indexStatements) {
        try {
          await this.db.prepare(sql).run();
        } catch {
          // Ignore non-fatal index creation notice
        }
      }
    }

    // Ensure global sequential Employee ID allocator exists, audit & safely resolve any legacy duplicates,
    // and enforce global uniqueness at the database level
    await this.ensureGlobalEmployeeIdAllocatorAndAudit();

    // Non-destructively migrate any legacy single-tenant data into the default business
    await this.migrateLegacyDataToDefaultBusiness();

    // Ensure platform Super Admin account (SUPER-01) is provisioned with unlimited access
    await this.ensureSuperAdminAccount();

    PalletTrackDbService.verifiedDbs.add(this.db);
  }

  /**
   * Provision the global platform Super Admin account (SUPER-01) with unlimited access
   * across all businesses. Uses server-configured SUPER_ADMIN_PIN (defaulting to '0000'
   * with must_change_pin = 1 so the Super Admin can personalize their passcode on first sign-in).
   * Once customized, an existing Super Admin's chosen passcode is never overwritten on restart.
   */
  private async ensureSuperAdminAccount(): Promise<void> {
    const rawEnvPin =
      (this.defaultSuperAdminPin || '').trim() ||
      (typeof process !== 'undefined' && process.env?.SUPER_ADMIN_PIN
        ? String(process.env.SUPER_ADMIN_PIN).trim()
        : '');
    const initialPin = /^\d{4}$/.test(rawEnvPin) ? rawEnvPin : '0000';
    const now = new Date().toISOString();

    const existing = await this.db
      .prepare("SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = 'SUPER-01' LIMIT 1")
      .first<UserRow>();

    if (!existing) {
      const userId = 'usr_super_admin_primary';
      const { hash, salt } = await hashPin(initialPin);
      const requireInitialChange = initialPin === '0000' ? 1 : 0;

      await this.db
        .prepare(
          `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, must_change_pin, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, 'SUPER-01', ?, ?, 'super_admin', 1, 0, NULL, ?, NULL, 'SUPER_ADMIN_DEFAULT', ?, ?)`
        )
        .bind(userId, 'Super Admin', hash, salt, requireInitialChange, now, now)
        .run();

      await this.recordAllocatedEmployeeId('SUPER-01', userId);
      return;
    }

    await this.recordAllocatedEmployeeId('SUPER-01', existing.id);

    // Ensure role/active/global scope remain intact
    if (existing.role !== 'super_admin' || !existing.active || existing.business_id !== null) {
      await this.db
        .prepare(
          `UPDATE users
           SET role = 'super_admin', active = 1, business_id = NULL, updated_at = ?
           WHERE id = ?`
        )
        .bind(now, existing.id)
        .run();
    }

    // One-time upgrade for any legacy seeded SUPER-01 account (or missing PIN hash) to the default 0000 passcode
    // with must_change_pin = 1, without ever overwriting a passcode customized by the user later.
    const isManagedSuperAdmin =
      existing.created_by === 'SUPER_ADMIN_DEFAULT' || existing.created_by === 'USER_CUSTOMIZED';
    if (!isManagedSuperAdmin || !existing.pin_hash || !existing.pin_salt) {
      const { hash, salt } = await hashPin(initialPin);
      const requireInitialChange = initialPin === '0000' ? 1 : 0;
      await this.db
        .prepare(
          `UPDATE users
           SET pin_hash = ?, pin_salt = ?, must_change_pin = ?, failed_login_attempts = 0,
               locked_until = NULL, created_by = 'SUPER_ADMIN_DEFAULT', updated_at = ?
           WHERE id = ?`
        )
        .bind(hash, salt, requireInitialChange, now, existing.id)
        .run();
    }
  }

  /**
   * Format a sequential integer as EMP-001, EMP-002, ..., EMP-999, EMP-1000, ...
   */
  public static formatSequentialEmployeeId(sequenceNumber: number): string {
    const safeNum = Math.max(1, Math.floor(sequenceNumber));
    return `EMP-${String(safeNum).padStart(3, '0')}`;
  }

  /**
   * Extract numeric suffix from EMP-NNN / EMP-NN identifiers so sequence stays ahead of existing records.
   */
  private static extractEmployeeSequenceNumber(code: string | null | undefined): number | null {
    const clean = (code || '').trim().toUpperCase();
    const match = /^EMP-(\d+)$/.exec(clean);
    if (!match) return null;
    const parsed = parseInt(match[1], 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  }

  /**
   * Atomically allocate the next globally unique sequential Employee ID (EMP-001, EMP-002, ...)
   * across ALL businesses on the platform.
   *
   * Guarantees:
   * - Uses atomic SQLite/D1 `UPDATE ... RETURNING` on `employee_id_sequence` to handle concurrent creation safely.
   * - Permanently records every allocated ID in `allocated_employee_ids` so IDs are NEVER reused even after deletion.
   * - Double-checks `users` across the entire platform before returning.
   */
  async allocateNextEmployeeId(userId?: string | null): Promise<string> {
    const now = new Date().toISOString();

    await this.db
      .prepare(
        'INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)'
      )
      .bind(now)
      .run();

    for (let attempt = 0; attempt < 50; attempt++) {
      const seqRow = await this.db
        .prepare(
          'UPDATE employee_id_sequence SET last_allocated_number = last_allocated_number + 1, updated_at = ? WHERE id = 1 RETURNING last_allocated_number'
        )
        .bind(now)
        .first<{ last_allocated_number: number }>();

      const nextNum = Number(seqRow?.last_allocated_number || 0);
      if (!Number.isFinite(nextNum) || nextNum <= 0) {
        throw new Error('Failed to advance global Employee ID sequence.');
      }

      const candidate = PalletTrackDbService.formatSequentialEmployeeId(nextNum);

      // Check global users table across all businesses
      const existingUser = await this.db
        .prepare(
          'SELECT id FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ? LIMIT 1'
        )
        .bind(candidate, PalletTrackDbService.SETUP_GUARD_ID)
        .first<{ id: string }>();

      if (existingUser) {
        // Ensure existing user's ID is recorded in ledger and continue to next sequential number
        await this.db
          .prepare(
            'INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
          )
          .bind(candidate, nextNum, existingUser.id, now)
          .run();
        continue;
      }

      // Atomically claim the candidate in the permanent never-reuse ledger
      try {
        await this.db
          .prepare(
            'INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
          )
          .bind(candidate, nextNum, userId || null, now)
          .run();
        return candidate;
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }

    throw new Error('Unable to allocate a globally unique Employee ID after repeated attempts.');
  }

  /**
   * Record an existing or system-provisioned Employee ID in the permanent never-reuse ledger
   * and advance the global sequence past its numeric value if applicable.
   */
  private async recordAllocatedEmployeeId(code: string, userId?: string | null): Promise<void> {
    const clean = (code || '').trim().toUpperCase();
    if (!clean) return;
    const now = new Date().toISOString();
    const seqNum = PalletTrackDbService.extractEmployeeSequenceNumber(clean);

    await this.db
      .prepare(
        'INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)'
      )
      .bind(now)
      .run();

    if (seqNum !== null) {
      await this.db
        .prepare(
          'UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?'
        )
        .bind(seqNum, now, seqNum)
        .run();
    }

    await this.db
      .prepare(
        'INSERT OR IGNORE INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
      )
      .bind(clean, seqNum, userId || null, now)
      .run();
  }

  /**
   * Normalize and validate a manually entered Employee ID.
   */
  public static normalizeManualEmployeeId(rawCode: string): {
    normalizedCode: string;
    compactCode: string;
    valid: boolean;
    errorMessage?: string;
  } {
    const normalizedCode = (rawCode || '').trim().toUpperCase();
    if (!normalizedCode) {
      return {
        normalizedCode: '',
        compactCode: '',
        valid: false,
        errorMessage: 'Employee ID is required when assigning manually.',
      };
    }

    if (!/^[A-Z0-9][A-Z0-9_-]{1,31}$/.test(normalizedCode)) {
      return {
        normalizedCode,
        compactCode: normalizedCode.replace(/[-_\s]/g, ''),
        valid: false,
        errorMessage:
          'Employee ID must be 2–32 characters using letters, numbers, hyphens (-), or underscores (_), with no spaces.',
      };
    }

    const compactCode = normalizedCode.replace(/[-_\s]/g, '');
    return {
      normalizedCode,
      compactCode,
      valid: true,
    };
  }

  /**
   * Check whether a manual Employee ID is available globally across ALL businesses
   * and the permanent never-reuse allocation ledger.
   *
   * Flags and disallows:
   * - IDs already registered in another business (`conflictScope: 'other_business'`)
   * - IDs already existing in the current business (`conflictScope: 'current_business'`)
   * - System-reserved Super Admin IDs (`conflictScope: 'protected'`)
   * - Previously allocated IDs in `allocated_employee_ids` (`conflictScope: 'reserved'`)
   *
   * Security note: conflict messages intentionally omit private names/details of other businesses.
   */
  async checkEmployeeIdAvailability(
    rawCode: string,
    businessId: string,
    excludeUserId?: string
  ): Promise<EmployeeIdAvailabilityResult> {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const parsed = PalletTrackDbService.normalizeManualEmployeeId(rawCode);
    if (!parsed.normalizedCode) {
      return {
        available: false,
        normalizedCode: '',
        conflictScope: 'empty',
        message: parsed.errorMessage,
      };
    }

    if (!parsed.valid) {
      return {
        available: false,
        normalizedCode: parsed.normalizedCode,
        conflictScope: 'invalid_format',
        message: parsed.errorMessage,
      };
    }

    const { normalizedCode, compactCode } = parsed;
    const cleanExcludeId = (excludeUserId || '').trim();

    if (compactCode === 'SUPER01' && cleanExcludeId !== 'usr_super_admin_01') {
      return {
        available: false,
        normalizedCode,
        conflictScope: 'protected',
        message: `Flagged: Employee ID "${normalizedCode}" is reserved for the Super Admin account and cannot be assigned.`,
      };
    }

    const matchingUsersRes = await this.db
      .prepare(
        `SELECT id, role, business_id, employee_code
         FROM users
         WHERE id != ?
           AND (? = '' OR id != ?)
           AND (
             UPPER(TRIM(employee_code)) = ?
             OR REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ?
           )
         LIMIT 5`
      )
      .bind(
        PalletTrackDbService.SETUP_GUARD_ID,
        cleanExcludeId,
        cleanExcludeId,
        normalizedCode,
        compactCode
      )
      .all<{
        id: string;
        role: string;
        business_id: string | null;
        employee_code: string;
      }>();

    const matchingUsers = matchingUsersRes.results || [];
    if (matchingUsers.length > 0) {
      let belongsToCurrentBusiness = false;
      let belongsToOtherBusiness = false;

      for (const matched of matchingUsers) {
        if (this.normalizeRole(matched.role) === 'super_admin') {
          return {
            available: false,
            normalizedCode,
            conflictScope: 'protected',
            message: `Flagged: Employee ID "${normalizedCode}" is reserved for a Super Admin account and is not allowed.`,
          };
        }

        const membershipsRes = await this.db
          .prepare('SELECT DISTINCT business_id FROM business_memberships WHERE user_id = ?')
          .bind(matched.id)
          .all<{ business_id: string }>();

        const memberBizIds = (membershipsRes.results || []).map((m) => m.business_id);
        if (memberBizIds.length === 0 && matched.business_id) {
          memberBizIds.push(matched.business_id);
        }

        if (memberBizIds.some((id) => id !== bizId) || memberBizIds.length === 0) {
          belongsToOtherBusiness = true;
        }
        if (memberBizIds.includes(bizId)) {
          belongsToCurrentBusiness = true;
        }
      }

      if (belongsToOtherBusiness) {
        return {
          available: false,
          normalizedCode,
          conflictScope: 'other_business',
          message: `Flagged: Employee ID "${normalizedCode}" already exists in another business and is not allowed.`,
        };
      }

      if (belongsToCurrentBusiness) {
        return {
          available: false,
          normalizedCode,
          conflictScope: 'current_business',
          message: `Employee ID "${normalizedCode}" already exists in this business.`,
        };
      }

      return {
        available: false,
        normalizedCode,
        conflictScope: 'other_business',
        message: `Flagged: Employee ID "${normalizedCode}" already exists in another business and is not allowed.`,
      };
    }

    const allocatedRow = await this.db
      .prepare(
        `SELECT employee_code, user_id
         FROM allocated_employee_ids
         WHERE UPPER(TRIM(employee_code)) = ?
            OR REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ?
         LIMIT 1`
      )
      .bind(normalizedCode, compactCode)
      .first<{ employee_code: string; user_id: string | null }>();

    if (allocatedRow && (!cleanExcludeId || allocatedRow.user_id !== cleanExcludeId)) {
      return {
        available: false,
        normalizedCode,
        conflictScope: 'reserved',
        message: `Flagged: Employee ID "${normalizedCode}" was previously assigned to another employee or business and cannot be reused.`,
      };
    }

    return {
      available: true,
      normalizedCode,
    };
  }

  /**
   * Atomically claim a manually supplied Employee ID in `allocated_employee_ids`
   * and advance the sequential counter if the code follows `EMP-NNN`.
   */
  private async reserveManualEmployeeId(
    rawCode: string,
    bizId: string,
    userId: string,
    excludeUserId?: string
  ): Promise<{ code: string; insertedAllocation: boolean }> {
    const availability = await this.checkEmployeeIdAvailability(rawCode, bizId, excludeUserId);
    if (!availability.available) {
      const err: any = new Error(
        availability.message || `Employee ID "${availability.normalizedCode}" is not allowed.`
      );
      err.status =
        availability.conflictScope === 'invalid_format' || availability.conflictScope === 'empty'
          ? 400
          : 409;
      err.code =
        availability.conflictScope === 'other_business'
          ? 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS'
          : availability.conflictScope === 'current_business'
          ? 'EMPLOYEE_ID_ALREADY_EXISTS'
          : availability.conflictScope === 'reserved' || availability.conflictScope === 'protected'
          ? 'EMPLOYEE_ID_RESERVED'
          : 'INVALID_EMPLOYEE_ID';
      throw err;
    }

    const code = availability.normalizedCode;
    const now = new Date().toISOString();
    const seqNum = PalletTrackDbService.extractEmployeeSequenceNumber(code);

    await this.db
      .prepare(
        'INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)'
      )
      .bind(now)
      .run();

    let insertedAllocation = false;
    if (excludeUserId) {
      const ownedAllocation = await this.db
        .prepare('SELECT employee_code, user_id FROM allocated_employee_ids WHERE employee_code = ? LIMIT 1')
        .bind(code)
        .first<{ employee_code: string; user_id: string | null }>();
      if (ownedAllocation && ownedAllocation.user_id === excludeUserId) {
        // Already permanently reserved for this exact user (e.g., reverting an earlier rename)
        insertedAllocation = false;
      } else {
        try {
          await this.db
            .prepare(
              'INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
            )
            .bind(code, seqNum, userId, now)
            .run();
          insertedAllocation = true;
        } catch (err: any) {
          const msg = String(err?.message || '');
          if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
            const conflictErr: any = new Error(
              `Flagged: Employee ID "${code}" is already registered in another business or account and is not allowed.`
            );
            conflictErr.status = 409;
            conflictErr.code = 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS';
            throw conflictErr;
          }
          throw err;
        }
      }
    } else {
      try {
        await this.db
          .prepare(
            'INSERT INTO allocated_employee_ids (employee_code, sequence_number, user_id, allocated_at) VALUES (?, ?, ?, ?)'
          )
          .bind(code, seqNum, userId, now)
          .run();
        insertedAllocation = true;
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (/UNIQUE|PRIMARY KEY|constraint/i.test(msg)) {
          const conflictErr: any = new Error(
            `Flagged: Employee ID "${code}" is already registered in another business or account and is not allowed.`
          );
          conflictErr.status = 409;
          conflictErr.code = 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS';
          throw conflictErr;
        }
        throw err;
      }
    }

    if (seqNum !== null) {
      await this.db
        .prepare(
          'UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?'
        )
        .bind(seqNum, now, seqNum)
        .run();
    }

    return { code, insertedAllocation };
  }

  /**
   * Audit existing users across all businesses for duplicate Employee IDs,
   * safely resolve any duplicates by assigning the next sequential EMP-XXX ID
   * without breaking accounts/PINs/memberships, seed the monotonic sequence and never-reuse ledger,
   * and enforce global uniqueness at the database level.
   */
  async ensureGlobalEmployeeIdAllocatorAndAudit(): Promise<{
    totalUsersAudited: number;
    duplicatesFound: number;
    resolutions: Array<{
      userId: string;
      employeeName: string;
      businessId: string | null;
      previousEmployeeCode: string;
      newEmployeeCode: string;
    }>;
  }> {
    const now = new Date().toISOString();

    await this.db
      .prepare(
        `CREATE TABLE IF NOT EXISTS employee_id_sequence (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          last_allocated_number INTEGER NOT NULL DEFAULT 0,
          updated_at TEXT NOT NULL
        )`
      )
      .run();

    await this.db
      .prepare(
        `CREATE TABLE IF NOT EXISTS allocated_employee_ids (
          employee_code TEXT PRIMARY KEY,
          sequence_number INTEGER,
          user_id TEXT,
          allocated_at TEXT NOT NULL
        )`
      )
      .run();

    await this.db
      .prepare(
        'INSERT OR IGNORE INTO employee_id_sequence (id, last_allocated_number, updated_at) VALUES (1, 0, ?)'
      )
      .bind(now)
      .run();

    const userColsRes = await this.db
      .prepare('PRAGMA table_info(users)')
      .all<{ name: string }>();
    const hasUsersBusinessIdCol = (userColsRes.results || []).some(
      (c) => c.name === 'business_id'
    );

    const usersRes = await this.db
      .prepare(
        hasUsersBusinessIdCol
          ? `SELECT id, employee_name, employee_code, role, business_id, created_at
             FROM users
             WHERE id != ?
               AND employee_code IS NOT NULL
               AND TRIM(employee_code) != ''
             ORDER BY
               CASE WHEN role = 'super_admin' THEN 0 WHEN business_id = 'biz_default' THEN 1 ELSE 2 END ASC,
               created_at ASC,
               id ASC`
          : `SELECT id, employee_name, employee_code, role, NULL as business_id, created_at
             FROM users
             WHERE id != ?
               AND employee_code IS NOT NULL
               AND TRIM(employee_code) != ''
             ORDER BY
               CASE WHEN role = 'super_admin' THEN 0 ELSE 1 END ASC,
               created_at ASC,
               id ASC`
      )
      .bind(PalletTrackDbService.SETUP_GUARD_ID)
      .all<{
        id: string;
        employee_name: string;
        employee_code: string;
        role: string;
        business_id: string | null;
        created_at: string;
      }>();

    const allUsers = usersRes.results || [];

    // Seed global sequence to at least the highest existing EMP-N number across all users & ledger
    const currentSeqRow = await this.db
      .prepare('SELECT last_allocated_number FROM employee_id_sequence WHERE id = 1')
      .first<{ last_allocated_number: number }>();
    const ledgerMaxRow = await this.db
      .prepare('SELECT MAX(sequence_number) as max_seq FROM allocated_employee_ids')
      .first<{ max_seq: number | null }>();

    let maxSeq = Math.max(
      Number(currentSeqRow?.last_allocated_number || 0),
      Number(ledgerMaxRow?.max_seq || 0)
    );
    for (const u of allUsers) {
      const seqNum = PalletTrackDbService.extractEmployeeSequenceNumber(u.employee_code);
      if (seqNum !== null && seqNum > maxSeq) {
        maxSeq = seqNum;
      }
    }

    await this.db
      .prepare(
        'UPDATE employee_id_sequence SET last_allocated_number = ?, updated_at = ? WHERE id = 1 AND last_allocated_number < ?'
      )
      .bind(maxSeq, now, maxSeq)
      .run();

    // Audit and safely resolve any duplicate Employee IDs across businesses
    const seenCodes = new Set<string>();
    const resolutions: Array<{
      userId: string;
      employeeName: string;
      businessId: string | null;
      previousEmployeeCode: string;
      newEmployeeCode: string;
    }> = [];

    for (const u of allUsers) {
      const normalizedCode = u.employee_code.trim().toUpperCase();
      if (!seenCodes.has(normalizedCode)) {
        seenCodes.add(normalizedCode);
        // Normalize casing/whitespace in-place if needed without changing the actual ID
        if (u.employee_code !== normalizedCode) {
          await this.db
            .prepare('UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?')
            .bind(normalizedCode, now, u.id)
            .run();
        }
        await this.recordAllocatedEmployeeId(normalizedCode, u.id);
      } else {
        // Duplicate detected across accounts: allocate next sequential EMP-XXX ID safely
        const nextCode = await this.allocateNextEmployeeId(u.id);
        seenCodes.add(nextCode);
        await this.db
          .prepare('UPDATE users SET employee_code = ?, updated_at = ? WHERE id = ?')
          .bind(nextCode, now, u.id)
          .run();
        resolutions.push({
          userId: u.id,
          employeeName: u.employee_name,
          businessId: u.business_id || null,
          previousEmployeeCode: normalizedCode,
          newEmployeeCode: nextCode,
        });
        console.info(
          `[EmployeeID Audit] Resolved duplicate Employee ID "${normalizedCode}" for ${u.employee_name} (${u.id}) -> "${nextCode}"`
        );
      }
    }

    // Enforce global case-insensitive uniqueness directly at the database level
    try {
      const idxInfo = await this.db
        .prepare("SELECT sql FROM sqlite_master WHERE type='index' AND name='idx_users_employee_code'")
        .first<{ sql?: string }>();
      const hasGlobalUniqueIdx = Boolean(
        idxInfo?.sql &&
          /CREATE\s+UNIQUE\s+INDEX/i.test(idxInfo.sql) &&
          /UPPER\(TRIM\(employee_code\)\)/i.test(idxInfo.sql)
      );
      if (!hasGlobalUniqueIdx) {
        await this.db.prepare('DROP INDEX IF EXISTS idx_users_employee_code').run();
        await this.db
          .prepare(
            "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_employee_code ON users(UPPER(TRIM(employee_code))) WHERE employee_code IS NOT NULL AND TRIM(employee_code) != ''"
          )
          .run();
      }
    } catch (err) {
      console.warn('Global employee_code unique index enforcement notice:', err);
    }

    return {
      totalUsersAudited: allUsers.length,
      duplicatesFound: resolutions.length,
      resolutions,
    };
  }

  /**
   * Idempotent, non-destructive migration of pre-existing single-tenant data into `biz_default`.
   * Preserves all existing users, PIN hashes, roles, deliveries, parts, scan events, groups,
   * scanning sessions, and active sessions.
   */
  private async migrateLegacyDataToDefaultBusiness(): Promise<void> {
    const now = new Date().toISOString();
    const defaultBizId = PalletTrackDbService.DEFAULT_BUSINESS_ID;

    try {
      const existingBizCountRes = await this.db
        .prepare('SELECT COUNT(*) as count FROM businesses')
        .first<{ count: number }>();
      const existingBizCount = Number(existingBizCountRes?.count || 0);

      const defaultBiz = await this.db
        .prepare('SELECT id FROM businesses WHERE id = ?')
        .bind(defaultBizId)
        .first<{ id: string }>();

      const hasLegacyDataRes = await this.db
        .prepare(
          `SELECT
            (SELECT COUNT(*) FROM users WHERE id != ?) +
            (SELECT COUNT(*) FROM deliveries) +
            (SELECT COUNT(*) FROM docket_groups) +
            (SELECT COUNT(*) FROM scanning_sessions) AS total`
        )
        .bind(PalletTrackDbService.SETUP_GUARD_ID)
        .first<{ total: number }>();
      const hasLegacyData = Number(hasLegacyDataRes?.total || 0) > 0;

      // Ensure default business exists whenever DB has legacy data OR zero businesses exist yet
      if (!defaultBiz && (hasLegacyData || existingBizCount === 0)) {
        const defaultSettings: BusinessSettingsDto = {
          siteName: 'Workshop 1',
          siteCode: 'WS-01',
          defaultSupplierProfile: 'laser_central',
          allowEmployeeDocketUpload: false,
          requirePinForManualOverride: false,
        };
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO businesses (
              id, name, slug, industry, settings_json, active, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 1, ?, ?)`
          )
          .bind(
            defaultBizId,
            PalletTrackDbService.DEFAULT_BUSINESS_NAME,
            'default-workshop',
            'Manufacturing & Fabrication',
            JSON.stringify(defaultSettings),
            now,
            now
          )
          .run();
      }

      // Backfill any NULL/empty business_id on tenant-owned tables into default business
      const tenantTables = [
        'deliveries',
        'delivery_parts',
        'scan_events',
        'm1_synchronisations',
        'realtime_events',
        'docket_groups',
        'docket_group_items',
        'scanning_sessions',
      ];
      for (const table of tenantTables) {
        try {
          await this.db
            .prepare(`UPDATE ${table} SET business_id = ? WHERE business_id IS NULL OR TRIM(business_id) = ''`)
            .bind(defaultBizId)
            .run();
        } catch {
          // Non-fatal
        }
      }

      // Ensure every existing real non-super_admin user without a membership gets linked to their business (or biz_default)
      const unlinkedUsersRes = await this.db
        .prepare(
          `SELECT u.id, u.role, u.active, u.business_id
           FROM users u
           WHERE u.id != ?
             AND (u.pin_hash IS NOT NULL OR u.employee_code IS NOT NULL)
             AND LOWER(COALESCE(u.role, 'employee')) != 'super_admin'
             AND NOT EXISTS (
               SELECT 1 FROM business_memberships bm WHERE bm.user_id = u.id
             )`
        )
        .bind(PalletTrackDbService.SETUP_GUARD_ID)
        .all<{ id: string; role: string; active: number; business_id: string | null }>();

      for (const u of unlinkedUsersRes.results || []) {
        const targetBizId = (u.business_id || '').trim() || defaultBizId;
        // Guarantee target business row exists before FK insert
        const bizExists = await this.db
          .prepare('SELECT id FROM businesses WHERE id = ?')
          .bind(targetBizId)
          .first<{ id: string }>();
        const resolvedBizId = bizExists ? targetBizId : defaultBizId;

        const memberRole = this.normalizeMemberRole(u.role);
        const membershipId = `mem_mig_${u.id}_${resolvedBizId}`;
        await this.db
          .prepare(
            `INSERT OR IGNORE INTO business_memberships (
              id, business_id, user_id, role, active, invited_by, joined_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, 'LEGACY_MIGRATION', ?, ?)`
          )
          .bind(membershipId, resolvedBizId, u.id, memberRole, u.active ? 1 : 0, now, now)
          .run();

        if (!u.business_id || !u.business_id.trim()) {
          await this.db
            .prepare('UPDATE users SET business_id = ? WHERE id = ?')
            .bind(resolvedBizId, u.id)
            .run();
        }
      }

      // Backfill sessions without active_business_id if the user has a single business (or default business)
      const orphanSessionsRes = await this.db
        .prepare(
          `SELECT s.id as session_id, s.user_id, u.role, u.business_id
           FROM sessions s
           JOIN users u ON s.user_id = u.id
           WHERE s.active_business_id IS NULL OR TRIM(s.active_business_id) = ''`
        )
        .all<{ session_id: string; user_id: string; role: string; business_id: string | null }>();

      for (const s of orphanSessionsRes.results || []) {
        const userRole = this.normalizeRole(s.role);
        if (userRole === 'super_admin') {
          await this.db
            .prepare('UPDATE sessions SET active_business_id = ? WHERE id = ?')
            .bind(defaultBizId, s.session_id)
            .run();
        } else {
          const memberships = await this.db
            .prepare('SELECT business_id FROM business_memberships WHERE user_id = ? AND active = 1 LIMIT 2')
            .bind(s.user_id)
            .all<{ business_id: string }>();
          const list = memberships.results || [];
          if (list.length === 1) {
            await this.db
              .prepare('UPDATE sessions SET active_business_id = ? WHERE id = ?')
              .bind(list[0].business_id, s.session_id)
              .run();
          } else if (list.length === 0 && s.business_id) {
            await this.db
              .prepare('UPDATE sessions SET active_business_id = ? WHERE id = ?')
              .bind(s.business_id, s.session_id)
              .run();
          }
        }
      }
    } catch (err) {
      console.warn('Legacy multi-business migration notice:', err);
    }
  }

  /**
   * Normalizes legacy role names ('operator' / 'receiver') to 'employee' while preserving
   * 'super_admin', 'business_owner', 'admin', and 'supervisor'.
   */
  private normalizeRole(role: string | null | undefined): UserRole {
    const r = (role || '').trim().toLowerCase();
    if (r === 'super_admin') return 'super_admin';
    if (r === 'business_owner' || r === 'owner') return 'business_owner';
    if (r === 'admin') return 'admin';
    if (r === 'supervisor') return 'supervisor';
    if (r === 'employee' || r === 'operator' || r === 'receiver') return 'employee';
    return 'employee';
  }

  private normalizeMemberRole(role: string | null | undefined): BusinessMemberRole {
    const r = this.normalizeRole(role);
    if (r === 'super_admin') return 'business_owner';
    if (r === 'operator') return 'employee';
    return r;
  }

  private slugifyBusinessName(name: string): string {
    const base = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48);
    return `${base || 'business'}-${Math.random().toString(36).slice(2, 6)}`;
  }

  private sanitizeBusinessLogoDataUrl(raw: unknown): string | null | undefined {
    if (raw === undefined) return undefined;
    if (raw === null || raw === '') return null;
    if (typeof raw !== 'string') {
      throw new Error('Business logo must be a PNG or JPEG image.');
    }
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (!/^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      throw new Error('Business logo must be a valid PNG or JPEG image.');
    }
    if (trimmed.length > 320_000) {
      throw new Error('Business logo image is too large (max 240 KB).');
    }
    return trimmed;
  }

  private parseBusinessSettings(raw: string | null | undefined): BusinessSettingsDto {
    if (!raw) {
      return {
        siteName: 'Main Workshop',
        siteCode: 'WS-01',
        defaultSupplierProfile: 'laser_central',
        allowEmployeeDocketUpload: false,
        requirePinForManualOverride: false,
        logoDataUrl: null,
      };
    }
    try {
      const parsed = JSON.parse(raw);
      let safeLogo: string | null = null;
      if (
        typeof parsed.logoDataUrl === 'string' &&
        /^data:image\/(png|jpeg|jpg);base64,[A-Za-z0-9+/=]+$/.test(parsed.logoDataUrl.trim()) &&
        parsed.logoDataUrl.trim().length <= 320_000
      ) {
        safeLogo = parsed.logoDataUrl.trim();
      }
      return {
        siteName: typeof parsed.siteName === 'string' ? parsed.siteName : 'Main Workshop',
        siteCode: typeof parsed.siteCode === 'string' ? parsed.siteCode : 'WS-01',
        defaultSupplierProfile:
          parsed.defaultSupplierProfile === 'gci' || parsed.defaultSupplierProfile === 'ocr_label'
            ? parsed.defaultSupplierProfile
            : 'laser_central',
        allowEmployeeDocketUpload: Boolean(parsed.allowEmployeeDocketUpload),
        requirePinForManualOverride: Boolean(parsed.requirePinForManualOverride),
        logoDataUrl: safeLogo,
      };
    } catch {
      return {
        siteName: 'Main Workshop',
        siteCode: 'WS-01',
        defaultSupplierProfile: 'laser_central',
        allowEmployeeDocketUpload: false,
        requirePinForManualOverride: false,
        logoDataUrl: null,
      };
    }
  }

  /**
   * List all businesses a user has active access to.
   * - `super_admin` sees all active businesses across the platform.
   * - Other users see only businesses where they have an active membership.
   */
  async listUserBusinesses(userId: string, globalRole: UserRole): Promise<BusinessSummaryDto[]> {
    await this.ensureSchemaReady();

    if (globalRole === 'super_admin') {
      const res = await this.db
        .prepare(
          `SELECT b.id, b.name, b.slug, b.industry, b.settings_json, b.active,
                  (SELECT COUNT(*) FROM business_memberships bm WHERE bm.business_id = b.id AND bm.active = 1) as member_count
           FROM businesses b
           WHERE b.active = 1
           ORDER BY b.created_at ASC`
        )
        .all<any>();
      return (res.results || []).map((b) => {
        const parsed = this.parseBusinessSettings(b.settings_json);
        return {
          id: b.id,
          name: b.name,
          slug: b.slug || null,
          industry: b.industry || null,
          siteName: parsed.siteName || null,
          siteCode: parsed.siteCode || null,
          role: 'super_admin' as UserRole,
          active: Boolean(b.active),
          memberCount: Number(b.member_count || 0),
        };
      });
    }

    const res = await this.db
      .prepare(
        `SELECT b.id, b.name, b.slug, b.industry, b.settings_json, b.active, bm.role as member_role,
                (SELECT COUNT(*) FROM business_memberships bm2 WHERE bm2.business_id = b.id AND bm2.active = 1) as member_count
         FROM business_memberships bm
         JOIN businesses b ON bm.business_id = b.id
         WHERE bm.user_id = ? AND bm.active = 1 AND b.active = 1
         ORDER BY bm.joined_at ASC`
      )
      .bind(userId)
      .all<any>();

    return (res.results || []).map((b) => {
      const parsed = this.parseBusinessSettings(b.settings_json);
      return {
        id: b.id,
        name: b.name,
        slug: b.slug || null,
        industry: b.industry || null,
        siteName: parsed.siteName || null,
        siteCode: parsed.siteCode || null,
        role: this.normalizeMemberRole(b.member_role),
        active: Boolean(b.active),
        memberCount: Number(b.member_count || 0),
      };
    });
  }

  /**
   * Register a brand-new isolated business workspace and assign the creator as `business_owner`.
   * Returns a live session scoped directly to the newly created business.
   */
  async registerBusiness(input: {
    businessName: string;
    industry?: string;
    abn?: string;
    contactEmail?: string;
    contactPhone?: string;
    address?: string;
    siteName?: string;
    siteCode?: string;
    ownerName: string;
    ownerCode?: string;
    ownerPin: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    await this.ensureSchemaReady();

    const businessName = (input.businessName || '').trim();
    const ownerName = (input.ownerName || '').trim();
    const ownerPin = (input.ownerPin || '').trim();

    if (businessName.length < 2 || businessName.length > 100) {
      throw new Error('Business name must be between 2 and 100 characters.');
    }
    if (!ownerName) throw new Error('Business owner full name is required.');
    if (!/^\d{4}$/.test(ownerPin)) {
      throw new Error('Owner passcode must be exactly 4 numeric digits.');
    }

    const now = new Date().toISOString();
    const businessId = `biz_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const slug = this.slugifyBusinessName(businessName);
    const userId = `usr_owner_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    // Atomically allocate the next globally unique sequential Employee ID (EMP-001, EMP-002, ...)
    const ownerCode = await this.allocateNextEmployeeId(userId);
    const { hash, salt } = await hashPin(ownerPin);

    const settings: BusinessSettingsDto = {
      siteName: (input.siteName || '').trim() || 'Main Workshop',
      siteCode: (input.siteCode || '').trim().toUpperCase() || 'WS-01',
      defaultSupplierProfile: 'laser_central',
      allowEmployeeDocketUpload: false,
      requirePinForManualOverride: false,
    };

    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO businesses (
            id, name, slug, industry, abn, contact_email, contact_phone, address,
            settings_json, owner_user_id, active, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`
        )
        .bind(
          businessId,
          businessName,
          slug,
          (input.industry || '').trim() || null,
          (input.abn || '').trim() || null,
          (input.contactEmail || '').trim() || null,
          (input.contactPhone || '').trim() || null,
          (input.address || '').trim() || null,
          JSON.stringify(settings),
          userId,
          now,
          now
        ),
      this.db
        .prepare(
          `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, 'business_owner', 1, 0, NULL, ?, ?, 'SELF_REGISTRATION', ?, ?)`
        )
        .bind(userId, ownerName, ownerCode, hash, salt, now, businessId, now, now),
      this.db
        .prepare(
          `INSERT INTO business_memberships (
            id, business_id, user_id, role, active, invited_by, joined_at, updated_at
          ) VALUES (?, ?, ?, 'business_owner', 1, 'SELF_REGISTRATION', ?, ?)`
        )
        .bind(membershipId, businessId, userId, now, now),
      this.db
        .prepare(
          `INSERT INTO sessions (
            id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(tokenHash, userId, businessId, now, expiresAt, now, input.userAgent || null, input.ipAddress || null),
    ]);

    const businessSummary: BusinessSummaryDto = {
      id: businessId,
      name: businessName,
      slug,
      industry: (input.industry || '').trim() || null,
      siteName: settings.siteName || null,
      siteCode: settings.siteCode || null,
      role: 'business_owner',
      active: true,
      memberCount: 1,
    };

    const user: AuthenticatedUser = {
      id: userId,
      employeeName: ownerName,
      employeeCode: ownerCode,
      role: 'business_owner',
      globalRole: 'business_owner',
      activeBusinessId: businessId,
      activeBusinessName: businessName,
      businesses: [businessSummary],
      active: true,
      lastLoginAt: now,
      createdAt: now,
    };

    return {
      business: businessSummary,
      user,
      token,
      expiresAt,
      requiresBusinessSelection: false,
    };
  }

  /**
   * Switch an authenticated session's active business workspace.
   * Enforces server-side membership validation (or global super_admin access).
   */
  async switchBusiness(
    token: string,
    actor: AuthenticatedUser,
    targetBusinessId: string
  ): Promise<AuthenticatedUser> {
    await this.ensureSchemaReady();
    const cleanTargetId = (targetBusinessId || '').trim();
    if (!cleanTargetId) {
      throw new Error('Target business ID is required.');
    }

    const tokenHash = await hashSessionToken(token);
    const now = new Date().toISOString();

    const sessionRow = await this.db
      .prepare('SELECT user_id, pending_account_bindings_json FROM sessions WHERE id = ?')
      .bind(tokenHash)
      .first<{ user_id: string; pending_account_bindings_json?: string | null }>();

    // Handle scoped multi-account selection when identical Employee ID + Passcode matched accounts in different businesses
    if (sessionRow?.pending_account_bindings_json) {
      let bindings: Record<string, string> = {};
      try {
        const parsed = JSON.parse(sessionRow.pending_account_bindings_json);
        if (parsed && typeof parsed === 'object') {
          bindings = parsed;
        }
      } catch {
        bindings = {};
      }

      const boundUserId = bindings[cleanTargetId];
      if (!boundUserId) {
        const err: any = new Error('Forbidden: You do not have access to this business workspace.');
        err.status = 403;
        throw err;
      }

      const boundUser = await this.db
        .prepare('SELECT * FROM users WHERE id = ?')
        .bind(boundUserId)
        .first<UserRow>();

      if (!boundUser || !boundUser.active) {
        const err: any = new Error('Forbidden: Account is no longer active for this business workspace.');
        err.status = 403;
        throw err;
      }

      const boundGlobalRole = this.normalizeRole(boundUser.role);
      const boundBusinesses = await this.listUserBusinesses(boundUser.id, boundGlobalRole);
      const matched = boundBusinesses.find((b) => b.id === cleanTargetId && b.active);

      if (!matched) {
        const err: any = new Error('Forbidden: You do not have access to this business workspace.');
        err.status = 403;
        throw err;
      }

      // Bind the session exclusively to the verified user account for the chosen business
      await this.db
        .prepare(
          'UPDATE sessions SET user_id = ?, active_business_id = ?, pending_account_bindings_json = NULL, last_activity_at = ? WHERE id = ?'
        )
        .bind(boundUser.id, cleanTargetId, now, tokenHash)
        .run();

      const effectiveRole: UserRole =
        boundGlobalRole === 'super_admin' ? 'super_admin' : matched.role;

      return {
        id: boundUser.id,
        employeeName: boundUser.employee_name,
        employeeCode: boundUser.employee_code,
        role: effectiveRole,
        globalRole: boundGlobalRole,
        activeBusinessId: matched.id,
        activeBusinessName: matched.name,
        businesses: boundBusinesses,
        active: Boolean(boundUser.active),
        lastLoginAt: boundUser.last_login_at || now,
        mustChangePin: Boolean(boundUser.must_change_pin),
        createdAt: boundUser.created_at,
      };
    }

    const businesses = await this.listUserBusinesses(actor.id, actor.globalRole);
    const matched = businesses.find((b) => b.id === cleanTargetId && b.active);

    if (!matched) {
      const err: any = new Error('Forbidden: You do not have access to this business workspace.');
      err.status = 403;
      throw err;
    }

    await this.db
      .prepare(
        'UPDATE sessions SET active_business_id = ?, pending_account_bindings_json = NULL, last_activity_at = ? WHERE id = ?'
      )
      .bind(cleanTargetId, now, tokenHash)
      .run();

    const effectiveRole: UserRole =
      actor.globalRole === 'super_admin' ? 'super_admin' : matched.role;

    return {
      ...actor,
      role: effectiveRole,
      activeBusinessId: matched.id,
      activeBusinessName: matched.name,
      businesses,
    };
  }

  async getBusinessProfile(businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const biz = await this.db
      .prepare('SELECT * FROM businesses WHERE id = ?')
      .bind(bizId)
      .first<BusinessRow>();
    if (!biz) {
      throw new Error(`Business not found: ${bizId}`);
    }

    const nowIso = new Date().toISOString();
    const [countRow, deliveryRow, lockedRow, pendingInvitesRow] = await Promise.all([
      this.db
        .prepare('SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND active = 1')
        .bind(bizId)
        .first<{ count: number }>(),
      this.db
        .prepare('SELECT COUNT(*) as count FROM deliveries WHERE business_id = ?')
        .bind(bizId)
        .first<{ count: number }>(),
      this.db
        .prepare(
          `SELECT COUNT(*) as count
           FROM business_memberships bm
           JOIN users u ON bm.user_id = u.id
           WHERE bm.business_id = ? AND bm.active = 1 AND u.locked_until IS NOT NULL AND u.locked_until > ?`
        )
        .bind(bizId, nowIso)
        .first<{ count: number }>(),
      this.db
        .prepare("SELECT COUNT(*) as count FROM business_invites WHERE business_id = ? AND status = 'pending'")
        .bind(bizId)
        .first<{ count: number }>(),
    ]);

    let ownerRow: { employee_name: string; employee_code: string } | null = null;
    if (biz.owner_user_id) {
      ownerRow = await this.db
        .prepare('SELECT employee_name, employee_code FROM users WHERE id = ?')
        .bind(biz.owner_user_id)
        .first<{ employee_name: string; employee_code: string }>();
    }
    if (!ownerRow) {
      ownerRow = await this.db
        .prepare(
          `SELECT u.employee_name, u.employee_code
           FROM business_memberships bm
           JOIN users u ON bm.user_id = u.id
           WHERE bm.business_id = ? AND bm.role = 'business_owner' AND bm.active = 1
           ORDER BY bm.joined_at ASC
           LIMIT 1`
        )
        .bind(bizId)
        .first<{ employee_name: string; employee_code: string }>();
    }

    const parsedSettings = this.parseBusinessSettings(biz.settings_json);
    return {
      id: biz.id,
      name: biz.name,
      slug: biz.slug || null,
      industry: biz.industry || null,
      abn: biz.abn || null,
      contactEmail: biz.contact_email || null,
      contactPhone: biz.contact_phone || null,
      address: biz.address || null,
      siteName: parsedSettings.siteName || null,
      siteCode: parsedSettings.siteCode || null,
      settings: parsedSettings,
      ownerUserId: biz.owner_user_id || null,
      ownerName: ownerRow?.employee_name || null,
      ownerEmployeeCode: ownerRow?.employee_code || null,
      active: Boolean(biz.active),
      memberCount: Number(countRow?.count || 0),
      deliveryCount: Number(deliveryRow?.count || 0),
      lockedMembersCount: Number(lockedRow?.count || 0),
      pendingInvitesCount: Number(pendingInvitesRow?.count || 0),
      createdAt: biz.created_at,
      updatedAt: biz.updated_at,
    };
  }

  async updateBusinessProfile(
    businessId: string,
    updates: {
      name?: string;
      industry?: string;
      abn?: string;
      contactEmail?: string;
      contactPhone?: string;
      address?: string;
      siteName?: string;
      siteCode?: string;
      settings?: Partial<BusinessSettingsDto>;
    },
    actor: AuthenticatedUser
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required to update business settings.');
      err.status = 403;
      throw err;
    }

    const existing = await this.db
      .prepare('SELECT * FROM businesses WHERE id = ?')
      .bind(bizId)
      .first<BusinessRow>();
    if (!existing) {
      throw new Error(`Business not found: ${bizId}`);
    }

    const nextName =
      updates.name !== undefined ? updates.name.trim() : existing.name;
    if (!nextName || nextName.length < 2 || nextName.length > 100) {
      throw new Error('Business name must be between 2 and 100 characters.');
    }

    const prevSettings = this.parseBusinessSettings(existing.settings_json);
    const incomingSettings = updates.settings ? { ...updates.settings } : {};
    if ('logoDataUrl' in incomingSettings) {
      const sanitizedLogo = this.sanitizeBusinessLogoDataUrl(incomingSettings.logoDataUrl);
      if (sanitizedLogo !== undefined) {
        incomingSettings.logoDataUrl = sanitizedLogo;
      } else {
        delete incomingSettings.logoDataUrl;
      }
    }
    const nextSettings: BusinessSettingsDto = {
      ...prevSettings,
      ...incomingSettings,
      ...(updates.siteName !== undefined ? { siteName: updates.siteName.trim() } : {}),
      ...(updates.siteCode !== undefined ? { siteCode: updates.siteCode.trim().toUpperCase() } : {}),
    };

    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE businesses
         SET name = ?, industry = ?, abn = ?, contact_email = ?, contact_phone = ?, address = ?,
             settings_json = ?, updated_at = ?
         WHERE id = ?`
      )
      .bind(
        nextName,
        updates.industry !== undefined ? updates.industry.trim() || null : existing.industry || null,
        updates.abn !== undefined ? updates.abn.trim() || null : existing.abn || null,
        updates.contactEmail !== undefined ? updates.contactEmail.trim() || null : existing.contact_email || null,
        updates.contactPhone !== undefined ? updates.contactPhone.trim() || null : existing.contact_phone || null,
        updates.address !== undefined ? updates.address.trim() || null : existing.address || null,
        JSON.stringify(nextSettings),
        now,
        bizId
      )
      .run();

    return await this.getBusinessProfile(bizId);
  }

  async listBusinessInvites(businessId: string, actor: AuthenticatedUser) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required.');
      err.status = 403;
      throw err;
    }

    const res = await this.db
      .prepare(
        `SELECT i.*, u.employee_name as created_by_name
         FROM business_invites i
         LEFT JOIN users u ON i.created_by = u.id
         WHERE i.business_id = ?
         ORDER BY i.created_at DESC
         LIMIT 100`
      )
      .bind(bizId)
      .all<any>();

    const nowMs = Date.now();
    return (res.results || []).map((row) => {
      const expired =
        row.status === 'pending' && new Date(row.expires_at).getTime() < nowMs;
      return {
        id: row.id,
        businessId: row.business_id,
        inviteCode: row.code,
        code: row.code,
        role: this.normalizeMemberRole(row.role),
        employeeNameHint: row.employee_name_hint || null,
        createdBy: row.created_by || null,
        createdByName: row.created_by_name || null,
        acceptedBy: row.accepted_by || null,
        status: expired ? ('expired' as const) : (row.status as 'pending' | 'accepted' | 'revoked' | 'expired'),
        expiresAt: row.expires_at,
        createdAt: row.created_at,
      };
    });
  }

  async createBusinessInvite(
    businessId: string,
    input: {
      role?: BusinessMemberRole;
      employeeNameHint?: string;
      expiresInDays?: number;
      expiresInHours?: number;
    },
    actor: AuthenticatedUser
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required to invite employees.');
      err.status = 403;
      throw err;
    }

    const role = this.normalizeMemberRole(input.role || 'employee');
    if (role === 'business_owner' && actor.role !== 'business_owner' && actor.role !== 'super_admin') {
      const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can invite another Business Owner.');
      err.status = 403;
      throw err;
    }

    const expiryMs =
      input.expiresInHours !== undefined && Number(input.expiresInHours) > 0
        ? Math.max(1, Math.min(30 * 24, Math.floor(Number(input.expiresInHours)))) * 3600 * 1000
        : Math.max(1, Math.min(30, Math.floor(Number(input.expiresInDays) || 7))) * 24 * 3600 * 1000;
    const now = new Date().toISOString();
    const expiresAt = new Date(Date.now() + expiryMs).toISOString();
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let randomPart = '';
    for (let i = 0; i < 8; i++) {
      randomPart += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    const code = `${randomPart.slice(0, 4)}-${randomPart.slice(4)}`;
    const inviteId = `inv_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

    await this.db
      .prepare(
        `INSERT INTO business_invites (
          id, business_id, code, role, employee_name_hint, created_by, status, expires_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?)`
      )
      .bind(
        inviteId,
        bizId,
        code,
        role,
        (input.employeeNameHint || '').trim() || null,
        actor.id,
        expiresAt,
        now,
        now
      )
      .run();

    return {
      id: inviteId,
      businessId: bizId,
      inviteCode: code,
      code,
      role,
      employeeNameHint: (input.employeeNameHint || '').trim() || null,
      createdBy: actor.id,
      createdByName: actor.employeeName,
      acceptedBy: null,
      status: 'pending' as const,
      expiresAt,
      createdAt: now,
    };
  }

  async revokeBusinessInvite(businessId: string, inviteId: string, actor: AuthenticatedUser) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required.');
      err.status = 403;
      throw err;
    }

    const now = new Date().toISOString();
    await this.db
      .prepare(
        `UPDATE business_invites
         SET status = 'revoked', updated_at = ?
         WHERE id = ? AND business_id = ? AND status = 'pending'`
      )
      .bind(now, inviteId, bizId)
      .run();

    return { success: true, id: inviteId };
  }

  /**
   * Accept a business invite code:
   * - If `existingAccount` is true (or matching employeeCode + valid PIN is provided), links the existing account to the business.
   * - Otherwise creates a new employee account with the supplied credentials and links them to the business.
   */
  async acceptBusinessInvite(input: {
    inviteCode: string;
    employeeName?: string;
    employeeCode?: string;
    pin: string;
    existingAccount?: boolean;
    userAgent?: string;
    ipAddress?: string;
  }) {
    await this.ensureSchemaReady();

    const cleanCode = (input.inviteCode || '').trim().toUpperCase();
    const requestedEmpCode = (input.employeeCode || '').trim().toUpperCase();
    const empName = (input.employeeName || '').trim();
    const pin = (input.pin || '').trim();

    if (!cleanCode) throw new Error('Invite code is required.');
    if (input.existingAccount && !requestedEmpCode) {
      throw new Error('Your existing Employee ID is required.');
    }
    if (!/^\d{4}$/.test(pin)) throw new Error('Passcode must be exactly 4 numeric digits.');

    const invite = await this.db
      .prepare(
        `SELECT i.*, b.name as business_name, b.active as business_active
         FROM business_invites i
         JOIN businesses b ON i.business_id = b.id
         WHERE UPPER(TRIM(i.code)) = ?`
      )
      .bind(cleanCode)
      .first<any>();

    if (!invite || !invite.business_active) {
      throw new Error('Invite code is invalid or no longer available.');
    }
    if (invite.status !== 'pending') {
      throw new Error('This invite code has already been used or revoked.');
    }
    if (new Date(invite.expires_at).getTime() < Date.now()) {
      throw new Error('This invite code has expired. Please request a new invite from your Business Owner or Admin.');
    }

    const now = new Date().toISOString();
    const memberRole = this.normalizeMemberRole(invite.role);
    let userId = '';
    let finalName = empName;
    let finalEmpCode = '';
    let globalRole: UserRole = memberRole;
    let matchedExistingUser: UserRow | null = null;

    if (input.existingAccount) {
      // Multi-business employee: locate their globally unique account and RETAIN their existing Employee ID
      const existingUser = await this.db
        .prepare('SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ?')
        .bind(requestedEmpCode, PalletTrackDbService.SETUP_GUARD_ID)
        .first<UserRow>();

      if (!existingUser || !existingUser.active) {
        throw new Error(`No active account found with Employee ID "${requestedEmpCode}".`);
      }

      if (existingUser.locked_until && new Date(existingUser.locked_until).getTime() > Date.now()) {
        const remainingMinutes = Math.max(
          1,
          Math.ceil((new Date(existingUser.locked_until).getTime() - Date.now()) / 60000)
        );
        throw new Error(
          `Account locked due to failed attempts. Please try again in ${remainingMinutes} minute(s) or ask a supervisor or administrator to unlock your account.`
        );
      }

      const pinMatches = await verifyPin(pin, existingUser.pin_hash || '', existingUser.pin_salt || '');
      if (!pinMatches) {
        throw new Error('Invalid Employee ID or 4-digit passcode for your existing account.');
      }

      matchedExistingUser = existingUser;
      userId = existingUser.id;
      finalName = existingUser.employee_name;
      finalEmpCode = existingUser.employee_code;
      globalRole = this.normalizeRole(existingUser.role);
    } else {
      // New employee onboarding: automatically allocate the next globally unique sequential Employee ID (EMP-001, EMP-002, ...)
      if (!empName) {
        throw new Error('Full name is required to create your employee account.');
      }

      const { hash, salt } = await hashPin(pin);
      userId = `usr_${memberRole}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      finalEmpCode = await this.allocateNextEmployeeId(userId);

      await this.db
        .prepare(
          `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, last_login_at, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?, 'INVITE', ?, ?)`
        )
        .bind(userId, empName, finalEmpCode, hash, salt, memberRole, now, invite.business_id, now, now)
        .run();
    }

    const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    await this.db.batch([
      this.db
        .prepare(
          `INSERT INTO business_memberships (
            id, business_id, user_id, role, active, invited_by, joined_at, updated_at
          ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)
          ON CONFLICT(business_id, user_id) DO UPDATE SET
            role = excluded.role,
            active = 1,
            updated_at = excluded.updated_at`
        )
        .bind(membershipId, invite.business_id, userId, memberRole, invite.created_by || 'INVITE', now, now),
      this.db
        .prepare(
          `UPDATE business_invites
           SET status = 'accepted', accepted_by = ?, updated_at = ?
           WHERE id = ?`
        )
        .bind(userId, now, invite.id),
    ]);

    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
    await this.db
      .prepare(
        `INSERT INTO sessions (
          id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(tokenHash, userId, invite.business_id, now, expiresAt, now, input.userAgent || null, input.ipAddress || null)
      .run();

    const businesses = await this.listUserBusinesses(userId, globalRole);
    const activeBiz = businesses.find((b) => b.id === invite.business_id);

    const user: AuthenticatedUser = {
      id: userId,
      employeeName: finalName,
      employeeCode: finalEmpCode,
      role: globalRole === 'super_admin' ? 'super_admin' : memberRole,
      globalRole,
      activeBusinessId: invite.business_id,
      activeBusinessName: activeBiz?.name || invite.business_name,
      businesses,
      active: true,
      lastLoginAt: now,
      createdAt: matchedExistingUser?.created_at || now,
    };

    return {
      user,
      token,
      expiresAt,
      activeBusiness: activeBiz || null,
      requiresBusinessSelection: false,
    };
  }

  /**
   * Check if a Super Admin or Admin exists in the system (first-time setup check)
   */
  async getProvisionStatus() {
    await this.ensureSchemaReady();

    const superAdminRes = await this.db
      .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1")
      .first<{ count: number }>();

    const adminRes = await this.db
      .prepare("SELECT COUNT(*) as count FROM users WHERE role IN ('super_admin', 'business_owner', 'admin') AND active = 1")
      .first<{ count: number }>();

    const totalRes = await this.db
      .prepare('SELECT COUNT(*) as count FROM users WHERE pin_hash IS NOT NULL')
      .first<{ count: number }>();

    let superAdminCount = Number(superAdminRes?.count || 0);
    const adminCount = Number(adminRes?.count || 0);
    const totalCount = Number(totalRes?.count || 0);

    // If an earlier Phase 2 setup created a single 'admin' before 'super_admin' was introduced,
    // automatically promote the earliest active admin to 'super_admin' so the system always has a Super Admin.
    if (superAdminCount === 0 && adminCount > 0) {
      const firstAdmin = await this.db
        .prepare("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY created_at ASC LIMIT 1")
        .first<{ id: string }>();
      if (firstAdmin?.id) {
        await this.db
          .prepare("UPDATE users SET role = 'super_admin' WHERE id = ?")
          .bind(firstAdmin.id)
          .run();
        superAdminCount = 1;
      }
    }

    return {
      hasSuperAdmin: superAdminCount > 0,
      hasAdmin: superAdminCount > 0 || adminCount > 0,
      adminCount,
      totalUsers: totalCount,
    };
  }

  private static readonly SETUP_GUARD_ID = '__system_setup_guard__';
  private static readonly MAX_SETUP_ATTEMPTS = 5;
  private static readonly SETUP_LOCKOUT_MS = 15 * 60 * 1000; // 15 minutes

  async setupInitialAdmin(input: {
    employeeName: string;
    employeeCode: string;
    pin: string;
    setupSecret?: string;
    expectedSetupSecret?: string;
    userAgent?: string;
    ipAddress?: string;
  }) {
    const status = await this.getProvisionStatus();
    if (status.hasSuperAdmin || status.hasAdmin) {
      const err: any = new Error(
        'Initial Super Admin setup is permanently disabled. A Super Admin already exists.'
      );
      err.code = 'SETUP_ALREADY_COMPLETED';
      err.status = 403;
      throw err;
    }

    const requiredSecret = (input.expectedSetupSecret || '').trim();
    if (!requiredSecret) {
      const err: any = new Error(
        'Initial setup is unavailable: INITIAL_SETUP_SECRET is not configured on the server.'
      );
      err.code = 'SETUP_SECRET_NOT_CONFIGURED';
      err.status = 503;
      throw err;
    }

    const forbiddenDefaults = new Set([
      'changeme',
      'secret',
      'password',
      'admin',
      '123456789012',
    ]);
    if (
      requiredSecret.length < 12 ||
      /^pallettrack-setup-\d+$/i.test(requiredSecret) ||
      forbiddenDefaults.has(requiredSecret.toLowerCase())
    ) {
      const err: any = new Error(
        'Initial setup is unavailable: Server INITIAL_SETUP_SECRET does not meet minimum security requirements (must be at least 12 characters and not a default placeholder).'
      );
      err.code = 'SETUP_SECRET_WEAK';
      err.status = 503;
      throw err;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const guardRow = await this.db
      .prepare('SELECT failed_login_attempts, locked_until FROM users WHERE id = ?')
      .bind(PalletTrackDbService.SETUP_GUARD_ID)
      .first<{ failed_login_attempts: number; locked_until: string | null }>();

    if (guardRow?.locked_until) {
      const lockExpiresMs = new Date(guardRow.locked_until).getTime();
      if (lockExpiresMs > nowMs) {
        const remainingMinutes = Math.max(1, Math.ceil((lockExpiresMs - nowMs) / 60000));
        const err: any = new Error(
          `Too many failed setup attempts. Initial provisioning is temporarily locked for ${remainingMinutes} minute(s).`
        );
        err.code = 'SETUP_RATE_LIMITED';
        err.status = 429;
        throw err;
      }
    }

    const providedSecret = (input.setupSecret || '').trim();
    const isSecretValid = await verifySetupSecretConstantTime(providedSecret, requiredSecret);

    if (!isSecretValid) {
      const prevFailures =
        guardRow?.locked_until && new Date(guardRow.locked_until).getTime() <= nowMs
          ? 0
          : Number(guardRow?.failed_login_attempts || 0);
      const nextFailures = prevFailures + 1;
      const newLockedUntil =
        nextFailures >= PalletTrackDbService.MAX_SETUP_ATTEMPTS
          ? new Date(nowMs + PalletTrackDbService.SETUP_LOCKOUT_MS).toISOString()
          : null;

      await this.db
        .prepare(
          `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, created_by, created_at, updated_at
          ) VALUES (?, 'System Setup Rate Limit Guard', NULL, NULL, NULL, 'employee', 0, ?, ?, 'SYSTEM', ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            failed_login_attempts = excluded.failed_login_attempts,
            locked_until = excluded.locked_until,
            updated_at = excluded.updated_at`
        )
        .bind(PalletTrackDbService.SETUP_GUARD_ID, nextFailures, newLockedUntil, nowIso, nowIso)
        .run();

      if (newLockedUntil) {
        const err: any = new Error(
          'Too many failed setup attempts. Initial provisioning is locked for 15 minutes.'
        );
        err.code = 'SETUP_RATE_LIMITED';
        err.status = 429;
        throw err;
      }

      const err: any = new Error('Invalid one-time setup secret key.');
      err.code = 'INVALID_SETUP_SECRET';
      err.status = 403;
      throw err;
    }

    const name = (input.employeeName || '').trim();
    const code = (input.employeeCode || '').trim().toUpperCase();
    const pin = (input.pin || '').trim();

    if (!name) throw new Error('Super Admin name is required');
    if (!code) throw new Error('Employee identifier is required');
    if (!/^\d{4}$/.test(pin)) throw new Error('PIN must be exactly 4 numeric digits');

    const { hash, salt } = await hashPin(pin);
    const now = new Date().toISOString();
    const userId = `usr_super_admin_${Date.now()}`;

    await this.db
      .prepare('DELETE FROM users WHERE id = ?')
      .bind(PalletTrackDbService.SETUP_GUARD_ID)
      .run();

    await this.db
      .prepare(
        `INSERT INTO users (
          id, employee_name, employee_code, pin_hash, pin_salt, role, active,
          failed_login_attempts, locked_until, last_login_at, created_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(userId, name, code, hash, salt, 'super_admin', 1, 0, null, now, 'INITIAL_SETUP', now, now)
      .run();

    await this.recordAllocatedEmployeeId(code, userId);

    const businesses = await this.listUserBusinesses(userId, 'super_admin');
    const initialBusiness = businesses[0] || null;

    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

    await this.db
      .prepare(
        `INSERT INTO sessions (
          id, user_id, active_business_id, created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tokenHash,
        userId,
        initialBusiness?.id || null,
        now,
        expiresAt,
        now,
        input.userAgent || null,
        input.ipAddress || null
      )
      .run();

    return {
      user: {
        id: userId,
        employeeName: name,
        employeeCode: code,
        role: 'super_admin' as UserRole,
        globalRole: 'super_admin' as UserRole,
        activeBusinessId: initialBusiness?.id || null,
        activeBusinessName: initialBusiness?.name || null,
        businesses,
        active: true,
        lastLoginAt: now,
        createdBy: 'INITIAL_SETUP',
        createdAt: now,
      },
      token,
      expiresAt,
      requiresBusinessSelection: false,
    };
  }

  /**
   * Authenticate employee via 4-digit PIN.
   * - Supports multi-business memberships:
   *   - 1 business -> opens automatically
   *   - >1 businesses -> returns `requiresBusinessSelection: true` so the user selects their workspace
   * - Preserves Super Admin login (typing name or employee ID)
   * - Enforces 5-attempt rate-limiting lockout (15 minutes)
   */
  async loginWithPin(
    employeeCode: string,
    pin: string,
    userAgent?: string,
    ipAddress?: string,
    preferredBusinessId?: string | null
  ) {
    await this.ensureSchemaReady();

    const rawIdentifier = (employeeCode || '').trim();
    const upperIdentifier = rawIdentifier.toUpperCase();
    const lowerIdentifier = rawIdentifier.toLowerCase();
    const cleanPin = (pin || '').trim();
    const cleanPrefBusinessId = (preferredBusinessId || '').trim();

    if (!rawIdentifier || !/^\d{4}$/.test(cleanPin)) {
      throw new Error('Invalid Employee ID or passcode');
    }

    // 1. Query ALL accounts matching this Employee ID (case-insensitive, trimmed)
    const codeMatchesRes = await this.db
      .prepare('SELECT * FROM users WHERE UPPER(TRIM(employee_code)) = ? AND id != ?')
      .bind(upperIdentifier, PalletTrackDbService.SETUP_GUARD_ID)
      .all<UserRow>();

    let candidates: UserRow[] = codeMatchesRes.results || [];

    // 1b. Normalized Employee ID fallback (handles super01 / super 01 / SUPER_01 -> SUPER-01)
    if (candidates.length === 0) {
      const compactIdentifier = upperIdentifier.replace(/[\s_-]+/g, '');
      if (compactIdentifier.length >= 2) {
        const compactMatchesRes = await this.db
          .prepare(
            "SELECT * FROM users WHERE REPLACE(REPLACE(REPLACE(UPPER(TRIM(employee_code)), '-', ''), ' ', ''), '_', '') = ? AND id != ?"
          )
          .bind(compactIdentifier, PalletTrackDbService.SETUP_GUARD_ID)
          .all<UserRow>();
        candidates = compactMatchesRes.results || [];
      }
    }

    // 2. Backward-compatible fallback: exact case-insensitive match by employee_name
    if (candidates.length === 0) {
      const nameMatchesRes = await this.db
        .prepare(
          'SELECT * FROM users WHERE LOWER(TRIM(employee_name)) = ? AND pin_hash IS NOT NULL AND id != ?'
        )
        .bind(lowerIdentifier, PalletTrackDbService.SETUP_GUARD_ID)
        .all<UserRow>();
      candidates = nameMatchesRes.results || [];
    }

    if (candidates.length === 0) {
      await hashPin('0000', '00'.repeat(16));
      throw new Error('Invalid Employee ID or passcode');
    }

    const activeCandidates = candidates.filter((u) => Boolean(u.active));
    if (activeCandidates.length === 0) {
      throw new Error('This account has been deactivated. Please contact an administrator.');
    }

    const now = new Date().toISOString();
    const nowMs = Date.now();
    const lockedCandidates: UserRow[] = [];
    const verifiedCandidates: UserRow[] = [];
    const failedCandidates: UserRow[] = [];

    for (const candidate of activeCandidates) {
      // Check lockout status
      if (candidate.locked_until) {
        const lockTime = new Date(candidate.locked_until).getTime();
        if (lockTime > nowMs) {
          lockedCandidates.push(candidate);
          continue;
        } else {
          await this.db
            .prepare('UPDATE users SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?')
            .bind(candidate.id)
            .run();
          candidate.failed_login_attempts = 0;
          candidate.locked_until = null;
        }
      }

      const isValid = await verifyPin(cleanPin, candidate.pin_hash || '', candidate.pin_salt || '');
      if (isValid) {
        verifiedCandidates.push(candidate);
      } else {
        failedCandidates.push(candidate);
      }
    }

    if (verifiedCandidates.length === 0) {
      if (failedCandidates.length === 0 && lockedCandidates.length > 0) {
        const earliestLock = Math.min(
          ...lockedCandidates.map((u) => new Date(u.locked_until!).getTime())
        );
        const remainingMinutes = Math.max(1, Math.ceil((earliestLock - nowMs) / 60000));
        throw new Error(
          `Account locked due to 5 failed attempts. Please try again in ${remainingMinutes} minute(s) or ask a supervisor or administrator to unlock your account.`
        );
      }

      let anyLockedNow = false;
      for (const failed of failedCandidates) {
        const newAttempts = (failed.failed_login_attempts || 0) + 1;
        let lockedUntil: string | null = null;
        if (newAttempts >= 5) {
          lockedUntil = new Date(nowMs + 15 * 60 * 1000).toISOString();
          anyLockedNow = true;
        }
        await this.db
          .prepare(
            'UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = ? WHERE id = ?'
          )
          .bind(newAttempts, lockedUntil, now, failed.id)
          .run();
      }

      if (anyLockedNow) {
        throw new Error(
          'Account locked due to 5 consecutive failed attempts. Please try again in 15 minutes or ask a supervisor or administrator to unlock your account.'
        );
      }

      throw new Error('Invalid Employee ID or passcode');
    }

    // Collect ONLY authorised businesses across the verified candidate account(s)
    const businessAccessMap = new Map<
      string,
      { summary: BusinessSummaryDto; user: UserRow; globalRole: UserRole }
    >();
    let verifiedSuperAdmin: UserRow | null = null;

    for (const verified of verifiedCandidates) {
      const gRole = this.normalizeRole(verified.role);
      if (gRole === 'super_admin' && !verifiedSuperAdmin) {
        verifiedSuperAdmin = verified;
      }
      const candBusinesses = await this.listUserBusinesses(verified.id, gRole);
      for (const biz of candBusinesses) {
        const existingEntry = businessAccessMap.get(biz.id);
        if (!existingEntry || gRole === 'super_admin') {
          businessAccessMap.set(biz.id, {
            summary: biz,
            user: verified,
            globalRole: gRole,
          });
        }
      }
    }

    let businesses: BusinessSummaryDto[] = Array.from(businessAccessMap.values()).map(
      (entry) => entry.summary
    );

    if (!verifiedSuperAdmin && businesses.length === 0) {
      throw new Error(
        'Your account is not currently assigned to an active business workspace. Please contact your Business Owner or Administrator.'
      );
    }

    // If the user has a remembered last selected business that is still authorised, pin it first in the list
    if (cleanPrefBusinessId && businesses.length > 1) {
      const prefIdx = businesses.findIndex((b) => b.id === cleanPrefBusinessId);
      if (prefIdx > 0) {
        const [prefBiz] = businesses.splice(prefIdx, 1);
        businesses = [prefBiz, ...businesses];
      }
    }

    // Determine active business:
    // - Super Admin -> ALWAYS show the business selection dropdown menu upon sign-in (with unlimited access to all businesses)
    // - Regular user with 1 authorised business -> automatically select it and open dashboard
    // - Regular user with >1 authorised businesses -> show business selection displaying only authorised businesses
    let activeBusiness: BusinessSummaryDto | null = null;
    let requiresBusinessSelection = false;
    let sessionUser: UserRow = verifiedSuperAdmin || verifiedCandidates[0];
    let pendingBindingsJson: string | null = null;

    if (verifiedSuperAdmin) {
      sessionUser = verifiedSuperAdmin;
      requiresBusinessSelection = true;
      activeBusiness = null;
    } else if (businesses.length === 1) {
      activeBusiness = businesses[0];
      const matchedEntry = businessAccessMap.get(activeBusiness.id);
      if (matchedEntry) {
        sessionUser = matchedEntry.user;
      }
    } else if (businesses.length > 1) {
      requiresBusinessSelection = true;
      activeBusiness = null;

      // If multiple distinct user rows across different businesses verified with the same Employee ID + passcode,
      // store the exact verified (businessId -> userId) bindings on the session until the user picks their workspace.
      const distinctUserIds = new Set(
        Array.from(businessAccessMap.values()).map((entry) => entry.user.id)
      );
      if (distinctUserIds.size > 1) {
        const bindings: Record<string, string> = {};
        for (const [bizId, entry] of businessAccessMap.entries()) {
          bindings[bizId] = entry.user.id;
        }
        pendingBindingsJson = JSON.stringify(bindings);
      }

      const preferredEntry = cleanPrefBusinessId
        ? businessAccessMap.get(cleanPrefBusinessId)
        : undefined;
      if (preferredEntry) {
        sessionUser = preferredEntry.user;
      }
    }

    const globalRole = this.normalizeRole(sessionUser.role);
    const effectiveRole: UserRole =
      globalRole === 'super_admin'
        ? 'super_admin'
        : activeBusiness
        ? activeBusiness.role
        : globalRole;

    // Reset failed attempts & update last login ONLY on verified candidate account(s)
    for (const verified of verifiedCandidates) {
      await this.db
        .prepare(
          'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, last_login_at = ?, updated_at = ? WHERE id = ?'
        )
        .bind(now, now, verified.id)
        .run();
    }

    const token = generateSessionToken();
    const tokenHash = await hashSessionToken(token);
    const expiresAt = new Date(Date.now() + 8 * 3600 * 1000).toISOString();

    await this.db
      .prepare(
        `INSERT INTO sessions (
          id, user_id, active_business_id, pending_account_bindings_json,
          created_at, expires_at, last_activity_at, user_agent, ip_address
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        tokenHash,
        sessionUser.id,
        activeBusiness?.id || null,
        pendingBindingsJson,
        now,
        expiresAt,
        now,
        userAgent || null,
        ipAddress || null
      )
      .run();

    const isFirstLoginWithDefaultPin =
      Boolean(sessionUser.must_change_pin) ||
      (cleanPin === '0000' && !sessionUser.last_login_at);

    if (isFirstLoginWithDefaultPin && !sessionUser.must_change_pin) {
      await this.db
        .prepare('UPDATE users SET must_change_pin = 1, updated_at = ? WHERE id = ?')
        .bind(now, sessionUser.id)
        .run();
    }

    const authenticatedUser: AuthenticatedUser = {
      id: sessionUser.id,
      employeeName: sessionUser.employee_name,
      employeeCode: sessionUser.employee_code,
      role: effectiveRole,
      globalRole,
      activeBusinessId: activeBusiness?.id || null,
      activeBusinessName: activeBusiness?.name || null,
      businesses,
      active: Boolean(sessionUser.active),
      lastLoginAt: now,
      mustChangePin: isFirstLoginWithDefaultPin,
      createdAt: sessionUser.created_at,
    };

    return {
      user: authenticatedUser,
      token,
      expiresAt,
      activeBusiness,
      businesses,
      requiresBusinessSelection,
    };
  }

  /**
   * Validate session token from Cookie or Bearer header.
   * Hydrates the user's active business and per-business effective role.
   */
  async validateSession(token: string): Promise<AuthenticatedUser | null> {
    if (!token || typeof token !== 'string') return null;

    await this.ensureSchemaReady();

    const tokenHash = await hashSessionToken(token);
    const row = await this.db
      .prepare(
        `SELECT s.id as session_id, s.active_business_id, s.pending_account_bindings_json,
                s.expires_at, s.last_activity_at,
                u.id as user_id, u.employee_name, u.employee_code, u.role, u.active,
                u.locked_until, u.last_login_at, u.must_change_pin, u.created_at
         FROM sessions s
         JOIN users u ON s.user_id = u.id
         WHERE s.id = ?`
      )
      .bind(tokenHash)
      .first<any>();

    if (!row) return null;

    if (new Date(row.expires_at).getTime() < Date.now()) {
      await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(tokenHash).run();
      return null;
    }

    if (!row.active) {
      await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(tokenHash).run();
      return null;
    }

    const globalRole = this.normalizeRole(row.role);

    // If the session is awaiting business selection across distinct verified accounts sharing an Employee ID
    if (row.pending_account_bindings_json && !row.active_business_id) {
      let bindings: Record<string, string> = {};
      try {
        const parsed = JSON.parse(row.pending_account_bindings_json);
        if (parsed && typeof parsed === 'object') {
          bindings = parsed;
        }
      } catch {
        bindings = {};
      }

      const pendingBusinesses: BusinessSummaryDto[] = [];
      const seenBiz = new Set<string>();
      for (const [bizId, boundUserId] of Object.entries(bindings)) {
        if (!bizId || !boundUserId || seenBiz.has(bizId)) continue;
        const boundUser = await this.db
          .prepare('SELECT id, role, active FROM users WHERE id = ?')
          .bind(boundUserId)
          .first<{ id: string; role: string; active: number }>();
        if (!boundUser || !boundUser.active) continue;
        const boundList = await this.listUserBusinesses(
          boundUser.id,
          this.normalizeRole(boundUser.role)
        );
        const match = boundList.find((b) => b.id === bizId && b.active);
        if (match) {
          seenBiz.add(bizId);
          pendingBusinesses.push(match);
        }
      }

      if (pendingBusinesses.length === 0) {
        await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(tokenHash).run();
        return null;
      }

      const now = new Date().toISOString();
      await this.db
        .prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?')
        .bind(now, tokenHash)
        .run();

      return {
        id: row.user_id,
        employeeName: row.employee_name,
        employeeCode: row.employee_code,
        role: globalRole,
        globalRole,
        activeBusinessId: null,
        activeBusinessName: null,
        businesses: pendingBusinesses,
        active: Boolean(row.active),
        lastLoginAt: row.last_login_at,
        createdAt: row.created_at,
      };
    }

    const businesses = await this.listUserBusinesses(row.user_id, globalRole);

    if (globalRole !== 'super_admin' && businesses.length === 0) {
      await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(tokenHash).run();
      return null;
    }

    let activeBiz = businesses.find((b) => b.id === row.active_business_id) || null;
    if (!activeBiz && globalRole !== 'super_admin' && businesses.length === 1) {
      activeBiz = businesses[0];
      await this.db
        .prepare('UPDATE sessions SET active_business_id = ? WHERE id = ?')
        .bind(activeBiz.id, tokenHash)
        .run();
    } else if (!activeBiz && row.active_business_id) {
      // Membership was revoked or business disabled: clear active_business_id
      await this.db
        .prepare('UPDATE sessions SET active_business_id = NULL WHERE id = ?')
        .bind(tokenHash)
        .run();
    }

    const effectiveRole: UserRole =
      globalRole === 'super_admin'
        ? 'super_admin'
        : activeBiz
        ? activeBiz.role
        : globalRole;

    const now = new Date().toISOString();
    await this.db
      .prepare('UPDATE sessions SET last_activity_at = ? WHERE id = ?')
      .bind(now, tokenHash)
      .run();

    return {
      id: row.user_id,
      employeeName: row.employee_name,
      employeeCode: row.employee_code,
      role: effectiveRole,
      globalRole,
      activeBusinessId: activeBiz?.id || null,
      activeBusinessName: activeBiz?.name || null,
      businesses,
      active: Boolean(row.active),
      lastLoginAt: row.last_login_at,
      mustChangePin: Boolean(row.must_change_pin),
      createdAt: row.created_at,
    };
  }

  /**
   * Allow an authenticated user to change their own 4-digit passcode.
   * - During first sign-in with default passcode '0000' (must_change_pin = 1), allows setting a new personal passcode directly.
   * - During normal in-app usage (Settings), verifies the user's current 4-digit passcode before updating.
   */
  async changeOwnPin(
    actor: AuthenticatedUser,
    input: {
      currentPin?: string;
      newPin: string;
      isFirstLoginSetup?: boolean;
    },
    currentSessionToken?: string
  ): Promise<{ success: boolean; mustChangePin: boolean; message: string }> {
    await this.ensureSchemaReady();

    const newPin = (input.newPin || '').trim();
    const currentPin = (input.currentPin || '').trim();

    if (!/^\d{4}$/.test(newPin)) {
      const err: any = new Error('New passcode must be exactly 4 numeric digits.');
      err.status = 400;
      throw err;
    }

    if (newPin === '0000') {
      const err: any = new Error('Please choose a personal 4-digit passcode other than the default 0000.');
      err.status = 400;
      throw err;
    }

    const userRow = await this.db
      .prepare(
        'SELECT id, employee_code, pin_hash, pin_salt, active, must_change_pin FROM users WHERE id = ?'
      )
      .bind(actor.id)
      .first<{
        id: string;
        employee_code: string;
        pin_hash: string | null;
        pin_salt: string | null;
        active: number;
        must_change_pin?: number;
      }>();

    if (!userRow || !userRow.active) {
      const err: any = new Error('User account is not active.');
      err.status = 403;
      throw err;
    }

    const isDefaultFirstLogin =
      Boolean(userRow.must_change_pin) && Boolean(input.isFirstLoginSetup);

    if (isDefaultFirstLogin) {
      // Confirm the stored credential is still the default '0000' (or verify currentPin if supplied)
      const checkPin = currentPin || '0000';
      if (userRow.pin_hash && userRow.pin_salt) {
        const matches = await verifyPin(checkPin, userRow.pin_hash, userRow.pin_salt);
        if (!matches) {
          const err: any = new Error('Current passcode verification failed.');
          err.status = 401;
          throw err;
        }
      }
    } else {
      if (!/^\d{4}$/.test(currentPin)) {
        const err: any = new Error('Enter your current 4-digit passcode to make changes.');
        err.status = 400;
        throw err;
      }
      if (!userRow.pin_hash || !userRow.pin_salt) {
        const err: any = new Error('Passcode is not configured for this account.');
        err.status = 400;
        throw err;
      }
      const matchesCurrent = await verifyPin(currentPin, userRow.pin_hash, userRow.pin_salt);
      if (!matchesCurrent) {
        const err: any = new Error('Current 4-digit passcode is incorrect.');
        err.status = 401;
        throw err;
      }
      if (newPin === currentPin) {
        const err: any = new Error('New passcode must be different from your current passcode.');
        err.status = 400;
        throw err;
      }
    }

    const { hash, salt } = await hashPin(newPin);
    const now = new Date().toISOString();

    await this.db
      .prepare(
        `UPDATE users
         SET pin_hash = ?, pin_salt = ?, must_change_pin = 0,
             failed_login_attempts = 0, locked_until = NULL,
             created_by = CASE WHEN created_by IN ('SUPER_ADMIN_DEFAULT', 'INITIAL_SETUP') THEN 'USER_CUSTOMIZED' ELSE created_by END,
             updated_at = ?
         WHERE id = ?`
      )
      .bind(hash, salt, now, actor.id)
      .run();

    // Revoke any other sessions for this user while keeping their active session intact
    if (currentSessionToken) {
      const currentTokenHash = await hashSessionToken(currentSessionToken);
      await this.db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?')
        .bind(actor.id, currentTokenHash)
        .run();
    }

    return {
      success: true,
      mustChangePin: false,
      message: 'Your 4-digit passcode has been updated.',
    };
  }

  async revokeSession(token: string) {
    if (!token) return;
    await this.ensureSchemaReady();
    const tokenHash = await hashSessionToken(token);
    await this.db.prepare('DELETE FROM sessions WHERE id = ?').bind(tokenHash).run();
  }

  /**
   * List employees belonging to `businessId` with per-business scan activity stats.
   * Super Admins are only included when requested by a Super Admin.
   */
  async listUsers(businessId: string, actor?: AuthenticatedUser) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);
    const includeSuperAdmins = actor?.globalRole === 'super_admin';

    const membersRes = await this.db
      .prepare(
        `SELECT u.id, u.employee_name, u.employee_code, bm.role as member_role, u.role as global_role,
                bm.active as member_active, u.active as user_active,
                u.failed_login_attempts, u.locked_until, u.last_login_at,
                u.created_by, u.created_at, u.updated_at,
                COUNT(s.id) as total_scans,
                MAX(s.timestamp) as last_scan_at
         FROM business_memberships bm
         JOIN users u ON bm.user_id = u.id
         LEFT JOIN scan_events s ON u.id = s.user_id AND s.business_id = ?
         WHERE bm.business_id = ?
           AND u.id != ?
         GROUP BY u.id
         ORDER BY
           CASE bm.role
             WHEN 'business_owner' THEN 1
             WHEN 'admin' THEN 2
             WHEN 'supervisor' THEN 3
             ELSE 4
           END ASC,
           u.employee_name ASC`
      )
      .bind(bizId, bizId, PalletTrackDbService.SETUP_GUARD_ID)
      .all<any>();

    const list = (membersRes.results || []).map((u) => {
      const lockedUntil = u.locked_until || null;
      const isLocked = Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now());
      return {
        id: u.id,
        employeeName: u.employee_name,
        employeeCode: u.employee_code || u.id,
        role: this.normalizeMemberRole(u.member_role) as UserRole,
        globalRole: this.normalizeRole(u.global_role),
        active: Boolean(u.member_active) && Boolean(u.user_active),
        failedLoginAttempts: Number(u.failed_login_attempts) || 0,
        lockedUntil: isLocked ? lockedUntil : null,
        lastLoginAt: u.last_login_at || null,
        createdBy: u.created_by || null,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
        totalScans: Number(u.total_scans) || 0,
        lastScanAt: u.last_scan_at || null,
      };
    });

    if (includeSuperAdmins) {
      const superRes = await this.db
        .prepare(
          `SELECT u.id, u.employee_name, u.employee_code, u.role, u.active,
                  u.failed_login_attempts, u.locked_until, u.last_login_at,
                  u.created_by, u.created_at, u.updated_at,
                  COUNT(s.id) as total_scans,
                  MAX(s.timestamp) as last_scan_at
           FROM users u
           LEFT JOIN scan_events s ON u.id = s.user_id AND s.business_id = ?
           WHERE LOWER(COALESCE(u.role, '')) = 'super_admin'
             AND u.id != ?
           GROUP BY u.id
           ORDER BY u.employee_name ASC`
        )
        .bind(bizId, PalletTrackDbService.SETUP_GUARD_ID)
        .all<any>();

      const seenIds = new Set(list.map((x) => x.id));
      for (const u of superRes.results || []) {
        if (seenIds.has(u.id)) continue;
        const lockedUntil = u.locked_until || null;
        const isLocked = Boolean(lockedUntil && new Date(lockedUntil).getTime() > Date.now());
        list.unshift({
          id: u.id,
          employeeName: u.employee_name,
          employeeCode: u.employee_code || u.id,
          role: 'super_admin' as UserRole,
          globalRole: 'super_admin' as UserRole,
          active: Boolean(u.active),
          failedLoginAttempts: Number(u.failed_login_attempts) || 0,
          lockedUntil: isLocked ? lockedUntil : null,
          lastLoginAt: u.last_login_at || null,
          createdBy: u.created_by || null,
          createdAt: u.created_at,
          updatedAt: u.updated_at,
          totalScans: Number(u.total_scans) || 0,
          lastScanAt: u.last_scan_at || null,
        });
      }
    }

    return list;
  }

  /**
   * Public login dropdown directory scoped strictly to a single business.
   * Returns ONLY active, provisioned non-super_admin members of that business.
   */
  async listLoginDirectory(businessId?: string | null): Promise<{
    businessId: string | null;
    businessName: string | null;
    users: Array<{
      id: string;
      employeeName: string;
      employeeCode: string;
    }>;
  }> {
    await this.ensureSchemaReady();

    let targetBusinessId = (businessId || '').trim();
    if (!targetBusinessId) {
      // Fallback to default business if it exists
      const defaultBiz = await this.db
        .prepare('SELECT id FROM businesses WHERE id = ? AND active = 1')
        .bind(PalletTrackDbService.DEFAULT_BUSINESS_ID)
        .first<{ id: string }>();
      if (defaultBiz?.id) {
        targetBusinessId = defaultBiz.id;
      }
    }

    if (!targetBusinessId) {
      return { businessId: null, businessName: null, users: [] };
    }

    const biz = await this.db
      .prepare('SELECT id, name FROM businesses WHERE (id = ? OR LOWER(slug) = LOWER(?)) AND active = 1')
      .bind(targetBusinessId, targetBusinessId)
      .first<{ id: string; name: string }>();

    if (!biz) {
      return { businessId: null, businessName: null, users: [] };
    }

    const res = await this.db
      .prepare(
        `SELECT u.id, u.employee_name, u.employee_code
         FROM business_memberships bm
         JOIN users u ON bm.user_id = u.id
         WHERE bm.business_id = ?
           AND bm.active = 1
           AND u.active = 1
           AND u.pin_hash IS NOT NULL
           AND u.employee_code IS NOT NULL
           AND TRIM(u.employee_code) != ''
           AND u.id != ?
           AND LOWER(COALESCE(u.role, 'employee')) != 'super_admin'
         ORDER BY u.employee_name COLLATE NOCASE ASC, u.employee_code ASC`
      )
      .bind(biz.id, PalletTrackDbService.SETUP_GUARD_ID)
      .all<{ id: string; employee_name: string; employee_code: string }>();

    return {
      businessId: biz.id,
      businessName: biz.name,
      users: (res.results || [])
        .filter((row) => Boolean(row.employee_name && row.employee_code))
        .map((row) => ({
          id: row.id,
          employeeName: String(row.employee_name).trim(),
          employeeCode: String(row.employee_code).trim().toUpperCase(),
        })),
    };
  }

  /**
   * Create a new employee account inside `businessId` (or Super Admin globally).
   * Enforces 5-tier RBAC hierarchy:
   * - Only Super Admin can create a Super Admin.
   * - Only Super Admin or Business Owner can assign `business_owner`.
   * - Admin can create Admin, Supervisor, and Employee within their business.
   */
  async createUser(
    input: {
      employeeName: string;
      employeeCode?: string;
      role: UserRole;
      pin: string;
    },
    actor: AuthenticatedUser,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    const name = (input.employeeName || '').trim();
    const pin = (input.pin || '').trim();
    const role = this.normalizeRole(input.role || 'employee');

    if (!name) throw new Error('Employee name is required');
    if (!['super_admin', 'business_owner', 'admin', 'supervisor', 'employee'].includes(role)) {
      throw new Error('Invalid role specified.');
    }
    if (!/^\d{4}$/.test(pin)) {
      throw new Error('Passcode must be exactly 4 numeric digits');
    }

    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required to create user accounts.');
      err.status = 403;
      throw err;
    }

    if (role === 'super_admin' && actor.globalRole !== 'super_admin') {
      const err: any = new Error('Forbidden: Only a Super Admin can create a Super Admin account.');
      err.status = 403;
      throw err;
    }

    if (role === 'business_owner' && actor.role !== 'business_owner' && actor.globalRole !== 'super_admin') {
      const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can assign the Business Owner role.');
      err.status = 403;
      throw err;
    }

    const { hash, salt } = await hashPin(pin);
    const now = new Date().toISOString();
    const userId = `usr_${role}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const createdBy = `${actor.employeeName} (${actor.employeeCode})`;
    const assignedBusinessId = role === 'super_admin' ? null : bizId;

    const manualCodeRaw = (input.employeeCode || '').trim();
    const isManualAssignment = manualCodeRaw.length > 0;
    const code = isManualAssignment
      ? (await this.reserveManualEmployeeId(manualCodeRaw, bizId, userId)).code
      : await this.allocateNextEmployeeId(userId);

    const mustChangePinFlag = pin === '0000' ? 1 : 0;

    const stmts: any[] = [
      this.db
        .prepare(
          `INSERT INTO users (
            id, employee_name, employee_code, pin_hash, pin_salt, role, active,
            failed_login_attempts, locked_until, must_change_pin, business_id, created_by, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, 1, 0, NULL, ?, ?, ?, ?, ?)`
        )
        .bind(userId, name, code, hash, salt, role, mustChangePinFlag, assignedBusinessId, createdBy, now, now),
    ];

    if (role !== 'super_admin') {
      const membershipId = `mem_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      stmts.push(
        this.db
          .prepare(
            `INSERT INTO business_memberships (
              id, business_id, user_id, role, active, invited_by, joined_at, updated_at
            ) VALUES (?, ?, ?, ?, 1, ?, ?, ?)`
          )
          .bind(membershipId, bizId, userId, role, actor.id, now, now)
      );
    }

    try {
      await this.db.batch(stmts);
    } catch (err: any) {
      if (isManualAssignment) {
        await this.db
          .prepare('DELETE FROM allocated_employee_ids WHERE employee_code = ? AND user_id = ?')
          .bind(code, userId)
          .run()
          .catch(() => {});
      }
      const msg = String(err?.message || '');
      if (/UNIQUE|constraint/i.test(msg)) {
        const conflictErr: any = new Error(
          `Flagged: Employee ID "${code}" already exists in another business or account and is not allowed.`
        );
        conflictErr.status = 409;
        conflictErr.code = 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS';
        throw conflictErr;
      }
      throw err;
    }

    return {
      id: userId,
      employeeName: name,
      employeeCode: code,
      role,
      active: true,
      createdBy,
      createdAt: now,
      updatedAt: now,
    };
  }

  /**
   * Update an employee within `businessId`.
   * Strictly verifies the target user belongs to `businessId` (unless Super Admin acting on Super Admin).
   */
  async updateUser(
    userId: string,
    updates: {
      employeeName?: string;
      employeeCode?: string;
      role?: UserRole;
      active?: boolean;
    },
    actor: AuthenticatedUser,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required.');
      err.status = 403;
      throw err;
    }

    const existing = await this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(userId)
      .first<UserRow>();

    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }

    const targetGlobalRole = this.normalizeRole(existing.role);
    const membership = await this.db
      .prepare('SELECT * FROM business_memberships WHERE business_id = ? AND user_id = ?')
      .bind(bizId, userId)
      .first<BusinessMembershipRow>();

    if (targetGlobalRole !== 'super_admin' && !membership) {
      const err: any = new Error('User not found in this business.');
      err.status = 404;
      throw err;
    }

    const currentEffectiveRole: UserRole =
      targetGlobalRole === 'super_admin'
        ? 'super_admin'
        : this.normalizeMemberRole(membership?.role);

    const requestedRole =
      updates.role !== undefined ? this.normalizeRole(updates.role) : currentEffectiveRole;

    if (currentEffectiveRole === 'super_admin' && actor.globalRole !== 'super_admin') {
      const err: any = new Error('Forbidden: Cannot modify, deactivate, or downgrade a Super Admin account.');
      err.status = 403;
      throw err;
    }

    if (requestedRole === 'super_admin' && actor.globalRole !== 'super_admin') {
      const err: any = new Error('Forbidden: Only a Super Admin can assign the Super Admin role.');
      err.status = 403;
      throw err;
    }

    if (
      (currentEffectiveRole === 'business_owner' || requestedRole === 'business_owner') &&
      actor.role !== 'business_owner' &&
      actor.globalRole !== 'super_admin'
    ) {
      const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can modify Business Owner roles.');
      err.status = 403;
      throw err;
    }

    // Prevent deactivating or demoting the last active Super Admin
    if (
      currentEffectiveRole === 'super_admin' &&
      (updates.active === false || requestedRole !== 'super_admin')
    ) {
      const otherSuperAdmins = await this.db
        .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1 AND id != ?")
        .bind(userId)
        .first<{ count: number }>();
      if ((otherSuperAdmins?.count || 0) <= 0) {
        throw new Error('Cannot deactivate or downgrade the primary active Super Admin account.');
      }
    }

    // Prevent removing the last active Business Owner in this business
    if (
      currentEffectiveRole === 'business_owner' &&
      (updates.active === false || requestedRole !== 'business_owner')
    ) {
      const otherOwners = await this.db
        .prepare(
          "SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND role = 'business_owner' AND active = 1 AND user_id != ?"
        )
        .bind(bizId, userId)
        .first<{ count: number }>();
      if ((otherOwners?.count || 0) <= 0) {
        throw new Error('Cannot deactivate or downgrade the sole Business Owner of this business.');
      }
    }

    const otherMembershipsRes =
      targetGlobalRole === 'super_admin'
        ? { count: 0 }
        : await this.db
            .prepare('SELECT COUNT(*) as count FROM business_memberships WHERE user_id = ? AND business_id != ?')
            .bind(userId, bizId)
            .first<{ count: number }>();
    const belongsToOtherBusinesses = Number(otherMembershipsRes?.count || 0) > 0;

    // Allow manual Employee ID updates only when globally unique across all businesses & never-reuse ledger
    let newCode = existing.employee_code;
    let newlyReservedCode: string | null = null;
    if (updates.employeeCode !== undefined) {
      const requestedCode = updates.employeeCode.trim().toUpperCase();
      const currentCode = (existing.employee_code || '').trim().toUpperCase();
      if (requestedCode !== currentCode) {
        if (targetGlobalRole === 'super_admin') {
          const err: any = new Error(
            'The Super Admin Employee ID (SUPER-01) is system-reserved and cannot be modified.'
          );
          err.status = 403;
          err.code = 'EMPLOYEE_ID_RESERVED';
          throw err;
        }
        if (belongsToOtherBusinesses && actor.globalRole !== 'super_admin') {
          const err: any = new Error(
            'Cannot change Employee ID because this account also belongs to another business.'
          );
          err.status = 403;
          err.code = 'FORBIDDEN';
          throw err;
        }
        const reservation = await this.reserveManualEmployeeId(
          updates.employeeCode,
          bizId,
          userId,
          userId
        );
        newlyReservedCode = reservation.insertedAllocation ? reservation.code : null;
        newCode = reservation.code;
      }
    }

    const now = new Date().toISOString();
    const newName = updates.employeeName !== undefined ? updates.employeeName.trim() : existing.employee_name;
    const newActiveInt = updates.active !== undefined ? (updates.active ? 1 : 0) : (membership ? membership.active : existing.active);

    try {
      if (targetGlobalRole === 'super_admin') {
        await this.db
          .prepare(
            'UPDATE users SET employee_name = ?, employee_code = ?, role = ?, active = ?, updated_at = ? WHERE id = ?'
          )
          .bind(newName, newCode, requestedRole, newActiveInt, now, userId)
          .run();
        if (newActiveInt === 0) {
          await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
        }
      } else {
        const memberRole = this.normalizeMemberRole(requestedRole);

        await this.db
          .prepare(
            'UPDATE business_memberships SET role = ?, active = ?, updated_at = ? WHERE business_id = ? AND user_id = ?'
          )
          .bind(memberRole, newActiveInt, now, bizId, userId)
          .run();

        // Update user profile fields; only toggle global users.active if this is their sole business
        if (belongsToOtherBusinesses) {
          await this.db
            .prepare('UPDATE users SET employee_name = ?, employee_code = ?, updated_at = ? WHERE id = ?')
            .bind(newName, newCode, now, userId)
            .run();
        } else {
          await this.db
            .prepare(
              'UPDATE users SET employee_name = ?, employee_code = ?, role = ?, active = ?, updated_at = ? WHERE id = ?'
            )
            .bind(newName, newCode, memberRole, newActiveInt, now, userId)
            .run();
        }

        if (newActiveInt === 0) {
          await this.db
            .prepare('DELETE FROM sessions WHERE user_id = ? AND active_business_id = ?')
            .bind(userId, bizId)
            .run();
        }
      }
    } catch (err: any) {
      if (newlyReservedCode) {
        await this.db
          .prepare('DELETE FROM allocated_employee_ids WHERE employee_code = ? AND user_id = ?')
          .bind(newlyReservedCode, userId)
          .run()
          .catch(() => {});
      }
      const msg = String(err?.message || '');
      if (/UNIQUE|constraint/i.test(msg)) {
        const conflictErr: any = new Error(
          `Flagged: Employee ID "${newCode}" already exists in another business or account and is not allowed.`
        );
        conflictErr.status = 409;
        conflictErr.code = 'EMPLOYEE_ID_EXISTS_IN_OTHER_BUSINESS';
        throw conflictErr;
      }
      throw err;
    }

    return {
      id: userId,
      employeeName: newName,
      employeeCode: newCode,
      role: requestedRole,
      active: Boolean(newActiveInt),
      updatedAt: now,
    };
  }

  /**
   * Remove a current 15-minute PIN lockout for a user in this business.
   * Authorized roles: supervisor, admin, business_owner, super_admin.
   */
  async unlockUserAccount(
    userId: string,
    actor: AuthenticatedUser,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    if (!this.isSupervisorOrAdmin(actor.role)) {
      const err: any = new Error(
        'Forbidden: Supervisor or Administrator privileges are required to unlock a locked account.'
      );
      err.status = 403;
      throw err;
    }

    const existing = await this.db
      .prepare('SELECT id, employee_name, employee_code, role, failed_login_attempts, locked_until FROM users WHERE id = ?')
      .bind(userId)
      .first<any>();

    if (!existing) {
      const err: any = new Error(`User not found: ${userId}`);
      err.status = 404;
      throw err;
    }

    const targetGlobalRole = this.normalizeRole(existing.role);

    if (targetGlobalRole === 'super_admin') {
      if (actor.globalRole !== 'super_admin') {
        const err: any = new Error('Forbidden: Only a Super Admin can unlock a Super Admin account.');
        err.status = 403;
        throw err;
      }
    } else {
      // Strictly verify the target user belongs to the actor's active business
      const membership = await this.db
        .prepare('SELECT id FROM business_memberships WHERE business_id = ? AND user_id = ?')
        .bind(bizId, userId)
        .first<{ id: string }>();

      if (!membership) {
        const err: any = new Error('User not found in this business.');
        err.status = 404;
        throw err;
      }
    }

    const now = new Date().toISOString();
    await this.db
      .prepare(
        'UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = ? WHERE id = ?'
      )
      .bind(now, userId)
      .run();

    return {
      success: true,
      userId,
      employeeName: existing.employee_name,
      employeeCode: existing.employee_code,
      message: `Lockout removed for ${existing.employee_name}. They can now sign in immediately.`,
    };
  }

  /**
   * Manually lock a user's account inside `businessId` (Business Owner, Admin, Super Admin)
   * and immediately revoke their active sessions in this business.
   */
  async lockUserAccount(
    userId: string,
    actor: AuthenticatedUser,
    businessId: string,
    durationMinutes = 15
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error(
        'Forbidden: Business Owner or Administrator privileges are required to lock an account.'
      );
      err.status = 403;
      throw err;
    }

    if (userId === actor.id) {
      throw new Error('You cannot lock your own account.');
    }

    const existing = await this.db
      .prepare('SELECT id, employee_name, employee_code, role FROM users WHERE id = ?')
      .bind(userId)
      .first<any>();

    if (!existing) {
      const err: any = new Error(`User not found: ${userId}`);
      err.status = 404;
      throw err;
    }

    const targetGlobalRole = this.normalizeRole(existing.role);

    if (targetGlobalRole === 'super_admin') {
      if (actor.globalRole !== 'super_admin') {
        const err: any = new Error('Forbidden: Only a Super Admin can lock a Super Admin account.');
        err.status = 403;
        throw err;
      }
    } else {
      const membership = await this.db
        .prepare('SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?')
        .bind(bizId, userId)
        .first<{ role: string }>();

      if (!membership) {
        const err: any = new Error('User not found in this business.');
        err.status = 404;
        throw err;
      }

      if (
        this.normalizeMemberRole(membership.role) === 'business_owner' &&
        actor.role !== 'business_owner' &&
        actor.globalRole !== 'super_admin'
      ) {
        const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can lock a Business Owner account.');
        err.status = 403;
        throw err;
      }
    }

    const safeMinutes = Math.max(1, Math.min(525_600, Math.round(Number(durationMinutes) || 15)));
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const lockedUntilIso = new Date(nowMs + safeMinutes * 60_000).toISOString();

    await this.db.batch([
      this.db
        .prepare(
          'UPDATE users SET failed_login_attempts = 5, locked_until = ?, updated_at = ? WHERE id = ?'
        )
        .bind(lockedUntilIso, nowIso, userId),
      this.db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND (active_business_id = ? OR active_business_id IS NULL)')
        .bind(userId, bizId),
    ]);

    const durationLabel =
      safeMinutes >= 500_000
        ? 'until manually unlocked'
        : safeMinutes >= 1440
        ? `for ${Math.round(safeMinutes / 1440)} day(s)`
        : safeMinutes >= 60
        ? `for ${Math.round(safeMinutes / 60)} hour(s)`
        : `for ${safeMinutes} minutes`;

    return {
      success: true,
      userId,
      employeeName: existing.employee_name,
      employeeCode: existing.employee_code,
      lockedUntil: lockedUntilIso,
      message: `${existing.employee_name} has been locked ${durationLabel} and signed out.`,
    };
  }

  /**
   * Reset employee 4-digit PIN (Super Admin, Business Owner, or Admin).
   * Strictly scoped to members of `businessId`.
   */
  async resetUserPin(
    userId: string,
    newPin: string,
    actor: AuthenticatedUser,
    businessId: string
  ) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required to reset PINs.');
      err.status = 403;
      throw err;
    }

    const pin = (newPin || '').trim();
    if (!/^\d{4}$/.test(pin)) {
      throw new Error('PIN must be exactly 4 numeric digits');
    }

    const existing = await this.db
      .prepare('SELECT id, role FROM users WHERE id = ?')
      .bind(userId)
      .first<{ id: string; role: string }>();

    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }

    const targetGlobalRole = this.normalizeRole(existing.role);
    if (targetGlobalRole === 'super_admin' && actor.globalRole !== 'super_admin') {
      const err: any = new Error('Forbidden: Administrators cannot reset a Super Admin PIN.');
      err.status = 403;
      throw err;
    }

    if (targetGlobalRole !== 'super_admin') {
      const membership = await this.db
        .prepare('SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?')
        .bind(bizId, userId)
        .first<{ role: string }>();
      if (!membership) {
        const err: any = new Error('User not found in this business.');
        err.status = 404;
        throw err;
      }
      if (
        this.normalizeMemberRole(membership.role) === 'business_owner' &&
        actor.role !== 'business_owner' &&
        actor.globalRole !== 'super_admin'
      ) {
        const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can reset a Business Owner PIN.');
        err.status = 403;
        throw err;
      }
    }

    const { hash, salt } = await hashPin(pin);
    const now = new Date().toISOString();
    const mustChangePinFlag = pin === '0000' ? 1 : 0;

    await this.db
      .prepare(
        `UPDATE users
         SET pin_hash = ?, pin_salt = ?, must_change_pin = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = ?
         WHERE id = ?`
      )
      .bind(hash, salt, mustChangePinFlag, now, userId)
      .run();

    await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();

    return { success: true, message: 'PIN reset successfully.' };
  }

  /**
   * Remove an employee from `businessId` safely while preserving historical scan records.
   * If the user belongs to another business, only their membership in `businessId` is removed.
   */
  async deleteUser(userId: string, actor: AuthenticatedUser, businessId: string) {
    await this.ensureSchemaReady();
    const bizId = this.requireBusinessId(businessId);

    if (!this.isAdminOrOwner(actor.role)) {
      const err: any = new Error('Forbidden: Business Owner or Administrator privileges are required to remove employees.');
      err.status = 403;
      throw err;
    }

    const existing = await this.db
      .prepare('SELECT * FROM users WHERE id = ?')
      .bind(userId)
      .first<UserRow>();

    if (!existing) {
      throw new Error(`User not found: ${userId}`);
    }

    const targetGlobalRole = this.normalizeRole(existing.role);

    if (targetGlobalRole === 'super_admin') {
      if (actor.globalRole !== 'super_admin') {
        const err: any = new Error('Forbidden: Administrators cannot remove a Super Admin account.');
        err.status = 403;
        throw err;
      }
      const otherSuperAdmins = await this.db
        .prepare("SELECT COUNT(*) as count FROM users WHERE role = 'super_admin' AND active = 1 AND id != ?")
        .bind(userId)
        .first<{ count: number }>();

      if ((otherSuperAdmins?.count || 0) <= 0) {
        throw new Error('Cannot delete the primary active Super Admin account.');
      }

      await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
      await this.db.prepare('UPDATE scan_events SET user_id = NULL WHERE user_id = ?').bind(userId).run();
      await this.db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
      return { success: true, message: 'Super Admin deleted successfully while preserving scan audit history.' };
    }

    const membership = await this.db
      .prepare('SELECT role FROM business_memberships WHERE business_id = ? AND user_id = ?')
      .bind(bizId, userId)
      .first<{ role: string }>();

    if (!membership) {
      const err: any = new Error('User not found in this business.');
      err.status = 404;
      throw err;
    }

    const memberRole = this.normalizeMemberRole(membership.role);
    if (
      memberRole === 'business_owner' &&
      actor.role !== 'business_owner' &&
      actor.globalRole !== 'super_admin'
    ) {
      const err: any = new Error('Forbidden: Only a Business Owner or Super Admin can remove a Business Owner.');
      err.status = 403;
      throw err;
    }

    if (memberRole === 'business_owner') {
      const otherOwners = await this.db
        .prepare(
          "SELECT COUNT(*) as count FROM business_memberships WHERE business_id = ? AND role = 'business_owner' AND active = 1 AND user_id != ?"
        )
        .bind(bizId, userId)
        .first<{ count: number }>();
      if ((otherOwners?.count || 0) <= 0) {
        throw new Error('Cannot remove the sole Business Owner of this business.');
      }
    }

    // Remove membership in this business & revoke sessions active in this business
    await this.db.batch([
      this.db
        .prepare('DELETE FROM business_memberships WHERE business_id = ? AND user_id = ?')
        .bind(bizId, userId),
      this.db
        .prepare('DELETE FROM sessions WHERE user_id = ? AND active_business_id = ?')
        .bind(userId, bizId),
    ]);

    // Check if the user still belongs to any other business
    const remainingMemberships = await this.db
      .prepare('SELECT COUNT(*) as count FROM business_memberships WHERE user_id = ?')
      .bind(userId)
      .first<{ count: number }>();

    if (Number(remainingMemberships?.count || 0) === 0) {
      // No remaining memberships: remove user record while preserving scan history
      await this.db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
      await this.db.prepare('UPDATE scan_events SET user_id = NULL WHERE user_id = ?').bind(userId).run();
      await this.db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
      return { success: true, message: 'User removed successfully while preserving scan audit history.' };
    }

    return {
      success: true,
      message: 'Employee removed from this business. Their access to other businesses remains intact.',
    };
  }

  // =========================================================================
  // DASHBOARD SCANNING TIME ANALYTICS (TENANT-SCOPED)
  // =========================================================================

  private static scanningSessionsReadyDbs = new WeakSet<D1Database>();

  private async ensureScanningSessionsTable(): Promise<void> {
    await this.ensureSchemaReady();
    if (PalletTrackDbService.scanningSessionsReadyDbs.has(this.db)) return;
    await this.db
      .prepare(
        `CREATE TABLE IF NOT EXISTS scanning_sessions (
          id TEXT PRIMARY KEY,
          business_id TEXT NOT NULL DEFAULT 'biz_default',
          delivery_id TEXT,
          delivery_ids_json TEXT,
          group_id TEXT,
          user_id TEXT,
          employee_name TEXT,
          started_at TEXT NOT NULL,
          ended_at TEXT,
          last_heartbeat_at TEXT NOT NULL,
          active_duration_ms INTEGER NOT NULL DEFAULT 0,
          intervals_json TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'completed',
          client_clock_offset_ms INTEGER DEFAULT 0,
          server_received_at TEXT NOT NULL,
          updated_at TEXT NOT NULL
        )`
      )
      .run();
    await this.db
      .prepare(
        'CREATE INDEX IF NOT EXISTS idx_scanning_sessions_business_updated ON scanning_sessions(business_id, updated_at DESC)'
      )
      .run();
    PalletTrackDbService.scanningSessionsReadyDbs.add(this.db);
  }

  async listScanningSessions(
    businessId: string,
    limit = 1000
  ): Promise<
    Array<{
      id: string;
      businessId: string;
      deliveryId: string | null;
      deliveryIds: string[];
      groupId: string | null;
      userId: string | null;
      employeeName: string | null;
      startedAt: string;
      endedAt: string | null;
      lastHeartbeatAt: string;
      activeDurationMs: number;
      intervals: Array<{ startMs: number; endMs: number }>;
      status: 'active' | 'paused' | 'completed' | 'interrupted';
      syncStatus: 'synced';
      clientClockOffsetMs: number;
      serverReceivedAt: string;
      updatedAt: string;
    }>
  > {
    await this.ensureScanningSessionsTable();
    const bizId = this.requireBusinessId(businessId);
    const safeLimit = Math.max(1, Math.min(2000, Math.floor(limit) || 1000));
    const { results } = await this.db
      .prepare(
        `SELECT id, business_id, delivery_id, delivery_ids_json, group_id, user_id, employee_name,
                started_at, ended_at, last_heartbeat_at, active_duration_ms, intervals_json,
                status, client_clock_offset_ms, server_received_at, updated_at
         FROM scanning_sessions
         WHERE business_id = ?
         ORDER BY updated_at DESC
         LIMIT ?`
      )
      .bind(bizId, safeLimit)
      .all<Record<string, unknown>>();

    return (results || []).map((row) => {
      let intervals: Array<{ startMs: number; endMs: number }> = [];
      let deliveryIds: string[] = [];
      try {
        const parsed = JSON.parse(String(row.intervals_json || '[]'));
        if (Array.isArray(parsed)) {
          intervals = parsed.filter(
            (iv: any) =>
              iv &&
              typeof iv.startMs === 'number' &&
              typeof iv.endMs === 'number' &&
              iv.endMs > iv.startMs
          );
        }
      } catch {
        intervals = [];
      }
      try {
        const parsedIds = JSON.parse(String(row.delivery_ids_json || '[]'));
        if (Array.isArray(parsedIds)) {
          deliveryIds = parsedIds.filter((id: unknown) => typeof id === 'string');
        }
      } catch {
        deliveryIds = [];
      }
      const deliveryId = typeof row.delivery_id === 'string' ? row.delivery_id : null;
      if (deliveryId && !deliveryIds.includes(deliveryId)) {
        deliveryIds.unshift(deliveryId);
      }

      const rawStatus = String(row.status || 'completed');
      const status =
        rawStatus === 'active' ||
        rawStatus === 'paused' ||
        rawStatus === 'completed' ||
        rawStatus === 'interrupted'
          ? rawStatus
          : 'completed';

      return {
        id: String(row.id),
        businessId: String(row.business_id || bizId),
        deliveryId,
        deliveryIds,
        groupId: typeof row.group_id === 'string' ? row.group_id : null,
        userId: typeof row.user_id === 'string' ? row.user_id : null,
        employeeName: typeof row.employee_name === 'string' ? row.employee_name : null,
        startedAt: String(row.started_at),
        endedAt: typeof row.ended_at === 'string' ? row.ended_at : null,
        lastHeartbeatAt: String(row.last_heartbeat_at || row.updated_at || row.started_at),
        activeDurationMs: Math.max(0, Number(row.active_duration_ms) || 0),
        intervals,
        status,
        syncStatus: 'synced' as const,
        clientClockOffsetMs: Number(row.client_clock_offset_ms) || 0,
        serverReceivedAt: String(row.server_received_at || row.updated_at),
        updatedAt: String(row.updated_at),
      };
    });
  }

  async syncScanningSessions(
    rawSessions: unknown[],
    actor: AuthenticatedUser,
    businessId: string
  ): Promise<{ syncedIds: string[]; serverTimestamp: string }> {
    await this.ensureScanningSessionsTable();
    const bizId = this.requireBusinessId(businessId);
    const serverTimestamp = new Date().toISOString();
    const syncedIds: string[] = [];

    const batch = Array.isArray(rawSessions) ? rawSessions.slice(0, 100) : [];
    const allowedStatuses = new Set(['active', 'paused', 'completed', 'interrupted']);

    for (const item of batch) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' ? rec.id.trim().slice(0, 120) : '';
      if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) continue;

      const rawIntervals = Array.isArray(rec.intervals) ? rec.intervals.slice(0, 500) : [];
      const cleanedIntervals: Array<{ startMs: number; endMs: number }> = [];
      for (const iv of rawIntervals) {
        if (!iv || typeof iv !== 'object') continue;
        const startMs = Math.floor(Number((iv as any).startMs));
        const endMs = Math.floor(Number((iv as any).endMs));
        if (
          Number.isFinite(startMs) &&
          Number.isFinite(endMs) &&
          startMs > 0 &&
          endMs > startMs &&
          endMs - startMs <= 24 * 60 * 60 * 1000
        ) {
          cleanedIntervals.push({ startMs, endMs });
        }
      }
      if (cleanedIntervals.length === 0) continue;

      cleanedIntervals.sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
      const mergedIntervals: Array<{ startMs: number; endMs: number }> = [cleanedIntervals[0]];
      for (let i = 1; i < cleanedIntervals.length; i++) {
        const next = cleanedIntervals[i];
        const prev = mergedIntervals[mergedIntervals.length - 1];
        if (next.startMs <= prev.endMs) {
          prev.endMs = Math.max(prev.endMs, next.endMs);
        } else {
          mergedIntervals.push(next);
        }
      }

      const deliveryId =
        typeof rec.deliveryId === 'string' && rec.deliveryId.trim()
          ? rec.deliveryId.trim().slice(0, 120)
          : null;
      const deliveryIdsSet = new Set<string>();
      if (deliveryId) deliveryIdsSet.add(deliveryId);
      if (Array.isArray(rec.deliveryIds)) {
        for (const dId of rec.deliveryIds.slice(0, 50)) {
          if (typeof dId === 'string' && dId.trim()) {
            deliveryIdsSet.add(dId.trim().slice(0, 120));
          }
        }
      }
      const groupId =
        typeof rec.groupId === 'string' && rec.groupId.trim()
          ? rec.groupId.trim().slice(0, 120)
          : null;

      const startedAt =
        typeof rec.startedAt === 'string' && Number.isFinite(Date.parse(rec.startedAt))
          ? rec.startedAt
          : new Date(mergedIntervals[0].startMs).toISOString();
      const endedAt =
        typeof rec.endedAt === 'string' && Number.isFinite(Date.parse(rec.endedAt))
          ? rec.endedAt
          : null;
      const lastHeartbeatAt =
        typeof rec.lastHeartbeatAt === 'string' && Number.isFinite(Date.parse(rec.lastHeartbeatAt))
          ? rec.lastHeartbeatAt
          : serverTimestamp;
      const updatedAt =
        typeof rec.updatedAt === 'string' && Number.isFinite(Date.parse(rec.updatedAt))
          ? rec.updatedAt
          : serverTimestamp;
      const status =
        typeof rec.status === 'string' && allowedStatuses.has(rec.status)
          ? rec.status
          : 'completed';
      const clientClockOffsetMs = Number.isFinite(Number(rec.clientClockOffsetMs))
        ? Math.round(Number(rec.clientClockOffsetMs))
        : 0;

      // Cross-tenant guard: if an existing record with this id belongs to a different business, skip it
      const existing = await this.db
        .prepare('SELECT business_id, intervals_json, delivery_ids_json FROM scanning_sessions WHERE id = ?')
        .bind(id)
        .first<{ business_id?: string; intervals_json?: string; delivery_ids_json?: string }>();

      if (existing && existing.business_id && existing.business_id !== bizId) {
        continue;
      }

      let finalIntervals = mergedIntervals;
      if (existing?.intervals_json) {
        try {
          const prevParsed = JSON.parse(existing.intervals_json);
          if (Array.isArray(prevParsed) && prevParsed.length > 0) {
            const combined = [...prevParsed, ...mergedIntervals]
              .filter(
                (iv: any) =>
                  iv &&
                  typeof iv.startMs === 'number' &&
                  typeof iv.endMs === 'number' &&
                  iv.endMs > iv.startMs
              )
              .sort((a: any, b: any) => a.startMs - b.startMs || a.endMs - b.endMs);
            const union: Array<{ startMs: number; endMs: number }> = [];
            for (const iv of combined) {
              if (union.length === 0 || iv.startMs > union[union.length - 1].endMs) {
                union.push({ startMs: iv.startMs, endMs: iv.endMs });
              } else {
                union[union.length - 1].endMs = Math.max(union[union.length - 1].endMs, iv.endMs);
              }
            }
            if (union.length > 0) {
              finalIntervals = union;
            }
          }
        } catch {
          // Keep mergedIntervals
        }
      }

      if (existing?.delivery_ids_json) {
        try {
          const prevIds = JSON.parse(existing.delivery_ids_json);
          if (Array.isArray(prevIds)) {
            for (const pid of prevIds) {
              if (typeof pid === 'string' && pid.trim()) deliveryIdsSet.add(pid.trim());
            }
          }
        } catch {
          // Ignore
        }
      }

      const finalDurationMs = finalIntervals.reduce((acc, iv) => acc + (iv.endMs - iv.startMs), 0);

      await this.db
        .prepare(
          `INSERT INTO scanning_sessions (
            id, business_id, delivery_id, delivery_ids_json, group_id, user_id, employee_name,
            started_at, ended_at, last_heartbeat_at, active_duration_ms, intervals_json,
            status, client_clock_offset_ms, server_received_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            delivery_id = COALESCE(excluded.delivery_id, scanning_sessions.delivery_id),
            delivery_ids_json = excluded.delivery_ids_json,
            group_id = COALESCE(excluded.group_id, scanning_sessions.group_id),
            ended_at = COALESCE(excluded.ended_at, scanning_sessions.ended_at),
            last_heartbeat_at = excluded.last_heartbeat_at,
            active_duration_ms = excluded.active_duration_ms,
            intervals_json = excluded.intervals_json,
            status = excluded.status,
            server_received_at = excluded.server_received_at,
            updated_at = excluded.updated_at
          WHERE scanning_sessions.business_id = excluded.business_id`
        )
        .bind(
          id,
          bizId,
          deliveryId,
          JSON.stringify(Array.from(deliveryIdsSet)),
          groupId,
          actor.id,
          actor.employeeName,
          startedAt,
          endedAt,
          lastHeartbeatAt,
          finalDurationMs,
          JSON.stringify(finalIntervals),
          status,
          clientClockOffsetMs,
          serverTimestamp,
          updatedAt
        )
        .run();

      syncedIds.push(id);
    }

    return { syncedIds, serverTimestamp };
  }
}



