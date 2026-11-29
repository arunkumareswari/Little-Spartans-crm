import { Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { SportsBallsCorner } from './SportsBallsCorner';

/**
 * The sign-in screen: logo artwork on the left, a card with orange corner swooshes on the right,
 * sports balls in the bottom corner (the ZenConnect look). On phones the artwork shrinks above the card.
 */
export function SignInShell({ children }: { children: ReactNode }) {
  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-x-hidden bg-white px-4 py-8 text-navy-900 sm:px-6 lg:px-10">
      <div className="pointer-events-none absolute bottom-0 left-0 z-0 hidden p-2 sm:block sm:p-4 lg:p-6">
        <SportsBallsCorner position="bottom-left" className="w-[230px] sm:w-[300px] md:w-[360px] lg:w-[420px] max-w-[85vw]" />
      </div>

      <div className="relative z-10 mx-auto flex w-full max-w-[1060px] flex-col items-center justify-center gap-6 lg:flex-row lg:gap-14">
        <div className="flex w-full justify-center lg:w-1/2">
          <img
            src="/assets/zenconnect-logo.webp" alt="Little Spartans ZenConnect" width={440} height={334} fetchPriority="high"
            className="h-auto w-[200px] max-w-full object-contain sm:w-[300px] lg:w-[385px]"
          />
        </div>

        <main className="relative w-full max-w-[425px] overflow-hidden rounded-[28px] border border-navy-900/10 bg-white px-6 pb-6 pt-7 shadow-[0_20px_50px_rgba(23,43,80,0.08),0_4px_16px_rgba(23,43,80,0.03)] sm:rounded-[32px] sm:px-8 lg:w-1/2">
          <svg className="pointer-events-none absolute left-0 top-0 z-0 h-24 w-24" viewBox="0 0 100 100" fill="none" aria-hidden="true">
            <path d="M 0 0 L 80 0 C 55 4, 25 20, 8 48 C 3 58, 1 70, 0 85 Z" fill="#F4510B" />
            <path d="M 0 85 C 3 65, 12 45, 28 30 C 45 15, 68 3, 95 0 L 98 0 C 70 5, 42 20, 24 38 C 8 56, 1 74, 0 92 Z" fill="#F4510B" opacity="0.85" />
          </svg>
          <svg className="pointer-events-none absolute bottom-0 right-0 z-0 h-24 w-24" viewBox="0 0 100 100" fill="none" aria-hidden="true">
            <path d="M 100 100 L 20 100 C 45 96, 75 80, 92 52 C 97 42, 99 30, 100 15 Z" fill="#F4510B" />
            <path d="M 100 15 C 97 35, 88 55, 72 70 C 55 85, 32 97, 5 100 L 2 100 C 30 95, 58 80, 76 62 C 92 44, 99 26, 100 8 Z" fill="#F4510B" opacity="0.85" />
          </svg>

          <div className="relative z-10">
            <div className="mb-1 flex justify-center"><Trophy className="h-10 w-10 text-brand-500" aria-hidden="true" /></div>
            <h1 className="text-center text-[24px] font-extrabold tracking-tight">Welcome to ZenConnect</h1>
            <svg className="mx-auto mt-1 h-2 w-36" viewBox="0 0 144 8" fill="none" aria-hidden="true">
              <path d="M 4 2 Q 72 8 140 2" stroke="#F4510B" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
            <p className="mx-auto mt-2 max-w-[270px] text-center text-sm font-medium leading-snug text-navy-800">
              Sign in to manage, track and grow the Little Spartans community.
            </p>
            <div className="mt-5">{children}</div>
            <p className="mt-5 border-t border-slate-200 pt-3 text-center text-sm text-navy-600">
              New to <strong className="font-bold text-navy-900">ZenConnect</strong>? Contact your academy administrator.
            </p>
          </div>
        </main>
      </div>
    </div>
  );
}
