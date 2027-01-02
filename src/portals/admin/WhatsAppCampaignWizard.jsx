// New WhatsApp campaign, full page: Campaign details → Audience → Send or schedule → Review & launch,
// with a live phone preview on the right. Contract: server whatsapp.routes.ts
import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, Bell, Check, ChevronLeft, ChevronRight, Megaphone, Rocket, ShieldCheck, Users } from 'lucide-react';
import AppSelect from '../../components/common/AppSelect';
import { DateInput, TimeInput } from '../../components/common/DateTimeInputs';
import { listAllCenters, listAllPrograms } from '../../services/masterData';
import { listAllBatches } from '../../services/batches';
import { createCampaign, previewCampaign, templateFileUrl } from '../../services/whatsapp';
import { FILE_KINDS, readTemplateFile } from './whatsappFiles';
import { todayLocalIso } from '../../features/scheduling/batchAdapter';
import { useCrm } from '../../context/CrmContext';
import WhatsAppPhonePreview from './WhatsAppPhonePreview';
import WhatsAppTemplateValues from './WhatsAppTemplateValues';
import { listOffers } from '../../services/offers';

const STEPS = ['Campaign details', 'Audience', 'Send or schedule', 'Review & launch'];
const CATEGORIES = [
  ['UTILITY', 'Utility', Bell],
  ['MARKETING', 'Marketing', Megaphone],
  ['AUTHENTICATION', 'Authentication', ShieldCheck],
];
const FEE_FILTERS = [
  ['', 'Any fee status'],
  ['not_paid', 'Fee not paid this month'],
  ['overdue', 'Fee overdue (7+ days)'],
  ['renewal', 'Pack ends in 30 days'],
];
const KID_STATUS = [
  ['ACTIVE', 'Active kids'],
  ['PENDING', 'Pending payment'],
  ['ALL', 'Active and pending'],
];
export const PARAM_SOURCES = [
  ['parent_name', 'Parent name'],
  ['kid_name', 'Kid name'],
  ['program', 'Program'],
  ['batch', 'Batch'],
  ['location', 'Location'],
  ['due_date', 'Due date'],
  ['offer_name', 'Offer name'],
  ['offer_discount', 'Offer discount'],
  ['offer_ends', 'Offer last date'],
  ['offer_code', 'Offer code'],
  ['academy_name', 'Academy name'],
  ['academy_phone', 'Academy phone'],
  ['custom', 'Custom text'],
];
const SAMPLE_VALUE = { parent_name: 'Priya', kid_name: 'Arjun', program: 'Football', batch: 'Football U10', location: 'KK Nagar', due_date: '5 Jan', offer_name: 'Pongal offer', offer_discount: '10%', offer_ends: '20 Jan', offer_code: 'PONGAL10', academy_name: 'Little Spartans', academy_phone: '+91 98400 12345' };

const inputCls = 'w-full px-3.5 py-3 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none';
const labelCls = 'block text-[11px] font-bold text-[#172B50] mb-1.5';
const keyOf = (t) => `${t.name}|${t.language}`;
const blank = { name: '', category: 'UTILITY', centerId: '', programId: '', batchId: '', kidStatus: 'ACTIVE', fee: '', perKid: false, offerId: '', template: '', params: [], file: null, when: 'now', date: '', time: '' };

function Section({ title, hint, children }) {
  return (
    <div className="rounded-2xl border border-[#172B5014] bg-[#FFFCF8] p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-sm font-black text-[#172B50]">{title}</h3>
        {hint && <p className="text-[11px] text-[#172B50]/60 mt-0.5">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

export default function WhatsAppCampaignWizard({ templates, onDone }) {
  const { addToast } = useCrm();
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [f, setF] = useState(blank);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));

  const centers = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const programs = useQuery({ queryKey: ['programs', 'all'], queryFn: listAllPrograms });
  const batches = useQuery({ queryKey: ['batches', 'all'], queryFn: listAllBatches });
  const batchOptions = (batches.data || []).filter((b) => b.status !== 'CLOSED' && (!f.centerId || b.centerId === f.centerId) && (!f.programId || b.programId === f.programId));

  const offers = useQuery({ queryKey: ['offers', 'ACTIVE'], queryFn: () => listOffers('ACTIVE') });
  const approved = templates.filter((t) => t.status === 'APPROVED' && (!t.unsupportedReason || t.header) && !t.fileLocked);
  const inCategory = approved.filter((t) => (t.category || '').toUpperCase() === f.category);
  const template = inCategory.find((t) => keyOf(t) === f.template);
  const nParams = template?.paramCount || 0;
  const fileKind = FILE_KINDS[template?.header];
  const file = fileKind && f.file?.kind === template.header ? f.file : null;
  // Without a new one, the file saved on the template goes.
  const saved = fileKind && !file && template.fileName ? { kind: template.header, name: template.fileName, data: templateFileUrl(template) } : null;
  const pickFile = (picked) => picked && readTemplateFile(template.header, picked).then((x) => set({ file: x }), (error) => addToast(error.message, 'error'));
  // What was chosen here, else what is saved on the template, else a guess.
  const usable = (p) => p && PARAM_SOURCES.some(([v]) => v === p.source) && p;
  const params = Array.from({ length: nParams }, (_, i) => f.params[i] || usable(template.params?.[i]) || { source: PARAM_SOURCES[i % (PARAM_SOURCES.length - 1)][0], text: '' });
  const paramBody = params.map((p) => (p.source === 'custom' ? { source: 'custom', text: (p.text || '').trim() } : { source: p.source }));
  const audienceBody = {
    kidStatus: f.kidStatus,
    ...(f.centerId ? { centerId: f.centerId } : {}),
    ...(f.programId ? { programId: f.programId } : {}),
    ...(f.batchId ? { batchId: f.batchId } : {}),
    ...(f.fee ? { fee: f.fee } : {}),
    ...(f.perKid ? { perKid: true } : {}),
    ...(f.category === 'MARKETING' && f.offerId ? { offerId: f.offerId } : {}),
  };
  // The real count, and the first parent's own values for the phone preview.
  const preview = useQuery({
    queryKey: ['whatsapp', 'campaign-preview', audienceBody, paramBody, template ? keyOf(template) : ''],
    queryFn: () => previewCampaign({ audience: audienceBody, params: paramBody, ...(template ? { templateName: template.name, language: template.language } : {}) }),
    placeholderData: (prev) => prev,
  });
  const willGet = preview.data?.recipients ?? 0;
  const sampleValues = preview.data?.sample?.values;
  const previewValues = params.map((p, i) => (p.source === 'custom' ? p.text : sampleValues?.[i] || SAMPLE_VALUE[p.source]));

  const labelOf = (list, id) => (list.data || []).find((x) => x.id === id)?.name;
  const audienceText = [
    labelOf(centers, f.centerId) || 'All locations',
    labelOf(programs, f.programId),
    f.batchId && (batchOptions.find((b) => b.id === f.batchId)?.name || 'One batch'),
    KID_STATUS.find(([v]) => v === f.kidStatus)[1],
    f.fee && FEE_FILTERS.find(([v]) => v === f.fee)[1],
    f.perKid && 'One per kid',
  ].filter(Boolean).join(' · ');

  const canNext = [
    f.name.trim().length >= 3 && !!template && params.every((p) => p.source !== 'custom' || p.text?.trim()) && (!fileKind || !!file || !!saved),
    !preview.isFetching && willGet > 0,
    f.when === 'now' || (f.date && f.time),
    true,
  ][step];

  const launch = async () => {
    setBusy(true);
    try {
      const created = await createCampaign({
        name: f.name.trim(),
        audience: audienceBody,
        templateName: template.name,
        language: template.language,
        params: paramBody,
        ...(file ? { file: { name: file.name, data: file.data } } : {}),
        ...(f.when === 'later' ? { scheduledAt: new Date(`${f.date}T${f.time}`).toISOString() } : {}),
      });
      addToast(created.status === 'SCHEDULED' ? 'Campaign scheduled' : `Sending to ${created.recipientCount - created.counts.failed} parents`, 'success');
      onDone(created);
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <button type="button" onClick={() => onDone(null)} className="inline-flex items-center gap-1.5 text-xs font-bold text-[#172B50] hover:text-[#F4510B] cursor-pointer">
        <ArrowLeft className="w-4 h-4" /> Back to campaigns
      </button>
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 px-5 py-4 border-b border-[#172B500F]">
          <div>
            <h2 className="text-base font-black text-[#172B50]">Create new campaign</h2>
            <p className="text-[11px] text-[#172B50]/55">{STEPS[step]}</p>
          </div>
          <ol className="flex flex-wrap items-center gap-2">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-2">
                <span className={`w-7 h-7 rounded-full text-[11px] font-black flex items-center justify-center ${i < step ? 'bg-[#25D366] text-white' : i === step ? 'bg-[#F4510B] text-white shadow-md shadow-[#F4510B]/30' : 'bg-[#FFF4E8] text-[#F4510B]'}`}>
                  {i < step ? <Check className="w-3.5 h-3.5" /> : i + 1}
                </span>
                <span className={`text-[11px] font-bold ${i === step ? 'text-[#172B50]' : 'text-[#172B50]/50'}`}>{s}</span>
                {i < STEPS.length - 1 && <ChevronRight className="w-3.5 h-3.5 text-[#172B5040]" />}
              </li>
            ))}
          </ol>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 p-5">
          <div className="min-w-0 space-y-4">
            {step === 0 && (
              <Section title="What message do you want to send?" hint="Name the campaign and pick a template Meta has approved.">
                <label className="block">
                  <span className={labelCls}>Campaign name *</span>
                  <input autoFocus className={inputCls} value={f.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Fee due – January" />
                </label>
                <div>
                  <span className={labelCls}>Category</span>
                  <div className="grid grid-cols-3 gap-2">
                    {CATEGORIES.map(([v, l, Icon]) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => set({ category: v, template: '', params: [] })}
                        className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold cursor-pointer ${f.category === v ? 'border-[#F4510B] bg-[#FFF4E8] text-[#F4510B]' : 'border-[#172B5018] bg-white text-[#172B50] hover:bg-[#FFF9F2]'}`}
                      >
                        <Icon className="w-4 h-4" /> {l}
                      </button>
                    ))}
                  </div>
                </div>
                {f.category === 'MARKETING' && (
                  <label className="block">
                    <span className={labelCls}>Offer (optional)</span>
                    <AppSelect className={inputCls} value={f.offerId} onChange={(e) => set({ offerId: e.target.value })}>
                      <option value="">No offer</option>
                      {(offers.data || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </AppSelect>
                  </label>
                )}
                <label className="block">
                  <span className={labelCls}>Message template *</span>
                  <AppSelect className={inputCls} value={template ? keyOf(template) : ''} onChange={(e) => set({ template: e.target.value, params: [] })}>
                    <option value="">{inCategory.length ? 'Select a template…' : 'No approved templates in this category'}</option>
                    {inCategory.map((t) => <option key={keyOf(t)} value={keyOf(t)}>{`${t.name} (${t.language})`}</option>)}
                  </AppSelect>
                  {approved.length === 0 && <span className="block mt-1 text-[11px] text-rose-700">Sync templates on the Templates tab first. Only approved ones can be sent.</span>}
                </label>
                {fileKind && (
                  <label className="block">
                    <span className={labelCls}>{fileKind.label}{saved ? '' : ' *'}</span>
                    <input key={template.header} type="file" accept={fileKind.accept} className={`${inputCls} cursor-pointer`} onChange={(e) => pickFile(e.target.files[0])} />
                    {file && <span className="block mt-1 text-[11px] font-semibold text-[#128C7E]">Attached: {file.name}</span>}
                    {saved && <span className="block mt-1 text-[11px] font-semibold text-[#128C7E]">Saved on the template: {saved.name}. Choose a file only to send a different one.</span>}
                  </label>
                )}
                {params.length > 0 && <WhatsAppTemplateValues rows={params} options={PARAM_SOURCES} onChange={(rows) => set({ params: rows })} inputCls={inputCls} labelCls={labelCls} />}
              </Section>
            )}

            {step === 1 && (
              <Section title="Who gets it?" hint="Each kid's primary parent, only with consent for this kind of message.">
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
                  <label className="block">
                    <span className={labelCls}>Send</span>
                    <AppSelect className={inputCls} value={f.perKid ? 'kid' : 'parent'} onChange={(e) => set({ perKid: e.target.value === 'kid' })}>
                      <option value="parent">One message per parent</option>
                      <option value="kid">One message per kid</option>
                    </AppSelect>
                  </label>
                  <label className="block">
                    <span className={labelCls}>Location</span>
                    <AppSelect className={inputCls} value={f.centerId} onChange={(e) => set({ centerId: e.target.value, batchId: '' })}>
                      <option value="">All locations</option>
                      {(centers.data || []).filter((c) => c.isActive !== false).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </AppSelect>
                  </label>
                  <label className="block">
                    <span className={labelCls}>Program</span>
                    <AppSelect className={inputCls} value={f.programId} onChange={(e) => set({ programId: e.target.value, batchId: '' })}>
                      <option value="">All programs</option>
                      {(programs.data || []).filter((p) => p.isActive !== false).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </AppSelect>
                  </label>
                  <label className="block">
                    <span className={labelCls}>Batch</span>
                    <AppSelect className={inputCls} value={f.batchId} onChange={(e) => set({ batchId: e.target.value })}>
                      <option value="">All batches</option>
                      {batchOptions.map((b) => <option key={b.id} value={b.id}>{b.name || 'Unnamed batch'}</option>)}
                    </AppSelect>
                  </label>
                  <label className="block">
                    <span className={labelCls}>Kids</span>
                    <AppSelect className={inputCls} value={f.kidStatus} onChange={(e) => set({ kidStatus: e.target.value })}>
                      {KID_STATUS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </AppSelect>
                  </label>
                  <label className="block">
                    <span className={labelCls}>Fee</span>
                    <AppSelect className={inputCls} value={f.fee} onChange={(e) => set({ fee: e.target.value })}>
                      {FEE_FILTERS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </AppSelect>
                  </label>
                </div>
                <div className="flex items-center gap-3 rounded-2xl bg-[#E9FBF0] border border-[#25D366]/30 px-4 py-3">
                  <Users className="w-5 h-5 text-[#128C7E] shrink-0" />
                  {preview.isError ? (
                    <p className="text-xs font-bold text-rose-700">{preview.error.message}</p>
                  ) : !preview.data ? (
                    <p className="text-xs text-[#172B50]/65">Counting…</p>
                  ) : (
                    <div className="text-xs text-[#172B50]">
                      <p><b className="text-base font-black">{willGet} parent{willGet === 1 ? '' : 's'}</b> will get this{preview.isFetching ? ' …' : ''}</p>
                      <p className="text-[11px] text-[#172B50]/65">
                        {willGet === 0 ? 'No parent in this group can get it. ' : ''}
                        {preview.data.skippedNoConsent} skipped: no consent for WhatsApp {f.category === 'MARKETING' ? 'offers' : 'updates'}.
                        {preview.data.skippedPaused > 0 ? ` ${preview.data.skippedPaused} skipped: campaigns paused.` : ''}
                        {preview.data.skippedMissing > 0 ? ` ${preview.data.skippedMissing} skipped: no ${preview.data.missing.join(', ').toLowerCase()}.` : ''}
                      </p>
                    </div>
                  )}
                </div>
              </Section>
            )}

            {step === 2 && (
              <Section title="When should it go?">
                {[['now', 'Send now', 'Starts as soon as you launch.'], ['later', 'Schedule', 'Pick a date and time.']].map(([v, l, d]) => (
                  <label key={v} className={`flex items-start gap-3 rounded-2xl border px-4 py-3 cursor-pointer bg-white ${f.when === v ? 'border-[#F4510B] ring-1 ring-[#F4510B]/30' : 'border-[#172B5018]'}`}>
                    <input type="radio" name="when" className="mt-0.5 accent-[#F4510B]" checked={f.when === v} onChange={() => set({ when: v })} />
                    <span>
                      <span className="block text-xs font-black text-[#172B50]">{l}</span>
                      <span className="block text-[11px] text-[#172B50]/60">{d}</span>
                    </span>
                  </label>
                ))}
                {f.when === 'later' && (
                  <div className="grid grid-cols-2 gap-3">
                    <label className="block">
                      <span className={labelCls}>Date</span>
                      <DateInput value={f.date} min={todayLocalIso()} onChange={(e) => set({ date: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className={labelCls}>Time</span>
                      <TimeInput value={f.time} onChange={(e) => set({ time: e.target.value })} />
                    </label>
                  </div>
                )}
              </Section>
            )}

            {step === 3 && (
              <Section title="Review and launch" hint="Check everything once. A sending campaign can still be stopped from its insights page.">
                <div className="rounded-2xl border border-[#172B5014] bg-white divide-y divide-[#172B500F] text-xs">
                  {[
                    ['Campaign', f.name.trim()],
                    ['Template', template ? `${template.name} (${template.language})` : ''],
                    ...(file || saved ? [['File', (file || saved).name]] : []),
                    ['To', `${willGet} ${f.perKid ? 'messages' : 'parents'} · ${audienceText}`],
                    ['When', f.when === 'now' ? 'Now' : `${f.date}, ${f.time}`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex gap-3 px-4 py-3">
                      <span className="w-24 shrink-0 font-bold text-[#172B50]/55">{k}</span>
                      <span className="font-semibold text-[#172B50]">{v}</span>
                    </div>
                  ))}
                </div>
              </Section>
            )}
          </div>

          <div className="lg:border-l lg:border-[#172B500F] lg:pl-6">
            <WhatsAppPhonePreview body={template?.body} values={previewValues} file={file || saved} />
            <p className="mt-2 text-center text-[11px] text-[#172B50]/55">
              {preview.data?.sample && template ? `As ${preview.data.sample.parentName} would get it.` : 'Shown with sample values.'}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-t border-[#172B500F]">
          <button type="button" onClick={step === 0 ? () => onDone(null) : () => setStep(step - 1)} className="inline-flex items-center gap-1 px-4 py-2 rounded-xl border border-[#172B5018] text-[#172B50] text-xs font-bold cursor-pointer hover:bg-[#FFF9F2]">
            <ChevronLeft className="w-4 h-4" /> {step === 0 ? 'Cancel' : 'Previous'}
          </button>
          {step < STEPS.length - 1 ? (
            <button type="button" disabled={!canNext} onClick={() => setStep(step + 1)} className="inline-flex items-center gap-1 px-5 py-2 rounded-xl bg-[#F4510B] hover:bg-[#d84306] disabled:opacity-50 disabled:cursor-not-allowed text-white text-xs font-bold cursor-pointer">
              Next <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button type="button" disabled={busy} onClick={launch} className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#25D366] hover:bg-[#1ebe5a] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
              <Rocket className="w-4 h-4" /> {busy ? 'Launching…' : f.when === 'now' ? `Launch to ${willGet} parents` : 'Schedule campaign'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
