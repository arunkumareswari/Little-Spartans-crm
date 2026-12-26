import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import Modal from '../../components/common/Modal';
import { useCrm } from '../../context/CrmContext';
import { formatDisplayDate } from '../../services/enquiryFunnelService';
import { activateEnrolment } from '../../services/kids';

/** After a payment: the kid's pending packs (enrolled, waiting for payment) can be activated here. */
export default function ActivatePackModal({ target, onClose }) {
  const { addToast } = useCrm();
  const queryClient = useQueryClient();
  const [busyId, setBusyId] = useState(null);
  const activate = async (pack) => {
    setBusyId(pack.id);
    try {
      await activateEnrolment(pack.id);
      await queryClient.invalidateQueries({ queryKey: ['kids'] });
      addToast('Pack activated. The kid now shows in the classes.', 'success');
      onClose();
    } catch (error) {
      addToast(error.message, 'error');
    } finally {
      setBusyId(null);
    }
  };
  return (
    <Modal isOpen={Boolean(target)} onClose={onClose} title="Activate the kid's pack" subtitle={target ? `${target.name} has a pack waiting for payment. Activate it so the kid shows in the classes.` : ''}>
      <div className="space-y-2">
        {(target?.packs || []).map((pack) => (
          <div key={pack.id} className="flex items-center justify-between gap-3 p-3 rounded-xl border border-[#172B5014] bg-[#F8FAFC]">
            <div className="text-xs">
              <p className="font-extrabold text-[#172B50]">{pack.program.name} · {pack.batch.name}</p>
              <p className="text-[#172B50]/60">{pack.center.name} · {pack.sessionsTotal} sessions from {formatDisplayDate(pack.startDate)}</p>
            </div>
            <button type="button" disabled={busyId === pack.id} onClick={() => activate(pack)} className="px-4 py-2 rounded-xl text-xs font-extrabold bg-[#F4510B] text-white hover:brightness-110 disabled:opacity-50 cursor-pointer whitespace-nowrap">
              {busyId === pack.id ? 'Activating...' : 'Activate Pack'}
            </button>
          </div>
        ))}
        <div className="flex justify-end pt-2">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-slate-100 cursor-pointer">Later</button>
        </div>
      </div>
    </Modal>
  );
}
