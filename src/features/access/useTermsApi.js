// Parent terms for the Admin screen: the draft lives on the server. (Publishing to parents comes with the parent portal.)
import { useMemo, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { getTermsDraft, saveTermsDraft } from '../../services/access';
import { PARENT_DOS_AND_DONTS_DOC, TERMS_AND_CONDITIONS_DOC } from '../../data/termsAndPoliciesContent';

/** The academy's own wording, used until the first change is saved. */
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
    loadError: draftQuery.error || null,
    termsDocument: { ...TERMS_AND_CONDITIONS_DOC, version: content.version, sections: content.sections },
    dosDontsDocument: { ...PARENT_DOS_AND_DONTS_DOC, version: content.conductVersion, dos: content.dos, donts: content.donts, acknowledgement: content.acknowledgement },
    addTermsSection: (section) =>
      save((c) => ({ ...c, sections: renumber([...c.sections, { number: c.sections.length + 1, title: section.title, points: section.points }]) }), 'Section added.'),
    updateTermsSection: (number, fields) =>
      save((c) => ({ ...c, sections: c.sections.map((s) => (s.number === number ? { ...s, title: fields.title, points: fields.points } : s)) }), 'Section saved.'),
    deleteTermsSection: (number) => save((c) => ({ ...c, sections: renumber(c.sections.filter((s) => s.number !== number)) }), 'Section removed.', 'info'),
    addConductRule: (type, text) => save((c) => ({ ...c, [listKey(type)]: [...c[listKey(type)], text] }), 'Rule added.'),
    updateConductRule: (type, index, text) => save((c) => ({ ...c, [listKey(type)]: c[listKey(type)].map((v, i) => (i === index ? text : v)) }), 'Rule saved.'),
    deleteConductRule: (type, index) => save((c) => ({ ...c, [listKey(type)]: c[listKey(type)].filter((_, i) => i !== index) }), 'Rule removed.', 'info'),
  };
}
