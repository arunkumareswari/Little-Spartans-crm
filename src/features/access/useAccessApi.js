// Access Management data under the names the screen uses. Passwords are never set or seen here: people get links.
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { inviteUser, listAllUsers, loginLink, listAuditTrail, listRolePermissions, updateUser } from '../../services/access';
import { listAllCenters } from '../../services/masterData';
import { listAssignments } from '../../services/sessions';
import { todayLocalIso } from '../scheduling/batchAdapter';
import { addDaysIso } from '../scheduling/sessionAdapter';
import { ROLE_LABEL, auditSentence, when } from './auditText';
import { toPermissionMatrix } from './permissionModules';

const ROLE_KEY = { ADMIN: 'admin', SUPER_COACH: 'super_coach', COACH: 'coach', PARENT: 'parent' };
const API_ROLE = { super_admin: 'ADMIN', admin: 'ADMIN', super_coach: 'SUPER_COACH', coach: 'COACH' };
const STATUS = { ACTIVE: 'Active', INVITED: 'Pending', SUSPENDED: 'Suspended' };
const AVATAR = { super_coach: 'bg-amber-600', coach: 'bg-[#F4510B]', parent: 'bg-emerald-600', admin: 'bg-sky-600' };
const MAIN_ROLE = ['ADMIN', 'SUPER_COACH', 'COACH', 'PARENT'];

export function useAccessApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const today = todayLocalIso();
  const until = addDaysIso(today, 30);
  const usersQuery = useQuery({ queryKey: ['access', 'users'], queryFn: listAllUsers });
  const grantsQuery = useQuery({ queryKey: ['access', 'permissions'], queryFn: listRolePermissions });
  const trailQuery = useQuery({ queryKey: ['access', 'trail'], queryFn: () => listAuditTrail(true) });
  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const assignmentsQuery = useQuery({ queryKey: ['sessions', 'assignments', today, until], queryFn: () => listAssignments(today, until) });
  /** The link to hand to a person who was just invited. */
  const [inviteLink, setInviteLink] = useState(null);

  const centerNames = useMemo(() => (centersQuery.data || []).filter((c) => c.status === 'ACTIVE').map((c) => c.name), [centersQuery.data]);

  const users = useMemo(() => {
    const placesOf = new Map();
    for (const a of assignmentsQuery.data || []) {
      const name = a.session?.center?.name;
      if (!name) continue;
      const key = a.coach.name;
      if (!placesOf.has(key)) placesOf.set(key, new Set());
      placesOf.get(key).add(name);
    }
    // Staff logins only: parents' accounts belong to the kid's record.
    return (usersQuery.data || []).filter((u) => MAIN_ROLE.some((r) => r !== 'PARENT' && u.roles.includes(r))).map((u) => {
      const role = ROLE_KEY[MAIN_ROLE.find((r) => u.roles.includes(r))] || 'parent';
      // Admins and Super Coaches see every location; a coach sees where they are assigned.
      const locations = role === 'admin' || role === 'super_coach' ? centerNames : role === 'coach' ? [...(placesOf.get(u.fullName) || [])] : [];
      return {
        id: u.id,
        code: `USR-${u.id.replace(/-/g, '').slice(-6).toUpperCase()}`, // what people read; `id` stays the server key
        name: u.fullName,
        email: u.email || '',
        phone: u.phoneE164 || '',
        role,
        roles: u.roles,
        locations,
        status: STATUS[u.status],
        lastLogin: when(u.lastLoginAt),
        createdAt: when(u.createdAt),
        twoFactorEnabled: u.mfaEnabled,
        avatarBg: AVATAR[role],
        notes: '',
        passwordStatus: u.status === 'INVITED' ? 'Reset Required' : 'Set',
      };
    });
  }, [usersQuery.data, assignmentsQuery.data, centerNames]);

  const activityLogs = useMemo(
    () =>
      (trailQuery.data || []).map((entry) => ({
        id: entry.id,
        user: entry.actorName || 'System',
        role: ROLE_KEY[entry.actorRole] || 'admin',
        action: `${auditSentence(entry.action)}${entry.reason ? ` (${entry.reason})` : ''}`,
        location: ROLE_LABEL[entry.actorRole] || 'System',
        timestamp: when(entry.createdAt),
        status: entry.action.includes('fail') || entry.action.includes('lock') ? 'Failed' : 'Success',
      })),
    [trailQuery.data],
  );

  const permissionMatrix = useMemo(() => toPermissionMatrix(grantsQuery.data || []), [grantsQuery.data]);

  const run = async (call, message) => {
    try {
      await call();
      if (message) addToast(message, 'success');
      return true;
    } catch (error) {
      addToast(error.message, 'error');
      return false;
    } finally {
      await qc.invalidateQueries({ queryKey: ['access'] });
    }
  };

  return {
    users,
    centerNames,
    activityLogs,
    permissionMatrix,
    loadError: usersQuery.error || grantsQuery.error || trailQuery.error || centersQuery.error || null,
    inviteLink,
    dismissInviteLink: () => setInviteLink(null),
    invite: ({ name, email, phone, role }) => {
      // A coach needs a coach profile, which only Coach Management > Coaches creates (login included).
      if (role === 'coach') {
        addToast('Add coaches from Coach Management > Coaches.', 'warning');
        return Promise.resolve(false);
      }
      if (!API_ROLE[role]) {
        addToast('Parent accounts are created when a kid is enrolled.', 'warning');
        return Promise.resolve(false);
      }
      return run(async () => {
        const { inviteUrl } = await inviteUser({ email, fullName: name, phone: phone || null, roles: [API_ROLE[role]] });
        setInviteLink({ name, url: inviteUrl });
      }, `${name} invited. Copy the link and send it to them.`);
    },
    /** A link to copy and send: invite for someone not set up yet, else a password reset. */
    sendLink: (user) =>
      run(async () => {
        const { url, kind } = await loginLink(user.id);
        setInviteLink({ name: user.name, url, label: kind === 'RESET' ? 'Password reset link' : 'Invite link' });
      }, `Link ready for ${user.name}. Copy it and send it to them.`),
    changeRole: (user, role) => {
      if (!API_ROLE[role] || user.role === 'parent') {
        addToast('Parent accounts are managed from enrolment, not here.', 'warning');
        return Promise.resolve(false);
      }
      if (!window.confirm(`Change ${user.name}'s role? They will be signed out.`)) return Promise.resolve(false);
      return run(() => updateUser(user.id, { roles: [API_ROLE[role]], confirm: true, reason: 'Role changed in Access Management' }), `Role of ${user.name} updated.`);
    },
    /** `changes` holds only what the Admin edited: name, email, phone. A new email signs the person out. */
    updateDetails: (user, changes) => {
      if (user.role === 'parent') {
        addToast('Parent details are changed from the kid record.', 'warning');
        return Promise.resolve(false);
      }
      if (changes.email !== undefined && !window.confirm(`Change ${user.name}'s email? They will sign in with the new one.`)) return Promise.resolve(false);
      const body = {
        ...(changes.name !== undefined ? { fullName: changes.name } : {}),
        ...(changes.email !== undefined ? { email: changes.email } : {}),
        ...(changes.phone !== undefined ? { phone: changes.phone || null } : {}),
      };
      return run(() => updateUser(user.id, { ...body, confirm: true, reason: 'Details changed in Access Management' }), `Details of ${user.name} updated.`);
    },
    setStatus: (user, active, reason) =>
      run(
        () => updateUser(user.id, { status: active ? 'ACTIVE' : 'SUSPENDED', confirm: true, reason: reason?.trim() || (active ? 'Reactivated by the Admin' : 'Suspended by the Admin') }),
        `Account for ${user.name} ${active ? 'has been reactivated' : 'is now Suspended'}.`,
      ),
  };
}
