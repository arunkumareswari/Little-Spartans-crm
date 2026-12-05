// Academy name, tagline and contact details (Academy Settings screen).
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getAcademyProfile, saveAcademyProfile } from '../../services/reports';

export function useAcademyProfileApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const query = useQuery({ queryKey: ['settings', 'profile'], queryFn: getAcademyProfile });

  return {
    profile: query.data,
    loadError: query.error,
    updateAcademyGeneralInfo: async (profile) => {
      try {
        await saveAcademyProfile(profile);
        addToast('Academy details saved.', 'success');
      } catch (error) {
        addToast(error.message, 'error');
      }
      await qc.invalidateQueries({ queryKey: ['settings', 'profile'] });
    },
  };
}
