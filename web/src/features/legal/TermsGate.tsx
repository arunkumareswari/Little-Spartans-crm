import { useCallback, useEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { Spinner } from '../../components/ui/Spinner';
import { ErrorState } from '../../components/ui/States';
import { LEGAL_LABEL, useAcceptDocument, usePendingDocuments } from './api';
import { Markdown } from './Markdown';

/**
 * Forced acceptance (CUST-06, BR-10): a modal with no close button. "Accept" stays
 * disabled until the whole document has been scrolled to the end. The server also
 * blocks every other endpoint (403 TERMS_PENDING) until this is done.
 */
export function TermsGate() {
  const pending = usePendingDocuments(true);
  const accept = useAcceptDocument();
  const scroller = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(false);

  const doc = pending.data?.items[0];
  const remaining = pending.data?.items.length ?? 0;

  const checkEnd = useCallback(() => {
    const el = scroller.current;
    if (!el) return;
    // Short documents that fit without scrolling count as read.
    setAtEnd(el.scrollHeight - el.scrollTop - el.clientHeight <= 8);
  }, []);

  useEffect(() => {
    setAtEnd(false);
    // Wait a frame so the new document has been laid out before measuring.
    const frame = requestAnimationFrame(checkEnd);
    if (scroller.current) scroller.current.scrollTop = 0;
    return () => cancelAnimationFrame(frame);
  }, [doc?.id, checkEnd]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-navy-900/70 p-3 sm:p-6" role="dialog" aria-modal="true" aria-labelledby="terms-title">
      <div className="flex max-h-full w-full max-w-2xl flex-col overflow-hidden rounded-3xl bg-white shadow-xl">
        <header className="border-b border-slate-200 px-5 py-4 sm:px-6">
          <p className="text-sm font-semibold text-brand-600">
            {remaining > 1 ? `Step 1 of ${remaining}` : 'Before you continue'}
          </p>
          <h1 id="terms-title" className="text-xl font-bold sm:text-2xl">{doc ? LEGAL_LABEL[doc.type] : 'Terms & Conditions'}</h1>
          {doc && <p className="text-sm text-slate-600">Version {doc.version}</p>}
        </header>

        <div
          ref={scroller}
          onScroll={checkEnd}
          tabIndex={0}
          role="region"
          aria-label="Document text. Scroll to the end to accept."
          className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 sm:px-6"
        >
          {pending.isLoading && <Spinner />}
          {pending.isError && <ErrorState error={pending.error} onRetry={() => void pending.refetch()} />}
          {doc && <Markdown source={doc.contentMd} />}
        </div>

        <footer className="border-t border-slate-200 px-5 py-4 sm:px-6">
          {!atEnd && doc && <p className="mb-2 text-sm text-slate-700">Scroll to the end of the document to enable the button.</p>}
          {accept.isError && <p role="alert" className="mb-2 text-sm font-medium text-red-800">{accept.error.message}</p>}
          <Button fullWidth disabled={!doc || !atEnd} loading={accept.isPending} onClick={() => doc && accept.mutate(doc.id)}>
            I Have Read and Accept
          </Button>
        </footer>
      </div>
    </div>
  );
}
