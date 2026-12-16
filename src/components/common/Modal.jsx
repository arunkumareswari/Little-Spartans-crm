import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

export default function Modal({ isOpen, onClose, title, titleAction, subtitle, children, maxWidth = "max-w-[620px]", width }) {
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const modalContent = (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#172B5070] backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div 
        className={`${maxWidth} bg-white rounded-2xl shadow-dropdown border border-[#172B501A] overflow-hidden flex flex-col`}
        style={{
          width: width || 'min(620px, calc(100vw - 32px))',
          maxWidth: maxWidth === 'max-w-[620px]' ? '620px' : undefined,
          maxHeight: 'calc(100dvh - 32px)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 py-3.5 sm:py-4 border-b border-[#172B5015] bg-[#FFF4E8]">
          <div className="min-w-0">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-extrabold text-[#172B50] tracking-tight break-words">{title}</h3>
              {titleAction}
            </div>
            {subtitle && <p className="text-xs text-[#172B50] opacity-75 mt-0.5 break-words">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-1.5 rounded-xl text-[#172B50] hover:bg-white hover:text-[#F4510B] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="flex-1 min-h-0 px-4 sm:px-6 py-4 sm:py-5 overflow-y-auto space-y-4">
          {children}
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }

  return modalContent;
}
