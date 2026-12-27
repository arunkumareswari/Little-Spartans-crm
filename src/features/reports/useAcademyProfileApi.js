// Academy name, tagline and contact details (Settings, Academy tab).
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
    /** Returns whether it was saved, so the form keeps what was typed after an error. */
    updateAcademyGeneralInfo: async (profile) => {
      let saved = false;
      try {
        await saveAcademyProfile(profile);
        saved = true;
        addToast('Academy details saved.', 'success');
      } catch (error) {
        addToast(error.message, 'error');
      }
      await qc.invalidateQueries({ queryKey: ['settings', 'profile'] });
      return saved;
    },
  };
}
