// The Settings Activity History tab: the server's audit trail in plain words. `show`: 'changes' or 'logins'.
import { useQuery } from '@tanstack/react-query';
import { listAuditTrail } from '../../services/access';
import { ROLE_LABEL, auditSentence } from './auditText';

export function useSettingsAuditApi(show) {
  const logins = show === 'logins';
  const query = useQuery({ queryKey: ['access', 'trail', show], queryFn: () => listAuditTrail(logins) });
  const logs = (query.data || [])
    .filter((entry) => !logins || entry.action.startsWith('auth.'))
    .map((entry) => ({
      id: entry.id,
      timestamp: entry.createdAt,
      user: entry.actorName || 'System',
      role: ROLE_LABEL[entry.actorRole] || '',
      action: auditSentence(entry.action, entry.subject),
      reason: entry.reason || '',
    }));
  return { logs, isLoading: query.isPending, loadError: query.error };
}
