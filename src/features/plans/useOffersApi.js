// API data and actions of the Offers tab (Fees & Payments).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { activateOffer, archiveOffer, createOffer, listOffers, updateOffer } from '../../services/offers';
import { listPlans } from '../../services/membershipPlans';

export function useOffersApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const offersQuery = useQuery({ queryKey: ['offers'], queryFn: () => listOffers() });
  const plansQuery = useQuery({ queryKey: ['membership-plans'], queryFn: () => listPlans() });

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      await qc.invalidateQueries({ queryKey: ['offers'] });
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    }
  };

  return {
    offers: offersQuery.data || [],
    plans: (plansQuery.data || []).filter((p) => p.status === 'ACTIVE'),
    allPlans: plansQuery.data || [],
    isLoading: offersQuery.isLoading,
    error: offersQuery.error || null,
    create: (body) => run(() => createOffer(body), 'Offer added.'),
    update: (id, body) => run(() => updateOffer(id, body), 'Offer updated.'),
    archive: (id, reason) => run(() => archiveOffer(id, reason), 'Offer archived. It stops applying to new sales.'),
    activate: (id, reason) => run(() => activateOffer(id, reason), 'Offer is active again.'),
  };
}
