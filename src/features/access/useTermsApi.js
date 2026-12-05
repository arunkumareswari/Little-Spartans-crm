// Parent terms for the Admin screen: the draft lives on the server; publishing creates a new version.
import { useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getTermsDraft, listAcceptances, publishTermsDraft, saveTermsDraft } from '../../services/access';
import { PARENT_DOS_AND_DONTS_DOC, TERMS_AND_CONDITIONS_DOC } from '../../data/termsAndPoliciesContent';
import { ROLE_LABEL, when } from './auditText';

/** The academy's own wording, used until the first draft is saved and by "reset to default". */
const template = () => ({
  version: TERMS_AND_CONDITIONS_DOC.version || '1.0',
  conductVersion: PARENT_DOS_AND_DONTS_DOC.version || '1.0',
  sections: TERMS_AND_CONDITIONS_DOC.sections.map((s, i) => ({ number: s.number || i + 1, title: s.title, points: [...s.points] })),
  dos: [...PARENT_DOS_AND_DONTS_DOC.dos],
  donts: [...PARENT_DOS_AND_DONTS_DOC.donts],
  acknowledgement: PARENT_DOS_AND_DONTS_DOC.acknowledgement || '',
});

export function useTermsApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();
  const draftQuery = useQuery({ queryKey: ['terms', 'draft'], queryFn: getTermsDraft });
  const acceptancesQuery = useQuery({ queryKey: ['terms', 'acceptances'], queryFn: listAcceptances });

  const content = useMemo(() => draftQuery.data || template(), [draftQuery.data]);
  // Quick successive edits must build on each other, not on what was last loaded.
  const latest = useRef(content);
  latest.current = content;
  const queue = useRef(Promise.resolve());

  const save = (change, message, tone = 'success') => {
    if (draftQuery.isPending || draftQuery.error) {
      addToast('The terms have not loaded yet.', 'error');
      return queue.current;
    }
    const next = change(latest.current);
    latest.current = next;
    qc.setQueryData(['terms', 'draft'], next);
    queue.current = queue.current.then(async () => {
      try {
        await saveTermsDraft(next);
        if (message) addToast(message, tone);
      } catch (error) {
        addToast(error.message, 'error');
        await qc.invalidateQueries({ queryKey: ['terms', 'draft'] });
      }
    });
    return queue.current;
  };

  const listKey = (type) => (type === 'dos' ? 'dos' : 'donts');
  const renumber = (sections) => sections.map((s, i) => ({ ...s, number: i + 1 }));

  return {
    loadError: draftQuery.error || acceptancesQuery.error || null,
    termsDocument: { ...TERMS_AND_CONDITIONS_DOC, version: content.version, sections: content.sections },
    dosDontsDocument: { ...PARENT_DOS_AND_DONTS_DOC, version: content.conductVersion, dos: content.dos, donts: content.donts, acknowledgement: content.acknowledgement },
    termsAcceptances: (acceptancesQuery.data || [])
      .filter((a) => a.type === 'TERMS' || a.type === 'PARENT_DOS_DONTS')
      .map((a) => ({
        id: a.id,
        userName: a.userName,
        userEmail: a.userEmail || '',
        userRole: ROLE_LABEL.PARENT,
        termsVersion: a.type === 'TERMS' ? a.version : '—',
        dosDontsVersion: a.type === 'PARENT_DOS_DONTS' ? a.version : '—',
        termsAcceptedAt: when(a.acceptedAt),
        ipAddress: a.ip || '',
        status: 'Accepted',
      })),
    addTermsSection: (section) =>
      save((c) => ({ ...c, sections: renumber([...c.sections, { number: c.sections.length + 1, title: section.title, points: section.points }]) }), 'Section added to the draft.'),
    updateTermsSection: (number, fields) =>
      save((c) => ({ ...c, sections: c.sections.map((s) => (s.number === number ? { ...s, title: fields.title, points: fields.points } : s)) }), `Section ${number} updated.`),
    deleteTermsSection: (number) => save((c) => ({ ...c, sections: renumber(c.sections.filter((s) => s.number !== number)) }), `Section ${number} deleted.`, 'info'),
    addConductRule: (type, text) => save((c) => ({ ...c, [listKey(type)]: [...c[listKey(type)], text] }), 'Guideline added.'),
    updateConductRule: (type, index, text) => save((c) => ({ ...c, [listKey(type)]: c[listKey(type)].map((v, i) => (i === index ? text : v)) }), 'Guideline updated.'),
    deleteConductRule: (type, index) => save((c) => ({ ...c, [listKey(type)]: c[listKey(type)].filter((_, i) => i !== index) }), 'Guideline removed.', 'info'),
    updateParentAcknowledgementText: (text) => save((c) => ({ ...c, acknowledgement: text }), 'Acknowledgement statement updated.'),
    resetTermsDataToDefault: () => {
      if (!window.confirm('Replace the draft with the academy default wording?')) return;
      save((c) => ({ ...template(), version: c.version, conductVersion: c.conductVersion }), 'Draft restored to the academy default.', 'info');
    },
    publishNewTermsVersion: async ({ termsVersion, dosDontsVersion }) => {
      await save((c) => c);
      try {
        await publishTermsDraft(termsVersion || content.version, dosDontsVersion || content.conductVersion);
        addToast(`Version ${termsVersion || content.version} published.`, 'success');
      } catch (error) {
        addToast(error.message, 'error');
      }
      await qc.invalidateQueries({ queryKey: ['terms'] });
    },
    resetTermsAcceptanceForTesting: () => addToast('Acceptance records are kept and cannot be reset.', 'warning'),
  };
}
