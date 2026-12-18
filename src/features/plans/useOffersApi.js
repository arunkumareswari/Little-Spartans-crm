// API data and actions of the Offers tab (Fees & Payments).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { activateOffer, archiveOffer, createOffer, listOffers, offerStats, updateOffer } from '../../services/offers';
import { listPlans } from '../../services/membershipPlans';

export function useOffersApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const offersQuery = useQuery({ queryKey: ['offers'], queryFn: () => listOffers() });
  const statsQuery = useQuery({ queryKey: ['offers', 'stats'], queryFn: offerStats });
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
    stats: new Map((statsQuery.data || []).map((x) => [x.offerId, x])),
    offers: offersQuery.data || [],
    plans: (plansQuery.data || []).filter((p) => p.status === 'ACTIVE'),
    allPlans: plansQuery.data || [],
    isLoading: offersQuery.isLoading,
    error: offersQuery.error || null,
    create: (body) => run(() => createOffer(body), 'Offer added.'),
    update: (id, body) => run(() => updateOffer(id, body), 'Offer updated.'),
    archive: (id) => run(() => archiveOffer(id), 'Offer stopped. It no longer applies to new payments.'),
    activate: (id) => run(() => activateOffer(id), 'Offer started again.'),
  };
}
