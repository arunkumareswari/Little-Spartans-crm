import { useQuery } from '@tanstack/react-query';
import { api, type Page } from '../../lib/api';

export type ProgramFamily = 'MULTI_SPORTS' | 'GYMNASTICS' | 'YOGA' | 'JUDO';

export interface Program {
  id: string;
  name: string;
  family: ProgramFamily;
  minAgeMonths: number;
  maxAgeMonths: number;
  defaultSessionsTotal: number;
  termWeeks: number;
  descriptionMd: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

export const FAMILY_LABEL: Record<ProgramFamily, string> = {
  MULTI_SPORTS: 'Multi-Sports',
  GYMNASTICS: 'Gymnastics',
  YOGA: 'Yoga',
  JUDO: 'Judo',
};

/** 18 → "1.5", 30 → "2.5", 60 → "5" */
export function monthsToYears(months: number): string {
  const years = months / 12;
  return Number.isInteger(years) ? String(years) : years.toFixed(1);
}

export function useProgramsList() {
  return useQuery({
    queryKey: ['programs'],
    queryFn: ({ signal }) => api.get<Page<Program>>('/programs', { limit: 100 }, signal),
  });
}
