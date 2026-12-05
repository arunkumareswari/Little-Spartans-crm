export const REQUEST_TYPES = ['NEW', 'ADDITIONAL', 'REPLACEMENT', 'DAMAGED', 'MISSING'] as const;
export type EquipmentRequestType = (typeof REQUEST_TYPES)[number];
export const REQUEST_STATUSES = ['PENDING_REVIEW', 'APPROVED', 'REJECTED', 'FULFILLED', 'CANCELLED'] as const;
export type EquipmentRequestStatus = (typeof REQUEST_STATUSES)[number];

export interface EquipmentItem {
  id: string;
  name: string;
  category: string;
  unit: string;
  status: 'ACTIVE' | 'INACTIVE';
}

export interface Quantities {
  qtyGood: number;
  qtyNeedsMaintenance: number;
  qtyDamaged: number;
  qtyMissing: number;
}

export interface StockDetails {
  purchaseDate?: string | null | undefined;
  remarks?: string | null | undefined;
  imageUrl?: string | null | undefined;
}

export interface StockHistoryEntry {
  id: string;
  at: Date;
  action: string;
  userName: string | null;
  userRole: string | null;
  reason: string | null;
  center: { id: string; name: string };
  item: { id: string; name: string };
}

export interface StockView extends Quantities {
  purchaseDate: string | null;
  remarks: string | null;
  imageUrl: string | null;
  updatedByName: string | null;
  center: { id: string; name: string };
  item: { id: string; name: string; category: string; unit: string };
  lastVerifiedAt: Date | null;
  updatedAt: Date;
}

export interface RequestRecord {
  id: string;
  centerId: string;
  coachId: string;
  itemId: string;
  type: EquipmentRequestType;
  qty: number;
  approvedQty: number | null;
  status: EquipmentRequestStatus;
}

export interface RequestView {
  id: string;
  type: EquipmentRequestType;
  qty: number;
  approvedQty: number | null;
  notes: string | null;
  status: EquipmentRequestStatus;
  reviewNote: string | null;
  createdAt: Date;
  reviewedAt: Date | null;
  fulfilledAt: Date | null;
  item: { id: string; name: string; category: string };
  center: { id: string; name: string };
  coach: { id: string; code: string; name: string };
}

export interface RequestFilter {
  centerId?: string | undefined;
  coachId?: string | undefined;
  status?: EquipmentRequestStatus | undefined;
}

export interface NewRequest {
  centerId: string;
  coachId: string;
  itemId: string;
  type: EquipmentRequestType;
  qty: number;
  notes: string | null;
}
