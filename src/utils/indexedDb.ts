import { openDB, IDBPDatabase } from 'idb';
import { Delivery, SupplierRuleId } from '../types/delivery';
import type { ExtractedDocketResult } from '../server/docketOcr';

const DB_NAME = 'pallettick_offline_db';
const DB_VERSION = 3;
const ACTIVE_BUSINESS_KEY = 'pallettick_active_business_id';

function resolveCurrentBusinessId(): string {
  try {
    if (typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(ACTIVE_BUSINESS_KEY);
      if (val && val.trim()) return val.trim();
    }
  } catch {
    // ignore
  }
  return 'biz_default';
}

function recordMatchesBusiness(recordBusinessId: string | undefined | null, targetBusinessId: string): boolean {
  const effective = recordBusinessId && recordBusinessId.trim() ? recordBusinessId.trim() : 'biz_default';
  return effective === targetBusinessId;
}

export interface StoredDocketImage {
  id: string;
  businessId?: string;
  deliveryId: string;
  pageNumber: number;
  dataUrl: string;
  name: string;
  size: number;
  mimeType: string;
  createdAt: string;
}

export type PendingDocketUploadStatus =
  | 'awaiting_processing'
  | 'processing'
  | 'recovering_rows'
  | 'awaiting_manual_review'
  | 'failed';

export interface PendingDocketUploadPage {
  id: string;
  sourceFileId: string;
  dataUrl: string;
  name: string;
  sourceType: 'photo' | 'pdf';
  fileSize?: number;
  fileFormat?: string;
  textHint?: {
    rawText?: string;
    hasSelectableText?: boolean;
  };
}

export interface PendingDocketUpload {
  id: string;
  businessId?: string;
  dedupeKey: string;
  supplierHint: SupplierRuleId;
  pages: PendingDocketUploadPage[];
  status: PendingDocketUploadStatus;
  createdAt: string;
  updatedAt: string;
  retryCount: number;
  errorMessage?: string;
  extractedData?: ExtractedDocketResult;
  processedPages?: Array<{
    pageNumber: number;
    originalDataUrl: string;
    preprocessedDataUrl: string;
    width: number;
    height: number;
  }>;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> {
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db, _oldVersion, _newVersion, tx) {
        // Deliveries store
        let deliveryStore;
        if (!db.objectStoreNames.contains('deliveries')) {
          deliveryStore = db.createObjectStore('deliveries', { keyPath: 'id' });
        } else {
          deliveryStore = tx.objectStore('deliveries');
        }
        if (!deliveryStore.indexNames.contains('by_business')) {
          deliveryStore.createIndex('by_business', 'businessId');
        }

        // Docket high-resolution photos store
        let imageStore;
        if (!db.objectStoreNames.contains('docket_images')) {
          imageStore = db.createObjectStore('docket_images', { keyPath: 'id' });
          imageStore.createIndex('by_delivery', 'deliveryId');
          imageStore.createIndex('by_delivery_page', ['deliveryId', 'pageNumber']);
        } else {
          imageStore = tx.objectStore('docket_images');
        }
        if (!imageStore.indexNames.contains('by_business')) {
          imageStore.createIndex('by_business', 'businessId');
        }

        // Offline pending docket uploads queued for Gemini 4 Hydrogen OCR upon reconnect
        let queueStore;
        if (!db.objectStoreNames.contains('pending_docket_uploads')) {
          queueStore = db.createObjectStore('pending_docket_uploads', { keyPath: 'id' });
          queueStore.createIndex('by_status', 'status');
          queueStore.createIndex('by_dedupeKey', 'dedupeKey');
        } else {
          queueStore = tx.objectStore('pending_docket_uploads');
        }
        if (!queueStore.indexNames.contains('by_business')) {
          queueStore.createIndex('by_business', 'businessId');
        }
      },
    });
  }
  return dbPromise;
}

/**
 * Saves a delivery record to IndexedDB scoped to the active business
 */
export async function saveDeliveryToIndexedDb(delivery: Delivery): Promise<void> {
  try {
    const db = await getDb();
    const scoped: Delivery = {
      ...delivery,
      businessId: delivery.businessId || resolveCurrentBusinessId(),
    };
    await db.put('deliveries', scoped);
  } catch (error) {
    console.error('Failed to save delivery to IndexedDB:', error);
  }
}

/**
 * Retrieves a single delivery by ID from IndexedDB (strictly scoped to active business)
 */
export async function getDeliveryFromIndexedDb(id: string): Promise<Delivery | undefined> {
  try {
    const db = await getDb();
    const found = (await db.get('deliveries', id)) as Delivery | undefined;
    if (!found) return undefined;
    return recordMatchesBusiness(found.businessId, resolveCurrentBusinessId())
      ? found
      : undefined;
  } catch (error) {
    console.error('Failed to get delivery from IndexedDB:', error);
    return undefined;
  }
}

/**
 * Retrieves all stored deliveries from IndexedDB for the active business only
 */
export async function getAllDeliveriesFromIndexedDb(businessId?: string): Promise<Delivery[]> {
  try {
    const targetBiz = businessId || resolveCurrentBusinessId();
    const db = await getDb();
    const all = (await db.getAll('deliveries')) as Delivery[];
    return all.filter((d) => recordMatchesBusiness(d.businessId, targetBiz));
  } catch (error) {
    console.error('Failed to load deliveries from IndexedDB:', error);
    return [];
  }
}

/**
 * Deletes a delivery and all its attached docket images from IndexedDB
 */
export async function deleteDeliveryFromIndexedDb(id: string): Promise<void> {
  try {
    const db = await getDb();
    const tx = db.transaction(['deliveries', 'docket_images'], 'readwrite');
    await tx.objectStore('deliveries').delete(id);

    // Delete associated images
    const imageIndex = tx.objectStore('docket_images').index('by_delivery');
    let cursor = await imageIndex.openCursor(id);
    while (cursor) {
      await cursor.delete();
      cursor = await cursor.continue();
    }

    await tx.done;
  } catch (error) {
    console.error('Failed to delete delivery from IndexedDB:', error);
  }
}

/**
 * Stores a full-resolution docket page photo in IndexedDB scoped to active business
 */
export async function saveDocketImageToIndexedDb(image: StoredDocketImage): Promise<void> {
  try {
    const db = await getDb();
    await db.put('docket_images', {
      ...image,
      businessId: image.businessId || resolveCurrentBusinessId(),
    });
  } catch (error) {
    console.error('Failed to save docket image to IndexedDB:', error);
  }
}

/**
 * Retrieves all docket page photos for a specific delivery within the active business
 */
export async function getDocketImagesForDelivery(deliveryId: string): Promise<StoredDocketImage[]> {
  try {
    const targetBiz = resolveCurrentBusinessId();
    const db = await getDb();
    const index = db.transaction('docket_images').store.index('by_delivery');
    const images = (await index.getAll(deliveryId)) as StoredDocketImage[];
    return images
      .filter((img) => recordMatchesBusiness(img.businessId, targetBiz))
      .sort((a, b) => a.pageNumber - b.pageNumber);
  } catch (error) {
    console.error('Failed to retrieve docket images from IndexedDB:', error);
    return [];
  }
}

/**
 * Saves or updates a queued offline docket upload record in IndexedDB scoped to active business
 */
export async function savePendingDocketUpload(record: PendingDocketUpload): Promise<void> {
  const db = await getDb();
  await db.put('pending_docket_uploads', {
    ...record,
    businessId: record.businessId || resolveCurrentBusinessId(),
  });
}

/**
 * Retrieves a single queued offline docket upload by ID (strictly scoped to active business)
 */
export async function getPendingDocketUpload(
  id: string
): Promise<PendingDocketUpload | undefined> {
  const db = await getDb();
  const found = (await db.get('pending_docket_uploads', id)) as PendingDocketUpload | undefined;
  if (!found) return undefined;
  return recordMatchesBusiness(found.businessId, resolveCurrentBusinessId())
    ? found
    : undefined;
}

/**
 * Retrieves all queued offline docket uploads for the active business sorted newest-first
 */
export async function getAllPendingDocketUploads(
  businessId?: string
): Promise<PendingDocketUpload[]> {
  try {
    const targetBiz = businessId || resolveCurrentBusinessId();
    const db = await getDb();
    const all = (await db.getAll('pending_docket_uploads')) as PendingDocketUpload[];
    return all
      .filter((r) => recordMatchesBusiness(r.businessId, targetBiz))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (error) {
    console.error('Failed to load pending docket uploads from IndexedDB:', error);
    return [];
  }
}

/**
 * Deletes a queued offline docket upload from IndexedDB after operator review confirmation or cancellation
 */
export async function deletePendingDocketUpload(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('pending_docket_uploads', id);
}

/**
 * Clears IndexedDB records ONLY for the specified (or currently active) business,
 * preserving offline records belonging to all other businesses.
 */
export async function clearBusinessIndexedDb(businessId?: string): Promise<void> {
  try {
    const targetBiz = businessId || resolveCurrentBusinessId();
    const db = await getDb();
    const storeNames: Array<'deliveries' | 'docket_images' | 'pending_docket_uploads'> = [
      'deliveries',
      'docket_images',
    ];
    if (db.objectStoreNames.contains('pending_docket_uploads')) {
      storeNames.push('pending_docket_uploads');
    }
    const tx = db.transaction(storeNames, 'readwrite');
    for (const storeName of storeNames) {
      const store = tx.objectStore(storeName);
      let cursor = await store.openCursor();
      while (cursor) {
        const val = cursor.value as { businessId?: string };
        if (recordMatchesBusiness(val?.businessId, targetBiz)) {
          await cursor.delete();
        }
        cursor = await cursor.continue();
      }
    }
    await tx.done;
  } catch (error) {
    console.error('Failed to clear business IndexedDB records:', error);
  }
}

/**
 * Clears IndexedDB data for the active business (business-isolated replacement for global wipe).
 */
export async function clearAllIndexedDb(): Promise<void> {
  return clearBusinessIndexedDb();
}
