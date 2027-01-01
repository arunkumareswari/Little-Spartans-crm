import React from 'react';
import { ChevronRight } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import { findActiveNav } from './adminNav';
import { findPortalNav } from './portalNav';
import WhatsAppButton from './WhatsAppButton';

/**
 * Where the open page sits in its portal's menu: the crumbs, the icon and the title.
 * Admin: Section › Page, titled by the section. Super Coach / Coach (flat menus): Portal › Page, titled by the page.
 */
function placeOf(currentPortal, currentView, activeSubTab) {
  if (currentPortal === 'super_coach' || currentPortal === 'coach') {
    const found = findPortalNav(currentPortal, currentView, activeSubTab);
    if (!found) return null;
    return {
      crumbs: found.child ? [found.portal.label, found.page.label, found.child.label] : [found.portal.label, found.page.label],
      icon: found.page.icon,
      title: found.page.label,
    };
  }
  const found = findActiveNav(currentView, activeSubTab);
  if (!found) return null;
  return {
    crumbs: [found.group.label, found.page.label],
    icon: found.group.icon,
    title: found.group.label,
  };
}

/**
 * The header card at the top of every page of the Admin, Super Coach and Coach portals: "Section › Page",
 * an icon and a title (no description under it), taken from the portal's sidebar menu. `actions` (the page's own
 * buttons and filters) sit on the right. A page reached without its own menu entry (e.g. Compensation Classes,
 * opened from My Attendance) passes `title` and `icon`: they replace the last crumb and the title.
 */
export default function PageHeader({ actions = null, title, icon, inlineActionsOnMobile = false }) {
  const { currentPortal, currentView, activeSubTab } = useCrm();
  const place = placeOf(currentPortal, currentView, activeSubTab);
  const Icon = icon || place?.icon || null;
  const heading = title || place?.title || '';
  const crumbs = place ? (title ? [...place.crumbs.slice(0, -1), title] : place.crumbs) : [heading];

  return (
    <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 sm:p-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1.5 min-w-0">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold text-[#172B50]/60 tracking-wide uppercase">
            {crumbs.map((crumb, i) => (
              <React.Fragment key={`${crumb}-${i}`}>
                {i > 0 && <ChevronRight className="w-3 h-3 text-[#172B50]/40" />}
                <span className={i === crumbs.length - 1 ? 'text-[#F4510B]' : undefined} aria-current={i === crumbs.length - 1 ? 'page' : undefined}>
                  {crumb}
                </span>
              </React.Fragment>
            ))}
          </nav>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              {Icon && (
                <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-[#FFF5ED] to-[#FFE8D6] text-[#F4510B] border border-[#F4510B30] shadow-2xs flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 sm:w-5 sm:h-5 text-[#F4510B]" />
                </div>
              )}
              <h1 className="text-lg sm:text-2xl font-black text-[#172B50] tracking-tight min-w-0 truncate">{heading}</h1>
            </div>
            <div className="sm:hidden shrink-0 flex items-center gap-1.5">
              {inlineActionsOnMobile && actions}
              <WhatsAppButton />
            </div>
          </div>
        </div>
        <div className={`${inlineActionsOnMobile ? 'hidden sm:flex' : 'flex'} flex-wrap items-center gap-1.5 sm:gap-2 shrink-0`}>
          {actions}
          <div className="hidden sm:inline-flex">
            <WhatsAppButton />
          </div>
        </div>
      </div>
    </div>
  );
}
