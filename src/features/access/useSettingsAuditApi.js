// The Settings Activity History tab (changes and sign-ins): the server's audit trail in the columns the table shows.
import { useQuery } from '@tanstack/react-query';
import { listAuditTrail } from '../../services/access';
import { ROLE_LABEL, auditSentence } from './auditText';

export function useSettingsAuditApi(enabled) {
  const query = useQuery({ queryKey: ['access', 'trail', 'changes'], queryFn: () => listAuditTrail(true), enabled });
  const logs = (query.data || []).map((entry) => ({
    id: entry.id,
    timestamp: entry.createdAt,
    user: entry.actorName || 'System',
    role: ROLE_LABEL[entry.actorRole] || '',
    category: auditSentence(entry.entityType),
    action: auditSentence(entry.action),
    field: entry.reason || '—',
    // Changed values stay in the database: some are personal details.
    oldValue: '—',
    newValue: '—',
    status: 'Recorded',
    ipAddress: entry.ip || '',
  }));
  return { logs, loadError: query.error };
}
