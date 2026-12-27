import React, { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import AppSelect from '../../components/common/AppSelect';
import { listPrograms } from '../../services/catalogue';
import { listPlans } from '../../services/membershipPlans';
import { previewEnrolment } from '../../services/kids';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { rupees } from './useMembershipPlansApi';
import { classCountText, plansFor } from './planClasses';

/** The active plans a program (by id or name) offers, and every active program. */
export function useProgramPlans(program) {
  const programs = useQuery({ queryKey: ['programs', 'active'], queryFn: listPrograms, staleTime: 5 * 60 * 1000 });
  const plans = useQuery({ queryKey: ['membership-plans'], queryFn: () => listPlans() });
  return useMemo(() => {
    const found = (programs.data || []).find((p) => p.id === program || p.name === program) || null;
    return { programs: programs.data || [], program: found, plans: found ? plansFor(found, plans.data || []) : [], loaded: Boolean(programs.data && plans.data) };
  }, [programs.data, plans.data, program]);
}

/** The server's first and last class of an enrolment not saved yet; null until everything is chosen. */
export function useEnrolmentDates({ batchId, startDate, dob, planId }) {
  const ready = Boolean(planId && batchId && startDate && dob);
  const preview = useQuery({
    queryKey: ['enrolment-preview', batchId, startDate, dob, planId],
    queryFn: () => previewEnrolment({ batchId, startDate, dob, planId }),
    enabled: ready,
    retry: false,
  });
  return ready ? preview.data || null : null;
}

/**
 * Picks the membership plan of an enrolment. The program and the plan decide the number of classes; once the batch,
 * the start date and the birth date are chosen, the server's first and last class dates are shown.
 * `summary={false}` leaves that line out, for a form that shows it itself.
 */
export default function PlanPicker({ program, value, onChange, batchId = '', startDate = '', dob = '', label = 'Membership Plan', className = '', labelClassName = 'text-xs font-bold text-[#172B50] block mb-1', summary = true }) {
  const { program: chosen, plans, loaded } = useProgramPlans(program);
  const plan = plans.find((p) => p.id === value) || null;
  // A plan of the earlier program is not kept when the new program does not offer it. While the plans are still loading, nothing is known yet.
  useEffect(() => {
    if (loaded && value && chosen && !plan) onChange('');
  }, [loaded, value, chosen, plan, onChange]);

  const dates = useEnrolmentDates({ batchId, startDate, dob, planId: summary && plan ? value : '' });

  return (
    <div>
      <label className={labelClassName}>{label}{plans.length > 0 ? ' *' : ''}</label>
      <AppSelect aria-label={label} required={plans.length > 0} value={value} onChange={(e) => onChange(e.target.value)} className={className}>
        <option value="">{plans.length > 0 ? 'Choose a plan' : 'No plan for this program'}</option>
        {plans.map((p) => (
          <option key={p.id} value={p.id}>{p.name} ({rupees(p.priceInr)})</option>
        ))}
      </AppSelect>
      {summary && plan && chosen && (
        <p className="mt-1 text-[11px] font-semibold text-[#172B50]/70">
          {classCountText(plan, chosen)}
          {dates?.firstSessionDate && dates?.endDate ? `, ${formatDisplayDate(dates.firstSessionDate)} to ${formatDisplayDate(dates.endDate)}` : ''}
        </p>
      )}
    </div>
  );
}
