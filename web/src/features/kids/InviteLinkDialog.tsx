import { Check, Copy, MessageCircle } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Dialog } from '../../components/ui/Dialog';
import type { Guardian } from './api';

/** The one-time sign-in link for a parent. Shown once: share it on WhatsApp or copy it. The admin never sees the password. */
export function InviteLinkDialog({ guardian, link, onClose }: { guardian: Guardian | null; link: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const message = guardian && link ? `Hello ${guardian.fullName}, please set your Little Spartans password here (valid for 3 days): ${link}` : '';
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? '');
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <Dialog open={guardian !== null && link !== null} onClose={onClose} title="Login Link Ready" size="sm">
      <div className="space-y-4">
        <p className="text-slate-700">{guardian?.fullName} chooses their own password with this link. It works once and expires in 3 days. {guardian?.email ? `We also emailed it to ${guardian.email}.` : ''}</p>
        <p className="break-all rounded-xl bg-slate-50 p-3 text-sm text-slate-800" data-testid="invite-link">{link}</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="secondary" onClick={() => void copy()}>{copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />} {copied ? 'Copied' : 'Copy link'}</Button>
          {guardian && <a href={`https://wa.me/${guardian.phoneE164.replace('+', '')}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 font-semibold text-white hover:bg-emerald-800"><MessageCircle className="h-4 w-4" aria-hidden="true" /> Send on WhatsApp</a>}
        </div>
        <Button fullWidth onClick={onClose}>Done</Button>
      </div>
    </Dialog>
  );
}
