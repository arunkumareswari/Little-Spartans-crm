// WhatsApp campaigns: totals, a searchable campaign history, the new-campaign wizard and each campaign's insights.
import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, ArrowLeft, BarChart2, CheckCheck, Download, Eye, MessageSquare, PauseCircle, Play, Plus, RefreshCw, Repeat, Search, Send, Users } from 'lucide-react';
import KpiCard from '../../components/common/KpiCard';
import AppSelect from '../../components/common/AppSelect';
import { cancelCampaign, getCampaignRecipients, listCampaigns, listTemplates, resumeCampaign, retargetCampaign, setParentCampaignsPaused } from '../../services/whatsapp';
import { useCrm } from '../../context/CrmContext';
import WhatsAppCampaignWizard from './WhatsAppCampaignWizard';

const TONE = {
  SCHEDULED: 'bg-sky-50 text-sky-700 border-sky-200',
  SENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  COMPLETED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CANCELLED: 'bg-slate-50 text-slate-600 border-slate-200',
  PAUSED: 'bg-orange-50 text-orange-700 border-orange-200',
  QUEUED: 'bg-slate-50 text-slate-600 border-slate-200',
  SENT: 'bg-sky-50 text-sky-700 border-sky-200',
  DELIVERED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  READ: 'bg-violet-50 text-violet-700 border-violet-200',
  REPLIED: 'bg-amber-50 text-amber-700 border-amber-200',
  FAILED: 'bg-rose-50 text-rose-700 border-rose-200',
};
const word = (s) => (s === 'QUEUED' || s === 'SENDING' ? 'Waiting' : s.charAt(0) + s.slice(1).toLowerCase());
const Badge = ({ status }) => <span className={`inline-block px-2 py-0.5 rounded-full border text-[10px] font-extrabold whitespace-nowrap ${TONE[status] || TONE.QUEUED}`}>{word(status)}</span>;
const dateOf = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) : '—');
const timeOf = (d) => (d ? new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '—');
const inputCls = 'w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const th = 'px-4 py-3 text-left text-[10px] font-black uppercase tracking-wider text-[#172B50]/55 whitespace-nowrap';
const td = 'px-4 py-3 text-xs text-[#172B50] whitespace-nowrap';

function CampaignList({ onNew, onOpen }) {
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const query = useQuery({
    queryKey: ['whatsapp', 'campaigns'],
    queryFn: listCampaigns,
    refetchInterval: (qr) => ((qr.state.data || []).some((c) => c.status === 'SENDING' || c.status === 'SCHEDULED') ? 5000 : false),
  });
  const all = useMemo(() => query.data || [], [query.data]);
  const totals = all.reduce((t, c) => ({ sent: t.sent + c.counts.sent, delivered: t.delivered + c.counts.delivered, read: t.read + c.counts.read, replied: t.replied + c.counts.replied, failed: t.failed + c.counts.failed }), { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 });
  const rows = all.filter((c) => (!status || c.status === status) && (!q.trim() || `${c.name} ${c.templateName}`.toLowerCase().includes(q.trim().toLowerCase())));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-[#172B50]/65">Create, schedule and track WhatsApp campaigns · {all.length} total</p>
        <button type="button" onClick={onNew} className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#F4510B] hover:bg-[#d84306] text-white text-xs font-bold shadow-md shadow-[#F4510B]/20 cursor-pointer">
          <Plus className="w-4 h-4" /> New campaign
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-4">
        <KpiCard title="Total sent" value={totals.sent} icon={Send} color="blue" />
        <KpiCard title="Delivered" value={totals.delivered} icon={CheckCheck} color="green" />
        <KpiCard title="Read" value={totals.read} icon={Eye} color="purple" />
        <KpiCard title="Replied" value={totals.replied} icon={MessageSquare} color="orange" />
        <KpiCard title="Failed" value={totals.failed} icon={AlertCircle} color="orange" />
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#172B50]/40 absolute left-3 top-1/2 -translate-y-1/2" />
          <input className={`${inputCls} pl-9`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search campaigns…" aria-label="Search campaigns" />
        </div>
        <div className="sm:w-44">
          <AppSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">All status</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="SENDING">Sending</option>
            <option value="COMPLETED">Completed</option>
            <option value="PAUSED">Paused</option>
            <option value="CANCELLED">Cancelled</option>
          </AppSelect>
        </div>
        <button type="button" onClick={() => query.refetch()} className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl border border-[#172B5018] bg-white text-[#172B50] text-xs font-bold hover:bg-[#FFF9F2] cursor-pointer">
          <RefreshCw className={`w-4 h-4 ${query.isFetching ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#172B500F]">
          <h3 className="text-sm font-black text-[#172B50]">Campaign history</h3>
          <span className="text-[11px] text-[#172B50]/55">{rows.length} campaign{rows.length === 1 ? '' : 's'}</span>
        </div>
        {query.isLoading && <p className="px-5 py-6 text-xs text-[#172B50]/60">Loading…</p>}
        {query.isError && <p className="px-5 py-6 text-xs text-rose-700">{query.error.message}</p>}
        {query.isSuccess && rows.length === 0 && (
          <p className="px-5 py-8 text-center text-xs text-[#172B50]/60">{all.length ? 'No campaign matches.' : 'No campaigns yet. Press New campaign to send your first one.'}</p>
        )}
        {rows.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#FFF9F2]">
                <tr>{['Campaign', 'Template', 'Recipients', 'Delivered', 'Read', 'Replied', 'Failed', 'Status', 'Date', 'Actions'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#172B500F]">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-[#FFFCF8]">
                    <td className={`${td} font-black max-w-[220px] truncate`}>{c.name}</td>
                    <td className={td}><code className="px-2 py-1 rounded-lg bg-[#172B500A] border border-[#172B5014] text-[11px]">{c.templateName}</code></td>
                    <td className={`${td} font-bold`}>{c.status === 'SCHEDULED' ? '—' : c.recipientCount}</td>
                    <td className={`${td} font-bold text-emerald-600`}>{c.counts.delivered}</td>
                    <td className={`${td} font-bold text-violet-600`}>{c.counts.read}</td>
                    <td className={`${td} font-bold text-amber-600`}>{c.counts.replied}</td>
                    <td className={`${td} font-bold text-rose-600`}>{c.counts.failed}</td>
                    <td className={td}><Badge status={c.status} /></td>
                    <td className={td}>{dateOf(c.startedAt || c.scheduledAt)}</td>
                    <td className={td}>
                      <button type="button" onClick={() => onOpen(c.id)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#F4510B]/40 bg-[#FFF4E8] text-[#F4510B] text-[11px] font-bold hover:bg-[#F4510B] hover:text-white cursor-pointer">
                        <BarChart2 className="w-3.5 h-3.5" /> View insights
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

const RECIPIENT_FILTERS = [
  ['', 'All recipients'],
  ['DELIVERED', 'Delivered'],
  ['READ', 'Read'],
  ['REPLIED', 'Replied'],
  ['FAILED', 'Failed'],
  ['WAITING', 'Waiting'],
];
const effective = (r) => (r.repliedAt ? 'REPLIED' : r.status);

const RETARGETS = [
  ['FAILED', 'Failed', (r) => r.status === 'FAILED'],
  ['NOT_READ', 'Not read', (r) => r.status === 'SENT' || r.status === 'DELIVERED'],
  ['NOT_REPLIED', 'No reply', (r) => r.sentAt && r.status !== 'FAILED' && !r.repliedAt],
];

function CampaignInsights({ id, onBack, onOpen }) {
  const { addToast } = useCrm();
  const qc = useQueryClient();
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  // The open inline form: 'stop' | 'resume' | 'again', or a parent whose campaigns are paused / resumed.
  const [action, setAction] = useState(null);
  const [reason, setReason] = useState('');
  const [target, setTarget] = useState('FAILED');
  const [busy, setBusy] = useState(false);
  const open = (a) => {
    setAction(a);
    setReason('');
  };
  const query = useQuery({
    queryKey: ['whatsapp', 'campaign', id],
    queryFn: () => getCampaignRecipients(id),
    refetchInterval: (qr) => (['SENDING', 'SCHEDULED'].includes(qr.state.data?.campaign.status) ? 5000 : false),
  });
  if (query.isLoading) return <p className="text-xs text-[#172B50]/60">Loading…</p>;
  if (query.isError) return <p className="text-xs text-rose-700">{query.error.message}</p>;
  const { campaign: c, items } = query.data;

  const rows = items.filter((r) => {
    const s = effective(r);
    const ok =
      !filter ||
      (filter === 'WAITING' ? s === 'QUEUED' || s === 'SENDING' : filter === 'DELIVERED' ? ['DELIVERED', 'READ', 'REPLIED'].includes(s) : filter === 'READ' ? ['READ', 'REPLIED'].includes(s) : s === filter);
    return ok && (!q.trim() || `${r.parentName || ''} ${r.phoneE164}`.toLowerCase().includes(q.trim().toLowerCase()));
  });

  const exportCsv = () => {
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = [['Parent', 'Phone', 'Status', 'Sent at', 'Delivered at', 'Read at', 'Replied at', 'Failure reason']]
      .concat(rows.map((r) => [r.parentName, r.phoneE164, word(effective(r)), timeOf(r.sentAt), timeOf(r.deliveredAt), timeOf(r.readAt), timeOf(r.repliedAt), r.errorText]))
      .map((l) => l.map(esc).join(','));
    const url = URL.createObjectURL(new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `${c.name.replace(/[^\w-]+/g, '_')}_recipients.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const run = async (e, fn, ok) => {
    e.preventDefault();
    setBusy(true);
    try {
      const result = await fn();
      addToast(ok, 'success');
      setAction(null);
      qc.invalidateQueries({ queryKey: ['whatsapp'] });
      return result;
    } catch (error) {
      addToast(error.message, 'error');
      return null;
    } finally {
      setBusy(false);
    }
  };
  const stop = (e) => run(e, () => cancelCampaign(id, reason), c.status === 'SENDING' ? 'Sending stopped' : 'Campaign cancelled');
  const resume = (e) => run(e, () => resumeCampaign(id, reason), 'Campaign resumed');
  const again = async (e) => {
    const created = await run(e, () => retargetCampaign(id, { target }), 'Sending again');
    if (created) onOpen(created.id);
  };
  const pauseParent = (e) =>
    run(e, () => setParentCampaignsPaused(action.parentId, action.pause, reason), action.pause ? `Campaigns paused for ${action.name}` : `Campaigns allowed again for ${action.name}`);
  const sent = c.status === 'SENDING' || c.status === 'COMPLETED';
  const btn = 'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-bold cursor-pointer';
  const formBox = 'rounded-xl border p-3 space-y-2';

  const stat = [
    ['Recipients', c.recipientCount, Users, 'text-[#172B50]'],
    ['Sent', c.counts.sent, Send, 'text-sky-600'],
    ['Delivered', c.counts.delivered, CheckCheck, 'text-emerald-600'],
    ['Read', c.counts.read, Eye, 'text-violet-600'],
    ['Replied', c.counts.replied, MessageSquare, 'text-amber-600'],
    ['Failed', c.counts.failed, AlertCircle, 'text-rose-600'],
  ];
  const pct = (n) => (c.recipientCount ? `${Math.round((n / c.recipientCount) * 100)}%` : '');

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> Back to campaigns
      </button>
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black text-[#172B50] truncate">{c.name}</h2>
              <Badge status={c.status} />
            </div>
            <p className="text-[11px] text-[#172B50]/65 flex flex-wrap items-center gap-x-3 gap-y-1">
              <code className="px-2 py-0.5 rounded-lg bg-[#172B500A] border border-[#172B5014]">{c.templateName}</code>
              <span>{c.audienceLabel}</span>
              <span>{c.status === 'SCHEDULED' || c.status === 'PAUSED' ? `Scheduled ${timeOf(c.scheduledAt)}` : c.startedAt ? `Started ${timeOf(c.startedAt)}` : 'Cancelled before start'}</span>
              {c.skippedCount > 0 && <span>{c.skippedCount} skipped (no consent, campaigns paused or stopped marketing)</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => query.refetch()} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold hover:bg-[#FFF9F2] cursor-pointer">
              <RefreshCw className={`w-4 h-4 ${query.isFetching ? 'animate-spin' : ''}`} /> Refresh
            </button>
            <button type="button" disabled={rows.length === 0} onClick={exportCsv} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold hover:bg-[#FFF9F2] disabled:opacity-50 cursor-pointer">
              <Download className="w-4 h-4" /> Export CSV
            </button>
            {sent && (
              <button type="button" onClick={() => open('again')} className={`${btn} border-[#25D366]/50 text-[#128C7E] hover:bg-[#E9FBF0]`}>
                <Repeat className="w-4 h-4" /> Send again
              </button>
            )}
            {c.status === 'PAUSED' && (
              <button type="button" onClick={() => open('resume')} className={`${btn} border-[#F4510B]/40 text-[#F4510B] hover:bg-[#FFF4E8]`}>
                <Play className="w-4 h-4" /> Resume
              </button>
            )}
            {['SCHEDULED', 'SENDING', 'PAUSED'].includes(c.status) && (
              <button type="button" onClick={() => open('stop')} className={`${btn} border-rose-200 text-rose-700 hover:bg-rose-50`}>
                {c.status === 'SENDING' ? 'Stop sending' : 'Cancel campaign'}
              </button>
            )}
          </div>
        </div>
        {c.status === 'PAUSED' && action !== 'resume' && (
          <p className="flex items-start gap-2 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-[11px] font-bold text-orange-800">
            <PauseCircle className="w-4 h-4 shrink-0" /> Paused: {c.pausedReason}
          </p>
        )}
        {(action === 'stop' || action === 'resume') && (
          <form onSubmit={action === 'stop' ? stop : resume} className={`${formBox} ${action === 'stop' ? 'border-rose-200 bg-rose-50/60' : 'border-orange-200 bg-orange-50/60'}`}>
            <p className={`text-xs font-bold ${action === 'stop' ? 'text-rose-800' : 'text-orange-800'}`}>
              {action === 'resume'
                ? `Resume now? It goes to the parents who match the filters today. ${c.pausedReason || ''}`
                : c.status === 'SENDING'
                  ? 'Stop sending? Messages not yet sent will not go out.'
                  : 'Cancel this campaign? It will not be sent.'}
            </p>
            <input className={inputCls} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (for the activity log)" />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`px-4 py-2 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${action === 'stop' ? 'bg-rose-600 hover:bg-rose-700' : 'bg-[#F4510B] hover:bg-[#d84306]'}`}>
                {action === 'resume' ? 'Resume and send' : c.status === 'SENDING' ? 'Stop sending' : 'Cancel campaign'}
              </button>
              <button type="button" onClick={() => setAction(null)} className="px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer">Keep it</button>
            </div>
          </form>
        )}
        {action === 'again' && (
          <form onSubmit={again} className={`${formBox} border-[#25D366]/40 bg-[#E9FBF0]/60`}>
            <p className="text-xs font-bold text-[#172B50]">Send the same message again to:</p>
            <div className="flex flex-wrap gap-2">
              {RETARGETS.map(([v, l, match]) => (
                <label key={v} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer bg-white ${target === v ? 'border-[#25D366] text-[#128C7E]' : 'border-[#172B5018] text-[#172B50]'}`}>
                  <input type="radio" name="again" className="accent-[#25D366]" checked={target === v} onChange={() => setTarget(v)} />
                  {l} <span className="text-[#172B50]/50">({items.filter(match).length})</span>
                </label>
              ))}
            </div>
            <p className="text-[11px] text-[#172B50]/60">A new campaign is made and sent now. Parents without consent, or with campaigns paused, are still left out.</p>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
                <Send className="w-4 h-4" /> Send again
              </button>
              <button type="button" onClick={() => setAction(null)} className="px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer">Cancel</button>
            </div>
          </form>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-3">
          {stat.map(([k, v, Icon, cls]) => (
            <div key={k} className="rounded-2xl border border-[#172B500F] bg-[#FFFCF8] px-4 py-3">
              <p className="flex items-center justify-between text-[10px] font-black uppercase tracking-wider text-[#172B50]/55">{k} <Icon className={`w-4 h-4 ${cls}`} /></p>
              <p className={`mt-1 text-2xl font-black ${cls}`}>{v}</p>
              {k !== 'Recipients' && <p className="text-[10px] font-bold text-[#172B50]/45">{pct(v)}</p>}
            </div>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs overflow-hidden">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-5 py-4 border-b border-[#172B500F]">
          <h3 className="text-sm font-black text-[#172B50]">Recipients <span className="text-[#172B50]/45 font-bold">({rows.length})</span></h3>
          <div className="flex gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-[#172B50]/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input className={`${inputCls} pl-9 sm:w-56`} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search parent or number…" aria-label="Search recipients" />
            </div>
            <div className="w-40">
              <AppSelect aria-label="Recipient status" value={filter} onChange={(e) => setFilter(e.target.value)}>
                {RECIPIENT_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </AppSelect>
            </div>
          </div>
        </div>
        {action?.parentId && (
          <form onSubmit={pauseParent} className={`m-4 ${formBox} border-orange-200 bg-orange-50/60`}>
            <p className="text-xs font-bold text-orange-800">
              {action.pause
                ? `Stop campaigns to ${action.name}? Fee receipts and other one-to-one messages still go.`
                : `Allow campaigns to ${action.name} again?`}
            </p>
            <input className={inputCls} required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (for the activity log)" />
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className="px-4 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">{action.pause ? 'Pause campaigns' : 'Allow campaigns'}</button>
              <button type="button" onClick={() => setAction(null)} className="px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer">Cancel</button>
            </div>
          </form>
        )}
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-[#172B50]/60">{c.status === 'SCHEDULED' ? 'Recipients are picked when the campaign starts.' : 'No recipient matches.'}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#FFF9F2]">
                <tr>{['Parent', 'Phone', 'Status', 'Sent', 'Delivered', 'Read', 'Replied', 'Failure reason', 'Campaigns'].map((h) => <th key={h} className={th}>{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-[#172B500F]">
                {rows.map((r) => (
                  <tr key={r.messageId} className="hover:bg-[#FFFCF8]">
                    <td className={`${td} font-bold`}>{r.parentName || '—'}</td>
                    <td className={td}>{r.phoneE164}</td>
                    <td className={td}><Badge status={effective(r)} /></td>
                    <td className={td}>{timeOf(r.sentAt)}</td>
                    <td className={td}>{timeOf(r.deliveredAt)}</td>
                    <td className={td}>{timeOf(r.readAt)}</td>
                    <td className={td}>{timeOf(r.repliedAt)}</td>
                    <td className={`${td} whitespace-normal min-w-[200px] text-rose-700`}>{r.errorText || ''}</td>
                    <td className={td}>
                      {r.parentId && (
                        <button
                          type="button"
                          onClick={() => { setAction({ parentId: r.parentId, name: r.parentName || r.phoneE164, pause: !r.campaignsPaused }); setReason(''); }}
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[10px] font-bold cursor-pointer ${r.campaignsPaused ? 'border-orange-200 bg-orange-50 text-orange-700' : 'border-[#172B5018] text-[#172B50]/70 hover:bg-[#FFF9F2]'}`}
                        >
                          {r.campaignsPaused ? <><Play className="w-3 h-3" /> Paused · allow</> : <><PauseCircle className="w-3 h-3" /> Pause</>}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default function WhatsAppCampaigns() {
  const qc = useQueryClient();
  const [view, setView] = useState({ mode: 'list' });
  const templates = useQuery({ queryKey: ['whatsapp', 'templates'], queryFn: listTemplates });

  if (view.mode === 'new') {
    return (
      <WhatsAppCampaignWizard
        templates={templates.data || []}
        onDone={(created) => {
          qc.invalidateQueries({ queryKey: ['whatsapp', 'campaigns'] });
          setView(created ? { mode: 'insights', id: created.id } : { mode: 'list' });
        }}
      />
    );
  }
  if (view.mode === 'insights') return <CampaignInsights key={view.id} id={view.id} onBack={() => setView({ mode: 'list' })} onOpen={(id) => setView({ mode: 'insights', id })} />;
  return <CampaignList onNew={() => setView({ mode: 'new' })} onOpen={(id) => setView({ mode: 'insights', id })} />;
}
