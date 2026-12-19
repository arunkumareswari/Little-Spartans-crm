// API data and actions of the Membership Plans tab (Fees & Payments).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { activatePlan, archivePlan, createPlan, deletePlan, listPlans, updatePlan } from '../../services/membershipPlans';

export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** "Rs 3,000" for whole rupees. */
export const rupees = (n) => `Rs ${Number(n || 0).toLocaleString('en-IN')}`;

export const durationLabel = (months) => (months === 1 ? '1 month' : `${months} months`);

export function useMembershipPlansApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['membership-plans'], queryFn: () => listPlans() });

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      await qc.invalidateQueries({ queryKey: ['membership-plans'] });
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    }
  };

  return {
    plans: query.data || [],
    isLoading: query.isLoading,
    error: query.error || null,
    create: (body) => run(() => createPlan(body), 'Plan added.'),
    update: (id, body) => run(() => updatePlan(id, body), 'Plan updated.'),
    archive: (id, reason) => run(() => archivePlan(id, reason), 'Plan deactivated. It is hidden from new sales.'),
    remove: (id, reason) => run(() => deletePlan(id, reason), 'Plan deleted.'),
    activate: (id, reason) => run(() => activatePlan(id, reason), 'Plan is active again.'),
  };
}
