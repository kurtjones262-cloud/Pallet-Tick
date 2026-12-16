import { Delivery, DocketGroup } from '../types/delivery';
import { getPartVerificationState } from './storage';

export interface DocketGroupProgress {
  group: DocketGroup;
  memberDeliveries: Delivery[];
  docketCount: number;
  completedDockets: number;
  totalParts: number;
  receivedParts: number;
  requiredUnits: number;
  receivedUnits: number;
  pct: number;
}

export function buildDeliveryLookupMap(deliveries: Delivery[]): Map<string, Delivery> {
  const map = new Map<string, Delivery>();
  for (const d of deliveries) {
    map.set(d.id, d);
  }
  return map;
}

export function computeDocketGroupProgress(
  group: DocketGroup,
  deliveryMap: Map<string, Delivery>
): DocketGroupProgress {
  const memberDeliveries = (group.deliveryIds || [])
    .map((id) => deliveryMap.get(id))
    .filter((d): d is Delivery => Boolean(d));

  let totalParts = 0;
  let receivedParts = 0;
  let requiredUnits = 0;
  let receivedUnits = 0;
  let completedDockets = 0;

  for (const del of memberDeliveries) {
    const parts = del.parts || [];
    let delReceived = 0;
    for (const p of parts) {
      totalParts += 1;
      const vState = getPartVerificationState(p);
      requiredUnits += vState.requiredQty;
      receivedUnits += vState.receivedQty;
      if (p.status === 'received' || vState.receivedQty >= vState.requiredQty) {
        receivedParts += 1;
        delReceived += 1;
      }
    }
    if (del.status === 'completed' || (parts.length > 0 && delReceived === parts.length)) {
      completedDockets += 1;
    }
  }

  const pct = totalParts > 0 ? Math.round((receivedParts / totalParts) * 100) : 0;

  return {
    group,
    memberDeliveries,
    docketCount: memberDeliveries.length,
    completedDockets,
    totalParts,
    receivedParts,
    requiredUnits,
    receivedUnits,
    pct,
  };
}
