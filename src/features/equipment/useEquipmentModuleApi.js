// API data for the Admin's equipment screen (Location Inventory, requests, history), under the names the screen already uses.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import {
  createEquipmentItem,
  fulfilEquipmentRequest,
  listEquipmentHistory,
  listEquipmentItems,
  listEquipmentRequests,
  listEquipmentStock,
  removeEquipmentStock,
  setEquipmentStock,
  updateEquipmentItem,
} from '../../services/equipment';
import { listAllCenters } from '../../services/masterData';
import { conditionOf } from './equipmentAdapter';

const TYPE = {
  NEW: 'New Equipment Required',
  ADDITIONAL: 'Additional Quantity Required',
  REPLACEMENT: 'Replacement Required',
  DAMAGED: 'Damaged Equipment',
  MISSING: 'Missing Equipment',
};
const STATUS = { PENDING_REVIEW: 'Pending Review', APPROVED: 'Approved', REJECTED: 'Rejected', FULFILLED: 'Fulfilled', CANCELLED: 'Cancelled' };
const ACTION = { 'equipment_stock.update': 'Stock Updated', 'equipment_stock.remove': 'Removed From Inventory' };
const ROLE = { ADMIN: 'Admin', SUPER_COACH: 'Super Coach', COACH: 'Coach' };
const day = (value) => (value ? String(value).slice(0, 10) : '');
const short = (id) => id.slice(-4).toUpperCase();

export function useEquipmentModuleApi(enabled) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const stockQuery = useQuery({ queryKey: ['equipment', 'stock'], queryFn: listEquipmentStock, enabled });
  const requestsQuery = useQuery({ queryKey: ['equipment', 'requests'], queryFn: listEquipmentRequests, enabled });
  const itemsQuery = useQuery({ queryKey: ['equipment', 'items'], queryFn: listEquipmentItems, enabled });
  const historyQuery = useQuery({ queryKey: ['equipment', 'history'], queryFn: listEquipmentHistory, enabled });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters, enabled });

  const centers = useMemo(() => (centersQuery.data || []).filter((c) => c.status === 'ACTIVE'), [centersQuery.data]);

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
    return { equipment, equipmentReports, locations: centers.map((c) => ({ id: c.id, name: c.name })), coaches: [] };
  }, [stockQuery.data, requestsQuery.data, historyQuery.data, centers]);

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
          await updateEquipmentItem(row.itemId, { name: form.name.trim(), category: form.category });
        }
        await setEquipmentStock(row.centerId, row.itemId, body);
      }, `${form.name.trim()} updated.`);
    },
    deleteEquipmentItem: (id) => {
      const row = data.equipment.find((e) => e.id === id);
      return run(() => removeEquipmentStock(row.centerId, row.itemId, { confirm: true, reason: 'Removed by the Admin' }), `${row.name} removed from ${row.location}.`);
    },
    reviewEquipmentRequest: () => {
      addToast('Equipment requests are approved or rejected by the Super Coach.', 'warning');
      return { success: false };
    },
    fulfillEquipmentRequest: (id) => {
      const request = data.equipmentReports.find((r) => r.id === id);
      return run(() => fulfilEquipmentRequest(request.uuid), `${request.equipmentName} fulfilled. Stock at ${request.location} updated.`);
    },
  };
}
