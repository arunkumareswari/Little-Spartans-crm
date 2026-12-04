// Data and actions of the equipment screens, backed by the API.
// Every action resolves to true on success and shows its own error toast, so the screens keep their handlers simple.
import { useCallback, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { listAllCenters } from '../../services/masterData';
import {
  cancelEquipmentRequest,
  createEquipmentItem,
  fulfilEquipmentRequest,
  listEquipmentItems,
  listEquipmentRequests,
  listEquipmentStock,
  raiseEquipmentRequest,
  reviewEquipmentRequest,
  setEquipmentStock,
  updateEquipmentItem,
} from '../../services/equipment';
import { stockBody, toUiRequest, toUiStock } from './equipmentAdapter';

export function useEquipmentApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const stockQuery = useQuery({ queryKey: ['equipment', 'stock'], queryFn: listEquipmentStock });
  const requestsQuery = useQuery({ queryKey: ['equipment', 'requests'], queryFn: listEquipmentRequests });
  const itemsQuery = useQuery({ queryKey: ['equipment', 'items'], queryFn: listEquipmentItems });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });

  const stock = useMemo(() => (stockQuery.data || []).map(toUiStock), [stockQuery.data]);
  const requests = useMemo(() => (requestsQuery.data || []).map(toUiRequest), [requestsQuery.data]);
  const items = useMemo(() => itemsQuery.data || [], [itemsQuery.data]);
  const centers = useMemo(() => (centersQuery.data || []).filter((c) => c.status === 'ACTIVE'), [centersQuery.data]);

  const act = useCallback(
    async (call, message) => {
      try {
        await call();
      } catch (error) {
        addToast(error.message || 'Something went wrong. Please try again.', 'error');
        return false;
      }
      await qc.invalidateQueries({ queryKey: ['equipment'] });
      addToast(message, 'success');
      return true;
    },
    [addToast, qc],
  );

  /** Sets the counts of one item at one centre (a reason is required). */
  const adjustStock = useCallback(
    (row, form, reason, verified) => act(() => setEquipmentStock(row.centerId, row.itemId, stockBody(form, reason, verified)), `${row.name} at ${row.center} updated.`),
    [act],
  );

  /** Approves (optionally with another quantity) or rejects (note required). */
  const review = useCallback(
    (request, { approve, approvedQty, note }) =>
      act(
        () => reviewEquipmentRequest(request.id, { decision: approve ? 'APPROVE' : 'REJECT', ...(approve && approvedQty ? { approvedQty: Number(approvedQty) } : {}), ...(note ? { note } : {}) }),
        approve ? `Request for ${request.item} approved.` : `Request for ${request.item} rejected.`,
      ),
    [act],
  );

  /** Admin: adds an equipment type, or edits one (name, category, unit, ACTIVE/INACTIVE). */
  const saveItem = useCallback(
    (form, original) => {
      const body = { name: form.name.trim(), category: form.category.trim(), unit: form.unit.trim() || 'pcs' };
      if (!original) return act(() => createEquipmentItem(body), `${body.name} added to the equipment list.`);
      const changes = Object.fromEntries(Object.entries(body).filter(([k, v]) => v !== original[k]));
      if (Object.keys(changes).length === 0) return Promise.resolve(true);
      return act(() => updateEquipmentItem(original.id, changes), `${body.name} saved.`);
    },
    [act],
  );
  const setItemActive = useCallback(
    (item, active) => act(() => updateEquipmentItem(item.id, { status: active ? 'ACTIVE' : 'INACTIVE' }), `${item.name} ${active ? 'activated' : 'deactivated'}.`),
    [act],
  );

  /** Admin: marks an approved request fulfilled; the centre stock goes up. */
  const fulfil = useCallback((request) => act(() => fulfilEquipmentRequest(request.id), `${request.item} fulfilled. Stock at ${request.center} updated.`), [act]);

  /** Coach: asks for equipment for a centre they work at. */
  const raise = useCallback(
    (form) =>
      act(
        () => raiseEquipmentRequest({ centerId: form.centerId, itemId: form.itemId, type: form.type, qty: Number(form.qty), ...(form.notes.trim() ? { notes: form.notes.trim() } : {}) }),
        'Request sent. The Super Coach will review it.',
      ),
    [act],
  );
  /** Coach: withdraws a request that is still pending. */
  const cancel = useCallback((request) => act(() => cancelEquipmentRequest(request.id), `Request for ${request.item} cancelled.`), [act]);

  return {
    stock,
    requests,
    items,
    centers,
    loading: stockQuery.isLoading || requestsQuery.isLoading,
    loadError: stockQuery.error || requestsQuery.error || itemsQuery.error || null,
    adjustStock,
    review,
    saveItem,
    setItemActive,
    fulfil,
    raise,
    cancel,
  };
}
