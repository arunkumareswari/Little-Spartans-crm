import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';

export type Phase = 'UPCOMING' | 'RUNNING' | 'ENDED' | 'WITHDRAWN';
export type KidFlag = 'specialNeeds' | 'outsideAgeBand' | 'reEnrolled' | 'endingSoon';
export type Relationship = 'MOTHER' | 'FATHER' | 'GUARDIAN' | 'OTHER';
export type Gender = 'FEMALE' | 'MALE' | 'OTHER';
export type ConsentPurpose = 'DATA_PROCESSING' | 'PHOTO_VIDEO_CAPTURE' | 'WHATSAPP_UTILITY';

export interface EnrolmentView {
  id: string;
  program: { id: string; name: string };
  center: { id: string; name: string };
  batch: { id: string; name: string };
  phase: Phase;
  termNo: number;
  sessionsTotal: number;
  sessionsLeft: number | null;
  startDate: string;
  firstSessionDate: string;
  endDate: string;
  endingSoon: boolean;
  ageBandOverrideReason: string | null;
  paymentNote: string | null;
  withdrawnOn: string | null;
  withdrawReason: string | null;
  renewalOfId: string | null;
  renewedById: string | null;
  version: number;
}

export interface KidRow {
  id: string;
  code: string;
  firstName: string;
  lastName: string | null;
  ageMonths: number;
  specialNeeds: boolean;
  flags: KidFlag[];
  primaryGuardian: { name: string; phoneE164: string } | null;
  current: EnrolmentView | null;
}

export interface Guardian {
  id: string;
  fullName: string;
  phoneE164: string;
  email: string | null;
  relationship: Relationship;
  isPrimary: boolean;
  whatsappOptIn: boolean;
}

export interface ConsentView {
  id: string;
  parentId: string;
  purpose: ConsentPurpose;
  method: string;
  policyVersion: string;
  evidenceNote: string | null;
  grantedAt: string;
  withdrawnAt: string | null;
}

export interface KidDetail {
  id: string;
  code: string;
  firstName: string;
  lastName: string | null;
  dob: string;
  gender: Gender | null;
  ageMonths: number;
  specialNeeds: boolean;
  flags: KidFlag[];
  guardians: Guardian[];
  consents: ConsentView[];
  enrolments: EnrolmentView[];
}

export interface KidFilters {
  search?: string;
  centerId?: string;
  programId?: string;
  phase?: Phase;
  flag?: KidFlag;
  page?: number;
}

export interface KidSummary {
  running: number;
  endingSoon: number;
  upcoming: number;
}

export interface PlanProblem {
  code: string;
  message: string;
}

export interface Preview {
  firstSessionDate: string | null;
  endDate: string | null;
  sessionsTotal: number;
  ageMonths: number;
  ageBand: { min: number; max: number };
  outsideAgeBand: boolean;
  seatsLeft: number | null;
  problems: PlanProblem[];
}

export type Lookup = { found: false } | { found: true; parentId: string; fullName: string; relationship: Relationship; kids: { id: string; code: string; firstName: string }[] };

export interface GuardianInput {
  phone: string;
  fullName: string;
  relationship: Relationship;
  email?: string | null;
  isPrimary?: boolean;
}

export interface EnrolKidInput {
  child: { firstName: string; lastName?: string | null; dob: string; gender?: Gender | null; specialNeeds: boolean; specialNeedsNotes?: string | null; medicalNotes?: string | null };
  guardians: GuardianInput[];
  consent: { dataProcessing: boolean; photoVideo: boolean; whatsapp: boolean; evidenceNote?: string | null };
  enrolment: { batchId: string; startDate: string; sessionsTotal?: number; ageBandOverrideReason?: string | null; paymentNote?: string | null };
}

const kidsKey = ['kids'] as const;
const PAGE_SIZE = 20;

export function useKids(filters: KidFilters) {
  return useQuery({
    queryKey: [...kidsKey, 'list', filters],
    queryFn: ({ signal }) => api.get<Page<KidRow>>('/kids', { ...filters, limit: PAGE_SIZE }, signal),
    placeholderData: keepPreviousData,
  });
}

export function useKidSummary(filters: Pick<KidFilters, 'search' | 'centerId' | 'programId'>) {
  return useQuery({
    queryKey: [...kidsKey, 'summary', filters],
    queryFn: ({ signal }) => api.get<KidSummary>('/kids/summary', filters, signal),
    placeholderData: keepPreviousData,
  });
}

export function useKid(id: string | undefined) {
  return useQuery({
    queryKey: [...kidsKey, 'detail', id],
    queryFn: ({ signal }) => api.get<KidDetail>(`/kids/${id}`, undefined, signal),
    enabled: Boolean(id),
  });
}

export function useParentLookup() {
  return useMutation({ mutationFn: (phone: string) => api.get<Lookup>('/parents/lookup', { phone }) });
}

export function usePreviewEnrolment() {
  return useMutation({
    mutationFn: (input: { batchId: string; startDate: string; sessionsTotal?: number; dob?: string; childId?: string }) => api.post<Preview>('/enrolments/preview', input),
  });
}

/** Every kid change refreshes the lists, the KPI strip and the batch seat counts. */
function useRefreshKids() {
  const queryClient = useQueryClient();
  return () => Promise.all([queryClient.invalidateQueries({ queryKey: kidsKey }), queryClient.invalidateQueries({ queryKey: ['batches'] })]);
}

/** A mutation that returns the updated kid and refreshes everything that shows kids. */
function useKidMutation<V>(run: (v: V) => Promise<KidDetail>) {
  const refresh = useRefreshKids();
  return useMutation({ mutationFn: run, onSuccess: refresh });
}

export const useEnrolKid = () => useKidMutation((input: EnrolKidInput) => api.post<KidDetail>('/kids', input));
export const useUpdateKid = () =>
  useKidMutation(({ id, ...body }: { id: string; firstName?: string; lastName?: string | null; dob?: string; gender?: Gender | null; specialNeeds?: boolean; ageBandOverrideReason?: string | null }) => api.patch<KidDetail>(`/kids/${id}`, body));
export const useAddGuardian = () =>
  useKidMutation(({ id, ...body }: { id: string; phone: string; fullName: string; relationship: Relationship; email?: string | null }) => api.post<KidDetail>(`/kids/${id}/guardians`, body));
export const useUpdateGuardian = () =>
  useKidMutation(({ id, parentId, ...body }: { id: string; parentId: string; fullName?: string; email?: string | null; relationship?: Relationship; isPrimary?: true; phone?: { value: string; confirm: true; reason: string } }) =>
    api.patch<KidDetail>(`/kids/${id}/guardians/${parentId}`, body));
export const useRemoveGuardian = () =>
  useKidMutation(({ id, parentId, reason }: { id: string; parentId: string; reason: string }) => api.delete<KidDetail>(`/kids/${id}/guardians/${parentId}`, { confirm: true, reason }));
export const useRecordConsent = () =>
  useKidMutation(({ id, ...body }: { id: string; purpose: ConsentPurpose; evidenceNote?: string | null }) => api.post<KidDetail>(`/kids/${id}/consents`, body));
export const useWithdrawConsent = () =>
  useKidMutation(({ id, consentId, reason }: { id: string; consentId: string; reason: string }) => api.post<KidDetail>(`/kids/${id}/consents/${consentId}/withdraw`, { confirm: true, reason }));
export const useAddEnrolment = () =>
  useKidMutation(({ id, ...body }: { id: string; batchId: string; startDate?: string; sessionsTotal?: number; renewalOfId?: string; renewalVersion?: number; ageBandOverrideReason?: string | null; paymentNote?: string | null }) =>
    api.post<KidDetail>(`/kids/${id}/enrolments`, body));
export const useWithdrawEnrolment = () =>
  useKidMutation(({ id, reason, effectiveDate, version }: { id: string; reason: string; effectiveDate: string; version: number }) =>
    api.post<KidDetail>(`/enrolments/${id}/withdraw`, { confirm: true, reason, effectiveDate, version }));

export interface CareNotes {
  specialNeedsNotes: string | null;
  medicalNotes: string | null;
}

/** Reading notes is logged on the server, so it only happens when the admin asks (a mutation, not an automatic query). */
export const useReadCareNotes = () => useMutation({ mutationFn: (id: string) => api.get<CareNotes>(`/kids/${id}/sensitive`) });
export const useSaveCareNotes = () =>
  useMutation({ mutationFn: ({ id, ...body }: { id: string; specialNeedsNotes?: string; medicalNotes?: string }) => api.put<{ ok: true }>(`/kids/${id}/sensitive`, body) });

/** Creates a one-time link for the parent to choose their own password. Returned so it can be shared on WhatsApp. */
export const useInviteGuardian = () =>
  useMutation({ mutationFn: ({ id, parentId }: { id: string; parentId: string }) => api.post<{ link: string }>(`/kids/${id}/guardians/${parentId}/invite`) });
