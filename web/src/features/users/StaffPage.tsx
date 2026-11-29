import { Plus, Search, ShieldCheck, ShieldOff } from 'lucide-react';
import { useDeferredValue, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { PageHeader } from '../../components/ui/PageHeader';
import { Spinner } from '../../components/ui/Spinner';
import { EmptyState, ErrorState } from '../../components/ui/States';
import { useCurrentUser } from '../auth/api';
import { ROLE_LABEL, useResendInvite, useUpdateUser, useUsers, type UserStatus, type UserSummary } from './api';
import { ConfirmChangeDialog } from './ConfirmChangeDialog';
import { InviteStaffDialog } from './InviteStaffDialog';

const STATUS_STYLE: Record<UserStatus, string> = {
  ACTIVE: 'bg-emerald-100 text-emerald-900',
  INVITED: 'bg-amber-100 text-amber-900',
  SUSPENDED: 'bg-slate-200 text-slate-800',
};
const STATUS_LABEL: Record<UserStatus, string> = { ACTIVE: 'Active', INVITED: 'Invited', SUSPENDED: 'Suspended' };

type PendingAction = { user: UserSummary; kind: 'suspend' | 'reactivate' | 'resetMfa' };

const ACTION_COPY = {
  suspend: { title: 'Suspend account', confirm: 'Suspend', danger: true, text: (n: string) => `${n} will be signed out everywhere and cannot sign in until you reactivate the account.` },
  reactivate: { title: 'Reactivate account', confirm: 'Reactivate', danger: false, text: (n: string) => `${n} will be able to sign in again.` },
  resetMfa: { title: 'Reset two-step verification', confirm: 'Reset 2FA', danger: true, text: (n: string) => `${n} will be signed out and must set up the authenticator app again at the next sign-in.` },
} as const;

/** Admin → Setup → Staff & accounts (UC-71). */
export default function StaffPage() {
  const [search, setSearch] = useState('');
  const deferredSearch = useDeferredValue(search.trim());
  const [inviteOpen, setInviteOpen] = useState(false);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const [resentLink, setResentLink] = useState<{ name: string; url: string } | null>(null);
  const { data: me } = useCurrentUser();
  const users = useUsers({ search: deferredSearch || undefined });
  const update = useUpdateUser();
  const resend = useResendInvite();

  const staff = users.data?.items.filter((u) => !u.roles.includes('PARENT')) ?? [];

  const confirm = (reason: string) => {
    if (!pending) return;
    const change =
      pending.kind === 'suspend' ? { status: 'SUSPENDED' as const } : pending.kind === 'reactivate' ? { status: 'ACTIVE' as const } : { resetMfa: true as const };
    update.mutate({ id: pending.user.id, ...change, reason }, { onSuccess: () => setPending(null) });
  };

  return (
    <>
      <PageHeader
        title="Staff & Accounts"
        description="Invite coaches, super coaches and admins. Changes are saved in the audit log."
        actions={<Button onClick={() => setInviteOpen(true)}><Plus className="h-5 w-5" aria-hidden="true" /> Invite Staff</Button>}
      />

      <div className="relative mb-4 w-full sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />
        <label htmlFor="staff-search" className="sr-only">Search staff</label>
        <input id="staff-search" type="search" name="search" autoComplete="off" placeholder="Search by name or email…" value={search} onChange={(e) => setSearch(e.target.value)} className="min-h-tap w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base" />
      </div>

      {resentLink && (
        <div role="status" className="mb-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="font-semibold text-emerald-900">New invite link for {resentLink.name}</p>
          <code className="mt-1 block break-all text-sm text-navy-900">{resentLink.url}</code>
        </div>
      )}

      {users.isLoading && <Spinner />}
      {users.isError && <ErrorState error={users.error} onRetry={() => void users.refetch()} />}
      {users.data && staff.length === 0 && <EmptyState title={deferredSearch ? 'No staff match your search' : 'No staff yet'} />}

      {staff.length > 0 && (
        <ul className="space-y-3">
          {staff.map((u) => {
            const isMe = u.id === me?.id;
            return (
              <li key={u.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-lg font-bold text-navy-900">{u.fullName}</span>
                      {isMe && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-700">You</span>}
                      <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLE[u.status]}`}>{STATUS_LABEL[u.status]}</span>
                    </p>
                    <p className="truncate text-slate-700">{u.email}</p>
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 text-sm text-slate-600">
                      <span>{u.roles.map((r) => ROLE_LABEL[r]).join(', ')}</span>
                      <span className="inline-flex items-center gap-1">
                        {u.mfaEnabled ? <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" /> : <ShieldOff className="h-4 w-4 text-slate-500" aria-hidden="true" />}
                        2FA {u.mfaEnabled ? 'on' : 'off'}
                      </span>
                      <span>{u.lastLoginAt ? `Last sign-in ${new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(u.lastLoginAt))}` : 'Never signed in'}</span>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {u.status === 'INVITED' && (
                      <Button variant="secondary" loading={resend.isPending && resend.variables === u.id} onClick={() => resend.mutate(u.id, { onSuccess: ({ inviteUrl }) => setResentLink({ name: u.fullName, url: inviteUrl }) })}>
                        Resend Invite
                      </Button>
                    )}
                    {u.status === 'ACTIVE' && u.mfaEnabled && !isMe && <Button variant="secondary" onClick={() => { update.reset(); setPending({ user: u, kind: 'resetMfa' }); }}>Reset 2FA</Button>}
                    {u.status === 'ACTIVE' && !isMe && <Button variant="secondary" onClick={() => { update.reset(); setPending({ user: u, kind: 'suspend' }); }}>Suspend</Button>}
                    {u.status === 'SUSPENDED' && <Button variant="secondary" onClick={() => { update.reset(); setPending({ user: u, kind: 'reactivate' }); }}>Reactivate</Button>}
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <InviteStaffDialog open={inviteOpen} onClose={() => setInviteOpen(false)} />
      {pending && (
        <ConfirmChangeDialog
          open
          title={ACTION_COPY[pending.kind].title}
          description={ACTION_COPY[pending.kind].text(pending.user.fullName)}
          confirmLabel={ACTION_COPY[pending.kind].confirm}
          danger={ACTION_COPY[pending.kind].danger}
          pending={update.isPending}
          error={update.error}
          onConfirm={confirm}
          onClose={() => setPending(null)}
        />
      )}
    </>
  );
}
