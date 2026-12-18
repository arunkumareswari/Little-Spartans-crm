import React, { useRef } from 'react';
import { FileText, Image as ImageIcon, Paperclip, UploadCloud, X } from 'lucide-react';

// Payment proof: a UPI screenshot or a scanned receipt or cheque. Contract: server payment.routes.ts (proof, /:id/proof).
export const PROOF_TYPES = ['image/jpeg', 'image/png', 'application/pdf'];
export const MAX_PROOF_BYTES = 5 * 1024 * 1024;
export const proofUrl = (paymentId) => `/api/v1/payments/${paymentId}/proof`;

const sizeLabel = (bytes) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/** Checks a picked file and reads it as a data URL: { name, size, dataUrl } or { error }. */
export function readProof(file) {
  if (!PROOF_TYPES.includes(file.type)) return Promise.resolve({ error: 'The payment proof must be a JPG, PNG or PDF file.' });
  if (file.size > MAX_PROOF_BYTES) return Promise.resolve({ error: 'The payment proof must be under 5 MB.' });
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ name: file.name, size: file.size, dataUrl: String(reader.result) });
    reader.onerror = () => resolve({ error: 'Could not read that file. Try again.' });
    reader.readAsDataURL(file);
  });
}

/** A hidden file input; `children` is the visible trigger, given an `open` function. */
export function ProofFileInput({ onPicked, children }) {
  const input = useRef(null);
  const pick = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onPicked(await readProof(file));
  };
  return (
    <>
      <input ref={input} type="file" accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf" className="hidden" onChange={pick} data-testid="proof-input" />
      {children(() => input.current?.click())}
    </>
  );
}

const tile = 'w-full h-[42px] px-3 rounded-xl border border-dashed flex items-center gap-2.5 text-sm';

/**
 * The form's proof tile: dashed "Upload proof" until a file is picked, then the file with its size and a remove button.
 * `existingUrl` is the proof already saved on the payment (Edit): it can be viewed or replaced.
 */
export function ProofPicker({ proof, onChange, onError, existingUrl = null }) {
  if (proof) {
    const Icon = proof.dataUrl?.startsWith('data:application/pdf') ? FileText : ImageIcon;
    return (
      <div className={`${tile} border-emerald-300 bg-emerald-50/60 text-[#172B50]`}>
        <Icon className="w-4 h-4 shrink-0 text-emerald-600" />
        <span className="truncate font-semibold">{proof.name}</span>
        <span className="shrink-0 text-xs text-[#172B50]/55">{sizeLabel(proof.size)}</span>
        <button type="button" onClick={() => onChange(null)} className="ml-auto p-0.5 rounded-md hover:bg-white cursor-pointer" aria-label="Remove payment proof">
          <X className="w-4 h-4" />
        </button>
      </div>
    );
  }
  return (
    <ProofFileInput onPicked={(r) => (r.error ? onError(r.error) : onChange(r))}>
      {(open) => existingUrl ? (
        <div className={`${tile} border-[#172B5022] bg-[#FFF9F5] text-[#172B50]`}>
          <Paperclip className="w-4 h-4 shrink-0 text-[#F4510B]" />
          <a href={existingUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-[#F4510B] hover:underline">View proof</a>
          <button type="button" onClick={open} className="ml-auto text-xs font-extrabold text-[#172B50]/70 hover:text-[#F4510B] cursor-pointer">Replace</button>
        </div>
      ) : (
        <button type="button" onClick={open} className={`${tile} border-[#F4510B66] bg-[#FFF9F5] text-[#172B50] hover:bg-[#FFF1E6] hover:border-[#F4510B] cursor-pointer`}>
          <UploadCloud className="w-4 h-4 shrink-0 text-[#F4510B]" />
          <span className="font-bold">Upload proof</span>
          <span className="ml-auto text-[11px] text-[#172B50]/50">JPG, PNG, PDF · 5 MB</span>
        </button>
      )}
    </ProofFileInput>
  );
}
