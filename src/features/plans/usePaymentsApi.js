// API data and actions of the Payments screen and the kid profile's Payments tab.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getPaymentSummary, listPayments, recordPayment, updatePayment, voidPayment } from '../../services/payments';

export const METHOD_LABEL = { CASH: 'Cash', UPI: 'UPI', CARD: 'Card', BANK_TRANSFER: 'Bank Transfer', CHEQUE: 'Cheque' };

/** "2026-12" → "Dec 2026" */
export function monthLabel(ym) {
  if (!ym) return '';
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleString('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}
/** "2026-12" → "Dec 26": short, for the months a payment covers. */
export const shortMonthLabel = (ym) => monthLabel(ym).replace(/ \d{2}(\d{2})$/, ' $1');
export const periodLabel = (p) => (p.periodFrom === p.periodTo ? shortMonthLabel(p.periodFrom) : `${shortMonthLabel(p.periodFrom)} – ${shortMonthLabel(p.periodTo)}`);

export const usePaymentSummary = (month) =>
  useQuery({ queryKey: ['payments', 'summary', month], queryFn: () => getPaymentSummary(month), placeholderData: (prev) => prev });

export function usePaymentsApi(filter = {}) {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['payments', filter], queryFn: () => listPayments(filter), placeholderData: (prev) => prev });

  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      await qc.invalidateQueries({ queryKey: ['payments'] });
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false, error: error.message };
    }
  };

  return {
    payments: query.data?.items || [],
    total: query.data?.total || 0,
    collectedInr: query.data?.collectedInr || 0,
    isLoading: query.isLoading,
    error: query.error || null,
    record: (body) => run(() => recordPayment(body), 'Payment recorded.'),
    edit: (id, body) => run(() => updatePayment(id, body), 'Payment updated.'),
    voidIt: (id, reason) => run(() => voidPayment(id, reason), 'Payment voided. It stays on record.'),
  };
}
