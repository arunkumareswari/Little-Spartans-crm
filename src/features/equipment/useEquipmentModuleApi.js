// API data for the Admin's equipment screen (Location Inventory, requests, history), under the names the screen already uses.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import {
  confirmEquipmentCheck as confirmCenterCheck,
  createEquipmentItem,
  fulfilEquipmentRequest,
  listEquipmentHistory,
  listEquipmentItems,
  listEquipmentRequests,
  raiseEquipmentRequest,
  listEquipmentStock,
  reviewEquipmentRequest as reviewRequest,
  removeEquipmentStock,
  setEquipmentStock,
  updateEquipmentItem,
} from '../../services/equipment';
import { listAllCenters } from '../../services/masterData';
import { conditionOf } from './equipmentAdapter';
import { useCoachPortalApi } from '../coach/useCoachPortalApi';

const TYPE = {
  NEW: 'New Equipment Required',
  ADDITIONAL: 'Additional Quantity Required',
  REPLACEMENT: 'Replacement Required',
  DAMAGED: 'Damaged Equipment',
  MISSING: 'Missing Equipment',
};
const STATUS = { PENDING_REVIEW: 'Pending Review', APPROVED: 'Approved', REJECTED: 'Rejected', FULFILLED: 'Fulfilled', CANCELLED: 'Cancelled' };
const ACTION = { 'equipment_stock.update': 'Stock Updated', 'equipment_stock.remove': 'Removed From Inventory', 'equipment_stock.check': 'Equipment Check Confirmed' };
const ROLE = { ADMIN: 'Admin', SUPER_COACH: 'Super Coach', COACH: 'Coach' };
const day = (value) => (value ? String(value).slice(0, 10) : '');
const short = (id) => id.slice(-4).toUpperCase();

/**
 * `role`: 'admin' (everything, fulfils requests), 'super_coach' (all stock, reviews requests; new item types and
 * fulfilment stay with the Admin) or 'coach' (own centre's stock and own requests).
 */
export function useEquipmentModuleApi(enabled, role = 'admin') {
  const isCoach = role === 'coach';
  const isSuperCoach = role === 'super_coach';
  const portal = useCoachPortalApi(enabled && isCoach);
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const stockQuery = useQuery({ queryKey: ['equipment', 'stock'], queryFn: listEquipmentStock, enabled });
  const requestsQuery = useQuery({ queryKey: ['equipment', 'requests'], queryFn: listEquipmentRequests, enabled });
  const itemsQuery = useQuery({ queryKey: ['equipment', 'items'], queryFn: listEquipmentItems, enabled });
  const historyQuery = useQuery({ queryKey: ['equipment', 'history'], queryFn: listEquipmentHistory, enabled: enabled && !isCoach });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters, enabled: enabled && !isCoach });

  // A coach's centre comes from their classes (the centre list is the Admin's).
  const coachCenters = useMemo(() => {
    const byId = new Map();
    (portal.mySchedules || []).forEach((s) => byId.set(s.locationId, s.location));
    (stockQuery.data || []).forEach((s) => byId.set(s.center.id, s.center.name));
    return [...byId.entries()].map(([id, name]) => ({ id, name }));
  }, [portal.mySchedules, stockQuery.data]);
  const centers = useMemo(() => (isCoach ? coachCenters : (centersQuery.data || []).filter((c) => c.status === 'ACTIVE')), [isCoach, coachCenters, centersQuery.data]);

  const data = useMemo(() => {
    const history = historyQuery.data || [];
    const equipment = (stockQuery.data || []).map((s) => ({
      id: `EQ-${short(s.center.id)}-${short(s.item.id)}`,
      centerId: s.center.id,
      itemId: s.item.id,
      name: s.item.name,
      category: s.item.category,
      location: s.center.name,
      totalQty: s.qtyGood + s.qtyNeedsMaintenance + s.qtyDamaged + s.qtyMissing,
      availableQty: s.qtyGood,
      damagedQty: s.qtyDamaged,
      missingQty: s.qtyMissing,
      condition: conditionOf(s),
      purchaseDate: s.purchaseDate || '',
      remarks: s.remarks || '',
      imageUrl: s.imageUrl || '',
      lastInspectionDate: day(s.lastVerifiedAt || s.updatedAt),
      lastUpdatedBy: s.updatedByName || '',
      history: history
        .filter((h) => h.center.id === s.center.id && h.item.id === s.item.id)
        .map((h) => ({ id: h.id, timestamp: h.at, action: ACTION[h.action] || h.action, details: h.reason || '', user: h.userName || 'Staff', role: ROLE[h.userRole] || '' })),
    }));
    const equipmentReports = (requestsQuery.data || []).map((r) => ({
      id: `EQREQ-${r.id.slice(-6).toUpperCase()}`,
      uuid: r.id,
      coachName: r.coach.name,
      coachId: r.coach.id,
      location: r.center.name,
      equipmentName: r.item.name,
      equipmentId: `ITEM-${short(r.item.id)}`,
      category: r.item.category,
      requestType: TYPE[r.type] || r.type,
      requiredQty: r.approvedQty || r.qty,
      remarks: r.notes || '',
      status: STATUS[r.status] || r.status,
      submittedBy: r.coach.name,
      submissionDate: day(r.createdAt),
      createdAt: r.createdAt,
      superCoachReview: r.reviewedAt
        ? { reviewer: 'Super Coach', role: 'Super Coach', timestamp: r.reviewedAt, notes: r.reviewNote || '', action: r.status === 'REJECTED' ? 'Rejected' : 'Approved' }
        : null,
      history: [],
    }));
    return { equipment, equipmentReports, locations: centers.map((c) => ({ id: c.id, name: c.name })), coaches: isCoach && portal.coachProfile.id ? [{ id: portal.coachProfile.id, name: portal.coachProfile.name, center: centers[0]?.name || portal.coachProfile.center }] : [] };
  }, [stockQuery.data, requestsQuery.data, historyQuery.data, centers, isCoach, portal.coachProfile]);

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    } finally {
      await qc.invalidateQueries({ queryKey: ['equipment'] });
    }
  };

  /** The form's total, available, damaged and missing; whatever is left over needs maintenance. */
  const stockBody = (form, reason) => {
    const total = Number(form.totalQty) || 0;
    const good = Number(form.availableQty) || 0;
    const damaged = Number(form.damagedQty) || 0;
    const missing = Number(form.missingQty) || 0;
    const maintenance = total - good - damaged - missing;
    if (maintenance < 0) throw new Error('Available, damaged and missing cannot add up to more than the total.');
    return {
      confirm: true,
      reason,
      qtyGood: good,
      qtyNeedsMaintenance: maintenance,
      qtyDamaged: damaged,
      qtyMissing: missing,
      purchaseDate: form.purchaseDate || null,
      remarks: form.remarks?.trim() || null,
      imageUrl: form.imageUrl?.trim() || null,
      verified: true,
    };
  };

  const centerId = (name) => {
    const center = centers.find((c) => c.name === name);
    if (!center) throw new Error('Choose a location.');
    return center.id;
  };

  return {
    data,
    loadError: stockQuery.error || requestsQuery.error || centersQuery.error || null,
    addEquipmentItem: (form) =>
      run(async () => {
        const body = stockBody(form, 'Added to the location inventory');
        const target = centerId(form.location);
        const name = form.name.trim();
        let item = (itemsQuery.data || []).find((i) => i.name.toLowerCase() === name.toLowerCase());
        if (!item && isSuperCoach) throw new Error(`${name} is not in the equipment list yet. Ask the Admin to add it first.`);
        if (!item) item = await createEquipmentItem({ name, category: form.category });
        if (data.equipment.some((e) => e.centerId === target && e.itemId === item.id)) {
          throw new Error(`${item.name} is already in this location. Edit that row instead.`);
        }
        await setEquipmentStock(target, item.id, body);
      }, `${form.name.trim()} added to ${form.location}.`),
    updateEquipmentItem: (id, form, reason) => {
      const row = data.equipment.find((e) => e.id === id);
      return run(async () => {
        if (form.location !== row.location) throw new Error('Stock cannot move between locations here. Remove it and add it at the other location.');
        const body = stockBody(form, reason);
        if (form.name.trim() !== row.name || form.category !== row.category) {
          if (isSuperCoach) throw new Error('Only the Admin can rename an equipment item or change its category.');
          await updateEquipmentItem(row.itemId, { name: form.name.trim(), category: form.category });
        }
        await setEquipmentStock(row.centerId, row.itemId, body);
      }, `${form.name.trim()} updated.`);
    },
    deleteEquipmentItem: (id) => {
      const row = data.equipment.find((e) => e.id === id);
      return run(() => removeEquipmentStock(row.centerId, row.itemId, { confirm: true, reason: isSuperCoach ? 'Removed by the Super Coach' : 'Removed by the Admin' }), `${row.name} removed from ${row.location}.`);
    },
    /** Coach: a requirement or damage report from the request form. */
    submitEquipmentRequest: (payload) => {
      const row = data.equipment.find((e) => e.id === payload.equipmentId);
      const item = row ? { id: row.itemId } : (itemsQuery.data || []).find((i) => i.name.toLowerCase() === payload.equipmentName.toLowerCase());
      const type = Object.keys(TYPE).find((k) => TYPE[k] === payload.requestType) || 'NEW';
      const center = centers.find((c) => c.name === payload.location) || centers[0];
      return run(async () => {
        if (!item) throw new Error(`${payload.equipmentName} is not in the equipment list yet. Ask the Admin to add it first.`);
        if (!center) throw new Error('No centre found for your classes.');
        const count = type === 'DAMAGED' ? payload.damagedCount : type === 'MISSING' ? payload.missingCount : payload.requiredQty;
        await raiseEquipmentRequest({ centerId: center.id, itemId: item.id, type, qty: Math.max(1, Number(count) || Number(payload.requiredQty) || 1), ...(payload.remarks?.trim() ? { notes: payload.remarks.trim() } : {}) });
      }, 'Request sent. The Super Coach will review it.');
    },
    /** Coach: the equipment of their centre was checked on site today. */
    confirmEquipmentCheck: (location) => {
      const center = centers.find((c) => c.name === location) || centers[0];
      return run(async () => {
        if (!center) throw new Error('No centre found for your classes.');
        await confirmCenterCheck(center.id);
      }, `Equipment check confirmed for ${center?.name || 'your centre'}.`);
    },
    /** Super Coach: the review form's Approved or Rejected (the note is kept with the request). */
    reviewEquipmentRequest: (id, review) => {
      if (!isSuperCoach) {
        addToast('Equipment requests are approved or rejected by the Super Coach.', 'warning');
        return { success: false };
      }
      const request = data.equipmentReports.find((r) => r.id === id);
      const decision = { Approved: 'APPROVE', Rejected: 'REJECT' }[review.status];
      if (!decision) {
        addToast('Choose Approved or Rejected. The Admin marks requests as fulfilled.', 'warning');
        return { success: false };
      }
      const note = review.notes?.trim();
      return run(
        () => reviewRequest(request.uuid, { decision, ...(note ? { note } : {}) }),
        decision === 'APPROVE' ? `Request for ${request.equipmentName} approved.` : `Request for ${request.equipmentName} rejected.`,
      );
    },
    fulfillEquipmentRequest: (id) => {
      if (isSuperCoach) {
        addToast('The Admin marks requests as fulfilled once the equipment reaches the centre.', 'warning');
        return { success: false };
      }
      const request = data.equipmentReports.find((r) => r.id === id);
      return run(() => fulfilEquipmentRequest(request.uuid), `${request.equipmentName} fulfilled. Stock at ${request.location} updated.`);
    },
  };
}
