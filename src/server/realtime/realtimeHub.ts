import type { D1Database, RealtimeEventRow } from '../db/types.ts';
import type { AuthenticatedUser } from '../api/palletTrackDbService.ts';

export type RealtimeEventType =
  | 'delivery:processing'
  | 'delivery:created'
  | 'delivery:updated'
  | 'delivery:completed'
  | 'delivery:reopened'
  | 'delivery:deleted'
  | 'deliveries:cleared'
  | 'group:created'
  | 'group:updated'
  | 'group:deleted'
  | 'parts:batch_saved'
  | 'part:added'
  | 'part:edited'
  | 'part:deleted'
  | 'part:scanned'
  | 'part:duplicate_rejected'
  | 'quantity:updated'
  | 'part:scan_reversed'
  | 'presence:updated'
  | 'worker:scanning_activity';

export interface RealtimeEvent {
  id: string;
  businessId: string;
  type: RealtimeEventType;
  sequenceNumber: number;
  deliveryId?: string;
  partId?: string;
  userId?: string;
  employeeName?: string;
  employeeRole?: string;
  deliveryVersion?: number;
  timestamp: string;
  payload: Record<string, any>;
}

export interface WorkerPresence {
  connectionId: string;
  businessId: string;
  userId: string;
  employeeName: string;
  employeeCode: string;
  role: string;
  activeDeliveryId: string | null;
  status: 'dashboard' | 'viewing' | 'scanning';
  connectedAt: string;
  lastActivityAt: string;
  lastScanSummary?: string;
}

export interface DeliveryPresenceSummary {
  businessId: string;
  deliveryId: string | null;
  connectedWorkersCount: number;
  deliveryWorkersCount: number;
  connectedDevicesCount: number;
  workers: WorkerPresence[];
  deliveryWorkers: WorkerPresence[];
  allConnectedWorkers: WorkerPresence[];
  timestamp: string;
}

export interface RealtimeSocketLike {
  send(data: string): void;
  close(code?: number, reason?: string): void;
  readyState: number;
}

interface ConnectedClient {
  connectionId: string;
  businessId: string;
  socket: RealtimeSocketLike;
  user: AuthenticatedUser;
  sessionToken: string;
  activeDeliveryId: string | null;
  status: 'dashboard' | 'viewing' | 'scanning';
  connectedAt: string;
  lastActivityAt: string;
  lastPongMs: number;
  lastScanSummary?: string;
}

export interface RealtimeBrokerOptions {
  /**
   * When true (e.g. inside a Cloudflare Durable Object using native storage.setAlarm),
   * interval timers are not used and heartbeat is driven by the Durable Object alarm() lifecycle.
   */
  disableIntervalTimer?: boolean;
}

export interface PublishEventOptions {
  forwardEvent?: (event: RealtimeEvent) => Promise<void>;
}

const WS_OPEN = 1;
export const HEARTBEAT_INTERVAL_MS = 15_000;
export const STALE_CONNECTION_TIMEOUT_MS = 45_000;

export class PalletTrackRealtimeBroker {
  private clients = new Map<string, ConnectedClient>();
  private latestSeqByBusiness = new Map<string, number>();
  private latestSeq = 0;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly disableIntervalTimer: boolean;

  constructor(options?: RealtimeBrokerOptions) {
    this.disableIntervalTimer = Boolean(options?.disableIntervalTimer);
  }

  public getConnectedClientCount(businessId?: string): number {
    if (!businessId) return this.clients.size;
    let count = 0;
    for (const c of this.clients.values()) {
      if (c.businessId === businessId) count++;
    }
    return count;
  }

  public isHeartbeatRunning(): boolean {
    return this.heartbeatTimer !== null;
  }

  private getBusinessSeq(businessId: string): number {
    return this.latestSeqByBusiness.get(businessId) || 0;
  }

  private bumpBusinessSeq(businessId: string, seq: number): void {
    const prev = this.latestSeqByBusiness.get(businessId) || 0;
    if (seq > prev) {
      this.latestSeqByBusiness.set(businessId, seq);
    }
    if (seq > this.latestSeq) {
      this.latestSeq = seq;
    }
  }

  public startHeartbeat(): void {
    if (this.disableIntervalTimer) return;
    if (this.heartbeatTimer !== null) return;
    if (this.clients.size === 0) return;

    try {
      this.heartbeatTimer = setInterval(() => {
        this.pruneStaleConnectionsAndPing();
      }, HEARTBEAT_INTERVAL_MS);
      if (typeof (this.heartbeatTimer as any)?.unref === 'function') {
        (this.heartbeatTimer as any).unref();
      }
    } catch {
      this.heartbeatTimer = null;
    }
  }

  public stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  public pruneStaleConnectionsAndPing() {
    if (this.clients.size === 0) {
      this.stopHeartbeat();
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const affectedByBiz = new Map<string, Set<string | null>>();

    const markAffected = (businessId: string, deliveryId: string | null) => {
      let set = affectedByBiz.get(businessId);
      if (!set) {
        set = new Set<string | null>();
        affectedByBiz.set(businessId, set);
      }
      set.add(deliveryId);
    };

    for (const [connId, client] of this.clients.entries()) {
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen || nowMs - client.lastPongMs > STALE_CONNECTION_TIMEOUT_MS) {
        markAffected(client.businessId, client.activeDeliveryId);
        try {
          client.socket.close(4000, 'Heartbeat timeout');
        } catch {
          // Ignore close error
        }
        this.clients.delete(connId);
        continue;
      }

      try {
        client.socket.send(
          JSON.stringify({
            type: 'ping',
            timestamp: nowIso,
            latestSeq: this.getBusinessSeq(client.businessId),
          })
        );
      } catch {
        markAffected(client.businessId, client.activeDeliveryId);
        this.clients.delete(connId);
      }
    }

    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }

    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }

  /**
   * Register a newly authenticated WebSocket connection strictly scoped to `businessId`.
   */
  public registerClient(
    socket: RealtimeSocketLike,
    user: AuthenticatedUser,
    sessionToken: string,
    businessId: string,
    initialDeliveryId?: string | null,
    lastSeq?: number,
    db?: D1Database
  ): string {
    const cleanBizId = (businessId || user.activeBusinessId || '').trim();
    if (!cleanBizId) {
      throw new Error('Cannot register realtime client without an active businessId.');
    }

    const connectionId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const nowIso = new Date().toISOString();

    const client: ConnectedClient = {
      connectionId,
      businessId: cleanBizId,
      socket,
      user,
      sessionToken,
      activeDeliveryId: initialDeliveryId || null,
      status: initialDeliveryId ? 'viewing' : 'dashboard',
      connectedAt: nowIso,
      lastActivityAt: nowIso,
      lastPongMs: Date.now(),
    };

    this.clients.set(connectionId, client);
    this.startHeartbeat();

    const bizSeq = this.getBusinessSeq(cleanBizId);

    this.safeSend(socket, {
      type: 'connected',
      connectionId,
      businessId: cleanBizId,
      user: {
        id: user.id,
        employeeName: user.employeeName,
        employeeCode: user.employeeCode,
        role: user.role,
      },
      latestSeq: bizSeq,
      currentSequenceNumber: bizSeq,
      presence: this.getPresenceSummary(cleanBizId, initialDeliveryId || null),
      timestamp: nowIso,
    });

    this.broadcastPresenceUpdate(cleanBizId, initialDeliveryId || null);
    if (initialDeliveryId) {
      this.broadcastPresenceUpdate(cleanBizId, null);
    }

    // Legacy parameter unused synchronously; callers needing D1 catch-up should await syncClientCatchup()
    void lastSeq;
    void db;

    return connectionId;
  }

  public async syncClientCatchup(
    connectionId: string,
    db: D1Database,
    lastSeq?: number,
    initialDeliveryId?: string | null
  ): Promise<void> {
    const client = this.clients.get(connectionId);
    if (!client) return;
    const cleanBizId = client.businessId;
    try {
      const latestDbSeq = await this.getLatestSequenceNumber(db, cleanBizId);
      if (typeof lastSeq === 'number' && lastSeq > 0 && latestDbSeq > lastSeq) {
        const missedEvents = await this.getEventsSince(
          db,
          cleanBizId,
          lastSeq,
          initialDeliveryId || undefined
        );
        if (missedEvents.length > 0) {
          this.safeSend(client.socket, {
            type: 'sync_catchup',
            businessId: cleanBizId,
            sinceSeq: lastSeq,
            latestSeq: latestDbSeq,
            presence: this.getPresenceSummary(cleanBizId, initialDeliveryId || null),
            events: missedEvents,
            timestamp: new Date().toISOString(),
          });
        }
      } else if (latestDbSeq > 0) {
        this.safeSend(client.socket, {
          type: 'pong',
          timestamp: new Date().toISOString(),
          latestSeq: latestDbSeq,
        });
      }
    } catch {
      // Ignore catchup error on closed or transient connection
    }
  }

  public unregisterClient(connectionId: string) {
    const existing = this.clients.get(connectionId);
    if (!existing) {
      if (this.clients.size === 0) {
        this.stopHeartbeat();
      }
      return;
    }
    const prevDeliveryId = existing.activeDeliveryId;
    const bizId = existing.businessId;
    this.clients.delete(connectionId);

    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }

    this.broadcastPresenceUpdate(bizId, prevDeliveryId);
    if (prevDeliveryId !== null) {
      this.broadcastPresenceUpdate(bizId, null);
    }
  }

  /**
   * Immediately disconnect active WebSockets for a deactivated or removed user (optionally scoped to one business).
   */
  public disconnectUser(
    userId: string,
    reason = 'Session ended or account deactivated',
    businessId?: string
  ) {
    const affectedByBiz = new Map<string, Set<string | null>>();
    for (const [connId, client] of this.clients.entries()) {
      if (client.user.id === userId && (!businessId || client.businessId === businessId)) {
        let set = affectedByBiz.get(client.businessId);
        if (!set) {
          set = new Set<string | null>();
          affectedByBiz.set(client.businessId, set);
        }
        set.add(client.activeDeliveryId);
        this.safeSend(client.socket, {
          type: 'auth_revoked',
          reason,
          timestamp: new Date().toISOString(),
        });
        try {
          client.socket.close(4003, reason);
        } catch {
          // Ignore close error
        }
        this.clients.delete(connId);
      }
    }

    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }

    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }

  public disconnectSessionToken(sessionToken: string, reason = 'Logged out') {
    if (!sessionToken) return;
    const affectedByBiz = new Map<string, Set<string | null>>();
    for (const [connId, client] of this.clients.entries()) {
      if (client.sessionToken === sessionToken) {
        let set = affectedByBiz.get(client.businessId);
        if (!set) {
          set = new Set<string | null>();
          affectedByBiz.set(client.businessId, set);
        }
        set.add(client.activeDeliveryId);
        try {
          client.socket.close(4001, reason);
        } catch {
          // Ignore
        }
        this.clients.delete(connId);
      }
    }

    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }

    for (const [bizId, deliveries] of affectedByBiz.entries()) {
      for (const delId of deliveries) {
        this.broadcastPresenceUpdate(bizId, delId);
      }
      this.broadcastPresenceUpdate(bizId, null);
    }
  }

  public async handleClientMessage(
    connectionId: string,
    rawMessage: string,
    db?: D1Database
  ) {
    const client = this.clients.get(connectionId);
    if (!client) return;

    this.startHeartbeat();
    client.lastPongMs = Date.now();
    client.lastActivityAt = new Date().toISOString();

    let msg: any;
    try {
      msg = JSON.parse(rawMessage);
    } catch {
      return;
    }

    if (!msg || typeof msg.type !== 'string') return;
    const bizId = client.businessId;

    switch (msg.type) {
      case 'ping': {
        const latestSeq = db
          ? await this.getLatestSequenceNumber(db, bizId)
          : this.getBusinessSeq(bizId);
        this.safeSend(client.socket, {
          type: 'pong',
          timestamp: new Date().toISOString(),
          latestSeq,
        });
        break;
      }

      case 'pong': {
        break;
      }

      case 'join_delivery': {
        const prevDeliveryId = client.activeDeliveryId;
        const nextDeliveryId =
          typeof msg.deliveryId === 'string' && msg.deliveryId.trim()
            ? msg.deliveryId.trim()
            : null;
        const nextStatus =
          msg.status === 'scanning'
            ? 'scanning'
            : nextDeliveryId
            ? 'viewing'
            : 'dashboard';

        client.activeDeliveryId = nextDeliveryId;
        client.status = nextStatus;

        if (prevDeliveryId !== nextDeliveryId) {
          if (prevDeliveryId) this.broadcastPresenceUpdate(bizId, prevDeliveryId);
          if (nextDeliveryId) this.broadcastPresenceUpdate(bizId, nextDeliveryId);
        } else if (nextDeliveryId) {
          this.broadcastPresenceUpdate(bizId, nextDeliveryId);
        }
        this.broadcastPresenceUpdate(bizId, null);
        break;
      }

      case 'leave_delivery': {
        const prevDeliveryId = client.activeDeliveryId;
        client.activeDeliveryId = null;
        client.status = 'dashboard';
        if (prevDeliveryId) {
          this.broadcastPresenceUpdate(bizId, prevDeliveryId);
        }
        this.broadcastPresenceUpdate(bizId, null);
        break;
      }

      case 'worker_status': {
        const nextStatus =
          msg.status === 'scanning'
            ? 'scanning'
            : client.activeDeliveryId
            ? 'viewing'
            : 'dashboard';
        const statusChanged = client.status !== nextStatus;
        client.status = nextStatus;
        if (typeof msg.lastScanSummary === 'string') {
          client.lastScanSummary = msg.lastScanSummary.slice(0, 160);
        }
        if (statusChanged || msg.lastScanSummary) {
          if (client.activeDeliveryId) {
            this.broadcastPresenceUpdate(bizId, client.activeDeliveryId);
          }
          this.broadcastPresenceUpdate(bizId, null);
        }
        break;
      }

      case 'scanning_activity': {
        if (!client.activeDeliveryId) break;
        client.status = 'scanning';
        if (typeof msg.summary === 'string') {
          client.lastScanSummary = msg.summary.slice(0, 160);
        }
        const activityEvent: RealtimeEvent = {
          id: `rt_act_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          businessId: bizId,
          type: 'worker:scanning_activity',
          sequenceNumber: this.getBusinessSeq(bizId),
          deliveryId: client.activeDeliveryId,
          partId: typeof msg.partId === 'string' ? msg.partId : undefined,
          userId: client.user.id,
          employeeName: client.user.employeeName,
          employeeRole: client.user.role,
          timestamp: new Date().toISOString(),
          payload: {
            action: msg.action || 'scanning',
            partNumber: msg.partNumber,
            itemNumber: msg.itemNumber,
            summary: msg.summary || `${client.user.employeeName} is scanning`,
          },
        };
        this.broadcastToDeliveryRoom(bizId, client.activeDeliveryId, {
          type: 'event',
          event: activityEvent,
        });
        this.broadcastPresenceUpdate(bizId, client.activeDeliveryId);
        break;
      }

      case 'sync_request': {
        if (!db) break;
        const sinceSeq = Math.max(0, Number(msg.sinceSeq) || 0);
        const deliveryId =
          typeof msg.deliveryId === 'string' && msg.deliveryId.trim()
            ? msg.deliveryId.trim()
            : undefined;
        const missedEvents = await this.getEventsSince(db, bizId, sinceSeq, deliveryId);
        const latestSeq = await this.getLatestSequenceNumber(db, bizId);
        this.safeSend(client.socket, {
          type: 'sync_response',
          businessId: bizId,
          sinceSeq,
          latestSeq,
          events: missedEvents,
          presence: this.getPresenceSummary(bizId, client.activeDeliveryId),
          timestamp: new Date().toISOString(),
        });
        break;
      }
    }
  }

  /**
   * Build live worker presence summary strictly scoped to `businessId`.
   */
  public getPresenceSummary(
    businessId: string,
    deliveryId: string | null = null
  ): DeliveryPresenceSummary {
    const allDevices: WorkerPresence[] = [];
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      allDevices.push({
        connectionId: client.connectionId,
        businessId: client.businessId,
        userId: client.user.id,
        employeeName: client.user.employeeName,
        employeeCode: client.user.employeeCode,
        role: client.user.role,
        activeDeliveryId: client.activeDeliveryId,
        status: client.status,
        connectedAt: client.connectedAt,
        lastActivityAt: client.lastActivityAt,
        lastScanSummary: client.lastScanSummary,
      });
    }

    const dedupByUser = (list: WorkerPresence[]): WorkerPresence[] => {
      const byUser = new Map<string, WorkerPresence>();
      const rank = { scanning: 3, viewing: 2, dashboard: 1 };
      for (const item of list) {
        const prev = byUser.get(item.userId);
        if (
          !prev ||
          rank[item.status] > rank[prev.status] ||
          item.lastActivityAt > prev.lastActivityAt
        ) {
          byUser.set(item.userId, item);
        }
      }
      return Array.from(byUser.values());
    };

    const allUniqueWorkers = dedupByUser(allDevices);
    const roomDevices = deliveryId
      ? allDevices.filter((d) => d.activeDeliveryId === deliveryId)
      : allDevices;
    const roomUniqueWorkers = dedupByUser(roomDevices);

    return {
      businessId,
      deliveryId,
      connectedWorkersCount: allUniqueWorkers.length,
      deliveryWorkersCount: roomUniqueWorkers.length,
      connectedDevicesCount: roomDevices.length,
      workers: roomUniqueWorkers,
      deliveryWorkers: roomUniqueWorkers,
      allConnectedWorkers: allUniqueWorkers,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Broadcast presence update strictly to clients belonging to `businessId`.
   */
  public broadcastPresenceUpdate(businessId: string, deliveryId: string | null = null) {
    const nowIso = new Date().toISOString();

    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      if (deliveryId !== null && client.activeDeliveryId !== deliveryId) {
        continue;
      }
      const summary = this.getPresenceSummary(businessId, client.activeDeliveryId);
      const event: RealtimeEvent = {
        id: `rt_pres_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        businessId,
        type: 'presence:updated',
        sequenceNumber: this.getBusinessSeq(businessId),
        deliveryId: client.activeDeliveryId || undefined,
        timestamp: nowIso,
        payload: summary,
      };
      this.safeSend(client.socket, {
        type: 'event',
        event,
      });
    }
  }

  /**
   * Persist an authoritative business-scoped event to `realtime_events` and broadcast
   * strictly to connected clients in the same `businessId`.
   */
  public async publishEvent(
    db: D1Database,
    input: {
      businessId: string;
      type: RealtimeEventType;
      deliveryId?: string;
      partId?: string;
      userId?: string;
      employeeName?: string;
      employeeRole?: string;
      deliveryVersion?: number;
      payload: Record<string, any>;
    },
    publishOptions?: PublishEventOptions
  ): Promise<RealtimeEvent> {
    const bizId = (input.businessId || '').trim();
    if (!bizId) {
      throw new Error('businessId is required to publish a realtime event.');
    }

    const nowIso = new Date().toISOString();
    const eventId = `rt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const payloadJson = JSON.stringify(input.payload || {});

    let seq = this.latestSeq + 1;

    try {
      const insertRes = await db
        .prepare(
          `INSERT INTO realtime_events (
            id, business_id, event_type, delivery_id, part_id, user_id, employee_name, employee_role,
            delivery_version, payload, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          eventId,
          bizId,
          input.type,
          input.deliveryId || null,
          input.partId || null,
          input.userId || null,
          input.employeeName || null,
          input.employeeRole || null,
          input.deliveryVersion ?? null,
          payloadJson,
          nowIso
        )
        .run();

      const lastRowId = Number(insertRes.meta?.last_row_id);
      if (Number.isFinite(lastRowId) && lastRowId > 0) {
        seq = lastRowId;
      } else {
        const row = await db
          .prepare('SELECT seq FROM realtime_events WHERE id = ? AND business_id = ?')
          .bind(eventId, bizId)
          .first<{ seq: number }>();
        if (row?.seq) {
          seq = Number(row.seq);
        }
      }

      this.bumpBusinessSeq(bizId, seq);

      if (seq % 200 === 0 && seq > 2000) {
        try {
          await db.prepare('DELETE FROM realtime_events WHERE seq < ?')
            .bind(seq - 2000)
            .run();
        } catch {
          // Ignore retention cleanup error
        }
      }
    } catch (err) {
      console.warn('Realtime event persistence fallback notice:', err);
      this.bumpBusinessSeq(bizId, seq);
    }

    if (input.userId && input.deliveryId) {
      let summaryText: string | undefined;
      if (input.type === 'part:scanned' || input.type === 'quantity:updated') {
        const partNo = input.payload?.part?.partNumber || input.payload?.partNumber || '';
        const recQty = input.payload?.part?.receivedQuantity ?? input.payload?.receivedQuantity;
        const reqQty = input.payload?.part?.quantity ?? input.payload?.requiredQuantity;
        summaryText = `Scanned ${partNo} (${recQty}/${reqQty})`;
      } else if (input.type === 'part:duplicate_rejected') {
        const partNo = input.payload?.part?.partNumber || input.payload?.partNumber || '';
        summaryText = `Duplicate scan blocked on ${partNo}`;
      } else if (input.type === 'part:added' || input.type === 'part:edited') {
        const partNo = input.payload?.part?.partNumber || '';
        summaryText = `Edited ${partNo}`;
      }

      if (summaryText) {
        for (const client of this.clients.values()) {
          if (client.businessId === bizId && client.user.id === input.userId) {
            client.lastScanSummary = summaryText;
            client.lastActivityAt = nowIso;
          }
        }
      }
    }

    const event: RealtimeEvent = {
      id: eventId,
      businessId: bizId,
      type: input.type,
      sequenceNumber: seq,
      deliveryId: input.deliveryId,
      partId: input.partId,
      userId: input.userId,
      employeeName: input.employeeName,
      employeeRole: input.employeeRole,
      deliveryVersion: input.deliveryVersion,
      timestamp: nowIso,
      payload: input.payload || {},
    };

    this.broadcastEvent(event);

    if (publishOptions?.forwardEvent) {
      try {
        await publishOptions.forwardEvent(event);
      } catch {
        // Ignore DO forwarding notice
      }
    }

    return event;
  }

  /**
   * Broadcast a RealtimeEvent strictly to connected clients belonging to `event.businessId`.
   */
  public broadcastEvent(event: RealtimeEvent) {
    const bizId = (event.businessId || '').trim();
    if (!bizId) return;

    this.bumpBusinessSeq(bizId, event.sequenceNumber);

    const packet = JSON.stringify({
      type: 'event',
      event,
    });

    const isRoomScopedOnly =
      event.type === 'worker:scanning_activity' || event.type === 'part:duplicate_rejected';

    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== bizId) continue;

      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }

      if (isRoomScopedOnly && event.deliveryId) {
        if (
          client.activeDeliveryId !== event.deliveryId &&
          client.user.id !== event.userId
        ) {
          continue;
        }
      }

      try {
        client.socket.send(packet);
      } catch {
        this.clients.delete(connId);
      }
    }

    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }

  private broadcastToDeliveryRoom(
    businessId: string,
    deliveryId: string,
    message: Record<string, any>
  ) {
    const packet = JSON.stringify(message);
    for (const [connId, client] of this.clients.entries()) {
      if (client.businessId !== businessId) continue;
      let isOpen = false;
      try {
        isOpen = client.socket.readyState === WS_OPEN;
      } catch {
        isOpen = false;
      }
      if (!isOpen) {
        this.clients.delete(connId);
        continue;
      }
      if (client.activeDeliveryId === deliveryId) {
        try {
          client.socket.send(packet);
        } catch {
          this.clients.delete(connId);
        }
      }
    }
    if (this.clients.size === 0) {
      this.stopHeartbeat();
    }
  }

  private safeSend(socket: RealtimeSocketLike, payload: Record<string, any>) {
    try {
      if (socket.readyState !== WS_OPEN) return;
      socket.send(JSON.stringify(payload));
    } catch {
      // Ignore transient or cross-context socket error
    }
  }

  /**
   * Query missed events since `sinceSeq` from D1 `realtime_events`, strictly filtered by `businessId`.
   */
  public async getEventsSince(
    db: D1Database,
    businessId: string,
    sinceSeq: number,
    deliveryId?: string
  ): Promise<RealtimeEvent[]> {
    const bizId = (businessId || '').trim();
    if (!bizId) return [];

    try {
      let rowsRes;
      if (deliveryId) {
        rowsRes = await db
          .prepare(
            `SELECT * FROM realtime_events
             WHERE business_id = ? AND seq > ?
               AND (delivery_id = ? OR delivery_id IS NULL OR event_type LIKE 'delivery:%' OR event_type LIKE 'deliveries:%' OR event_type LIKE 'group:%')
             ORDER BY seq ASC
             LIMIT 300`
          )
          .bind(bizId, sinceSeq, deliveryId)
          .all<RealtimeEventRow>();
      } else {
        rowsRes = await db
          .prepare(
            `SELECT * FROM realtime_events
             WHERE business_id = ? AND seq > ?
             ORDER BY seq ASC
             LIMIT 300`
          )
          .bind(bizId, sinceSeq)
          .all<RealtimeEventRow>();
      }

      const events: RealtimeEvent[] = [];
      for (const row of rowsRes.results || []) {
        let parsedPayload: Record<string, any> = {};
        try {
          parsedPayload = JSON.parse(row.payload);
        } catch {
          parsedPayload = {};
        }
        this.bumpBusinessSeq(bizId, Number(row.seq));
        events.push({
          id: row.id,
          businessId: row.business_id || bizId,
          type: row.event_type as RealtimeEventType,
          sequenceNumber: Number(row.seq),
          deliveryId: row.delivery_id || undefined,
          partId: row.part_id || undefined,
          userId: row.user_id || undefined,
          employeeName: row.employee_name || undefined,
          employeeRole: row.employee_role || undefined,
          deliveryVersion:
            row.delivery_version !== null && row.delivery_version !== undefined
              ? Number(row.delivery_version)
              : undefined,
          timestamp: row.created_at,
          payload: parsedPayload,
        });
      }
      return events;
    } catch {
      return [];
    }
  }

  public async syncFromDatabase(
    db?: D1Database,
    businessId?: string
  ): Promise<RealtimeEvent[]> {
    if (!db) return [];

    const targetBusinesses = businessId
      ? [businessId]
      : Array.from(new Set(Array.from(this.clients.values()).map((c) => c.businessId)));

    const allMissed: RealtimeEvent[] = [];
    for (const bizId of targetBusinesses) {
      const prevSeq = this.getBusinessSeq(bizId);
      const dbMax = await this.getLatestSequenceNumber(db, bizId);
      if (dbMax > prevSeq) {
        const missed = await this.getEventsSince(db, bizId, prevSeq);
        for (const ev of missed) {
          this.broadcastEvent(ev);
        }
        allMissed.push(...missed);
      }
    }
    return allMissed;
  }

  public async getLatestSequenceNumber(
    db: D1Database,
    businessId?: string
  ): Promise<number> {
    const bizId = (businessId || '').trim();
    try {
      const row = bizId
        ? await db
            .prepare('SELECT MAX(seq) as max_seq FROM realtime_events WHERE business_id = ?')
            .bind(bizId)
            .first<{ max_seq: number | null }>()
        : await db
            .prepare('SELECT MAX(seq) as max_seq FROM realtime_events')
            .first<{ max_seq: number | null }>();
      const dbMax = Number(row?.max_seq || 0);
      if (bizId) {
        this.bumpBusinessSeq(bizId, dbMax);
        return this.getBusinessSeq(bizId);
      }
      if (dbMax > this.latestSeq) {
        this.latestSeq = dbMax;
      }
    } catch {
      // Ignore
    }
    return bizId ? this.getBusinessSeq(bizId) : this.latestSeq;
  }
}

let _realtimeBrokerInstance: PalletTrackRealtimeBroker | null = null;

/**
 * Lazily returns the process/isolate-level PalletTrackRealtimeBroker instance on first request.
 * Ensures zero instantiation or timer operations occur during Cloudflare Worker global module evaluation.
 */
export function getRealtimeBroker(): PalletTrackRealtimeBroker {
  if (!_realtimeBrokerInstance) {
    _realtimeBrokerInstance = new PalletTrackRealtimeBroker();
  }
  return _realtimeBrokerInstance;
}

export const realtimeBroker: PalletTrackRealtimeBroker = new Proxy(
  {} as PalletTrackRealtimeBroker,
  {
    get(_target, prop) {
      if (prop === 'constructor') {
        return PalletTrackRealtimeBroker;
      }
      const instance = getRealtimeBroker();
      const value = Reflect.get(instance, prop, instance);
      return typeof value === 'function' ? value.bind(instance) : value;
    },
    set(_target, prop, value) {
      const instance = getRealtimeBroker();
      return Reflect.set(instance, prop, value, instance);
    },
  }
);
