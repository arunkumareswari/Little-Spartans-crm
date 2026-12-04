import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, GraduationCap, Plus, UserPlus, Users } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';

export default function QuickAddFab({
  onAddEnquiry,
  onAddKid,
  onEnrollKid,
  onScheduleDemo,
}) {
  const { setCurrentView, setActiveSubTab } = useCrm();
  const [isOpen, setIsOpen] = useState(false);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-[9998]"
          onClick={() => setIsOpen(false)}
        />
      )}
      <div className="fixed bottom-6 right-6 z-[9999] flex flex-col items-end gap-2.5">
        {isOpen && (
          <div className="bg-white rounded-2xl border border-[#172B5018] shadow-xl p-2 w-48 space-y-1 animate-in fade-in slide-in-from-bottom-2 duration-150">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onAddEnquiry) onAddEnquiry();
                else setCurrentView('enquiries');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors cursor-pointer"
            >
              <UserPlus className="w-4 h-4 text-[#F4510B]" />
              <span>Add Enquiry</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onAddKid) onAddKid();
                else setCurrentView('students');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#F4510B]" />
              <span>Add Kid</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onEnrollKid) onEnrollKid();
                else {
                  setCurrentView('programs');
                  if (setActiveSubTab) setActiveSubTab('enrollment_requests');
                }
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors cursor-pointer"
            >
              <GraduationCap className="w-4 h-4 text-[#F4510B]" />
              <span>Enroll Kid</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                if (onScheduleDemo) onScheduleDemo();
                else setCurrentView('demos');
              }}
              className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] hover:text-[#F4510B] transition-colors cursor-pointer"
            >
              <Calendar className="w-4 h-4 text-[#F4510B]" />
              <span>Schedule Demo</span>
            </button>
          </div>
        )}
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          aria-label="Quick Add Actions"
          className="w-16 h-16 rounded-full bg-[#F4510B] hover:bg-[#d94406] text-white shadow-xl flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
        >
          <Plus className={`w-7 h-7 transition-transform duration-200 ${isOpen ? 'rotate-45' : ''}`} />
        </button>
      </div>
    </>,
    document.body
  );
}
