import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <p className="font-display text-6xl font-extrabold text-brand-600">404</p>
      <h1 className="mt-2 text-2xl font-bold">Page not found</h1>
      <p className="mt-1 text-slate-600">The page you are looking for does not exist.</p>
      <Link to="/" className="mt-6 inline-flex min-h-tap items-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
        Go to home
      </Link>
    </div>
  );
}
