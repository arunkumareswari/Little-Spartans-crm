import { NavLink } from 'react-router-dom';
import { fullPath, type NavItem, type RoleNavigation } from '../config/navigation';

interface NavListProps {
  nav: RoleNavigation;
  items: NavItem[];
  tone: 'dark' | 'light';
  onNavigate?: () => void;
}

const TONES = {
  dark: {
    base: 'text-slate-200 hover:bg-white/10 hover:text-white',
    active: 'bg-white text-navy-900 hover:bg-white hover:text-navy-900',
  },
  light: {
    base: 'text-navy-800 hover:bg-brand-100',
    active: 'bg-brand-600 text-white hover:bg-brand-600',
  },
} as const;

/** Vertical list of navigation links; the current page is marked with aria-current. */
export function NavList({ nav, items, tone, onNavigate }: NavListProps) {
  const t = TONES[tone];
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <li key={item.path}>
            <NavLink
              to={fullPath(nav, item)}
              end={item.path === ''}
              onClick={onNavigate}
              className={({ isActive }) =>
                `flex min-h-tap items-center gap-3 rounded-xl px-3 text-[15px] font-medium transition-colors duration-150 ${isActive ? t.active : t.base}`
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}
