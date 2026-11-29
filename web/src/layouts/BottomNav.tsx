import { NavLink } from 'react-router-dom';
import { fullPath, MORE_ICON, type RoleNavigation } from '../config/navigation';

/** Mobile bottom bar for Coach and Parent (max 4 items + More), thumb-reachable, 56px tall. */
export function BottomNav({ nav, onMore }: { nav: RoleNavigation; onMore: () => void }) {
  const items = nav.items.filter((i) => i.bottomNav).slice(0, 4);
  const More = MORE_ICON;
  const itemClass = 'flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-xs font-medium';
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul className="flex">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <li key={item.path} className="flex flex-1">
              <NavLink
                to={fullPath(nav, item)}
                end={item.path === ''}
                className={({ isActive }) => `${itemClass} ${isActive ? 'text-brand-600' : 'text-slate-600'}`}
              >
                <Icon className="h-6 w-6" aria-hidden="true" />
                {item.label}
              </NavLink>
            </li>
          );
        })}
        <li className="flex flex-1">
          <button type="button" onClick={onMore} className={`${itemClass} text-slate-600`}>
            <More className="h-6 w-6" aria-hidden="true" />
            More
          </button>
        </li>
      </ul>
    </nav>
  );
}
