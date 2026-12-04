// Equipment API <-> the shapes the equipment screens use.
export const REQUEST_TYPE_LABEL = {
  NEW: 'New equipment',
  ADDITIONAL: 'Additional quantity',
  REPLACEMENT: 'Replacement',
  DAMAGED: 'Damaged equipment',
  MISSING: 'Missing equipment',
};
export const REQUEST_STATUS_LABEL = {
  PENDING_REVIEW: 'Pending Review',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  FULFILLED: 'Fulfilled',
  CANCELLED: 'Cancelled',
};
export const STATUS_STYLE = {
  PENDING_REVIEW: 'bg-amber-50 text-amber-700 border-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  FULFILLED: 'bg-purple-50 text-purple-700 border-purple-200',
  CANCELLED: 'bg-slate-100 text-slate-600 border-slate-200',
};

/** The worst condition present decides the badge (missing, then damaged, then needs maintenance). */
export function conditionOf(s) {
  if (s.qtyMissing > 0) return 'Missing';
  if (s.qtyDamaged > 0) return 'Damaged';
  if (s.qtyNeedsMaintenance > 0) return 'Needs Maintenance';
  return 'Good';
}

export function toUiStock(s) {
  return {
    key: `${s.center.id}:${s.item.id}`,
    centerId: s.center.id,
    center: s.center.name,
    itemId: s.item.id,
    name: s.item.name,
    category: s.item.category,
    unit: s.item.unit,
    good: s.qtyGood,
    maintenance: s.qtyNeedsMaintenance,
    damaged: s.qtyDamaged,
    missing: s.qtyMissing,
    total: s.qtyGood + s.qtyNeedsMaintenance + s.qtyDamaged + s.qtyMissing,
    condition: conditionOf(s),
    lastVerifiedAt: s.lastVerifiedAt,
  };
}

export function toUiRequest(r) {
  return {
    id: r.id,
    type: r.type,
    typeLabel: REQUEST_TYPE_LABEL[r.type] || r.type,
    qty: r.qty,
    approvedQty: r.approvedQty,
    notes: r.notes || '',
    status: r.status,
    statusLabel: REQUEST_STATUS_LABEL[r.status] || r.status,
    reviewNote: r.reviewNote || '',
    createdAt: r.createdAt,
    item: r.item.name,
    itemId: r.item.id,
    category: r.item.category,
    center: r.center.name,
    centerId: r.center.id,
    coach: r.coach.name,
    coachCode: r.coach.code,
  };
}

export const stockBody = (form, reason, verified) => ({
  confirm: true,
  reason,
  qtyGood: Number(form.good),
  qtyNeedsMaintenance: Number(form.maintenance),
  qtyDamaged: Number(form.damaged),
  qtyMissing: Number(form.missing),
  ...(verified ? { verified: true } : {}),
});
