import React, { useState, useEffect } from 'react';
import { Menu } from 'lucide-react';
import { useCrm } from './context/CrmContext';
import Sidebar from './components/common/Sidebar';
import MobileSplitDock from './components/common/MobileSplitDock';
import InboxWatcher from './features/notifications/InboxWatcher';
import ToastContainer from './components/common/ToastContainer';
import LoginModal from './components/common/LoginModal';
import SpartzenLoginPage from './components/auth/SpartzenLoginPage';
import MouseFloatingGlow from './components/common/MouseFloatingGlow';
import DailyMotivationalModal from './components/common/DailyMotivationalModal';
import FirstTimeTermsModal from './components/auth/FirstTimeTermsModal';
import ErrorBoundary from './components/common/ErrorBoundary';

// Admin Portal Master Modules
import { BrandSync } from './features/reports/useBrandApi';
import AdminDashboard from './portals/admin/AdminDashboard';
import EnquiryManagement from './portals/admin/EnquiryManagement';
import DemoManagementModule from './portals/admin/DemoManagementModule';
import PeopleManagementModule from './portals/admin/PeopleManagementModule';
import ProgramsClassesModule from './portals/admin/ProgramsClassesModule';
import AttendanceCompensationModule from './portals/admin/AttendanceCompensationModule';
import FeesPaymentsModule from './portals/admin/FeesPaymentsModule';
import ReportsSettingsModule from './portals/admin/ReportsSettingsModule';
import WhatsAppHub from './portals/admin/WhatsAppHub'; // PREVIEW ONLY
import TermsManagementModule from './portals/admin/TermsManagementModule';
import AcademySettings from './portals/admin/AcademySettings';

// Other Portals
import ParentPortalView from './portals/parent/ParentPortalView';
import CoachPortalView from './portals/coach/CoachPortalView';
import SuperCoachPortalView from './portals/supercoach/SuperCoachPortalView';
import SupportPortalView from './portals/support/SupportPortalView';
import EquipmentManagementModule from './portals/common/EquipmentManagementModule';
import EvaluationReviewModule from './portals/supercoach/EvaluationReviewModule';
import { fetchMe, toUiAccount } from './services/authApi';
import { useSessionEnd } from './features/access/useSessionEnd';

export default function App() {
  const {
    currentPortal,
    currentView,
    setCurrentPortal,
    isLoggedIn,
    sidebarOpen,
    setSidebarOpen,
    currentUser,
    checkUserTermsAcceptance,
    login,
    logout,
  } = useCrm();
  useSessionEnd(isLoggedIn, logout);

  // The server cookie session is the source of truth: nothing about the user is kept in the browser,
  // so every load asks the server who is signed in. Until it answers, nothing is drawn (no login-page flash).
  const [sessionChecked, setSessionChecked] = useState(false);
  useEffect(() => {
    let cancelled = false;
    // 401 means signed out. Anything else (server busy, 429, network) is retried a few times before
    // falling back to the login page, so a brief hiccup does not sign anyone out.
    const check = (attempt) =>
      fetchMe()
        .then((user) => {
          if (cancelled) return;
          const account = toUiAccount(user);
          login(account.role, account, { restored: true });
          setSessionChecked(true);
        })
        .catch((err) => {
          if (cancelled) return;
          if (err.status !== 401 && attempt < 3) setTimeout(() => check(attempt + 1), 1000 * attempt);
          else setSessionChecked(true);
        });
    check(1);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [forceShowTermsModal, setForceShowTermsModal] = useState(false);

  useEffect(() => {
    const handler = () => setForceShowTermsModal(true);
    window.addEventListener('little-spartans:open-terms-modal', handler);
    return () => window.removeEventListener('little-spartans:open-terms-modal', handler);
  }, []);

  // Role Guard: strictly enforce that currentPortal aligns with the authenticated user's role
  useEffect(() => {
    if (!isLoggedIn || !currentUser) return;
    const userRole = (currentUser.role || '').toLowerCase();
    let expectedPortal = 'admin';
    if (userRole === 'coach' || (userRole.includes('coach') && !userRole.includes('super'))) {
      expectedPortal = 'coach';
    } else if (userRole === 'super_coach' || userRole.includes('super')) {
      expectedPortal = 'super_coach';
    } else if (userRole === 'parent') {
      expectedPortal = 'parent';
    } else if (userRole === 'support') {
      expectedPortal = 'support';
    } else if (userRole === 'admin' || userRole === 'super_admin' || userRole.includes('admin') || userRole.includes('director')) {
      expectedPortal = 'admin';
    }

    if (expectedPortal !== 'admin' && currentPortal !== expectedPortal) {
      setCurrentPortal(expectedPortal);
    }
  }, [isLoggedIn, currentUser, currentPortal, setCurrentPortal]);

  if (!sessionChecked && !isLoggedIn) return null;

  // If logged out, display exact Little Spartans Spartzen login screen matching reference
  if (!isLoggedIn) {
    return (
      <>
        <SpartzenLoginPage />
        <ToastContainer />
      </>
    );
  }

  const isParentPortal = currentPortal === 'parent';
  const hasAcceptedTerms = checkUserTermsAcceptance
    ? checkUserTermsAcceptance(currentUser?.id, currentUser?.email, currentPortal)
    : true;
  // First-Time Terms & Conditions mandatory popup is strictly for the Parent Portal
  const shouldShowTermsModal = (isParentPortal && !hasAcceptedTerms) || forceShowTermsModal;

  // Render view for Admin Portal (Strictly 9 Master Modules + backwards-compatible routing)
  const renderAdminView = () => {
    switch (currentView) {
      // 1. Dashboard
      case 'dashboard':
        return <AdminDashboard />;

      // 2. Enquiries & Leads
      case 'enquiries':
        return <EnquiryManagement />;

      // Demo Management (Enquiry-to-Demo Conversion & Tracking)
      case 'demos':
        return <DemoManagementModule />;

      // 3. People Management (Kids / Students, Parents, Coaches)
      case 'people':
      case 'students':
      case 'kids':
      case 'parents':
      case 'coaches':
        return <PeopleManagementModule />;

      // 4. Programs & Classes (Sports Programs, Batches, Class Schedules, Coach Assignments)
      case 'programs':
      case 'classes':
      case 'batches':
      case 'schedules':
        return <ProgramsClassesModule />;

      // Evaluation & Quality Assurance (Two-Way Super Coach <-> Admin Evaluation Sync)
      case 'evaluations':
      case 'evaluation_review':
        return <EvaluationReviewModule />;

      // 5. Attendance & Compensation (Student Attendance, Coach Attendance, Compensation Classes)
      case 'attendance_compensation':
      case 'attendance':
      case 'compensation':
      case 'leaves':
      case 'coach_leaves':
        return <AttendanceCompensationModule />;

      // Fees & Payments
      case 'fees_payments':
      case 'payments':
      case 'fees':
      case 'invoices':
        return <FeesPaymentsModule />;

      case 'whatsapp': // PREVIEW ONLY
        return <WhatsAppHub />;

      // Sports & Events (competitions, certificates) and Communication are out of scope for this delivery and
      // hidden: their views (sports_events, competitions, certificates, communication, feedback, announcements)
      // fall through to the dashboard below.

      // 10. Reports & Settings (Analytics, Data Export, Backup & Recovery)
      case 'reports_settings':
      case 'reports':
      case 'export':
      case 'backup':
      case 'analytics':
        return <ReportsSettingsModule />;

      // 11. Settings & Configuration (Academy, Locations, Holidays, Terms, Staff Logins, Activity History)
      case 'settings':
      case 'academy_settings':
      case 'centers':
      case 'locations':
      case 'terms_policies':
      case 'terms':
      case 'policies':
        return <AcademySettings />;

      // 12. Sports Equipment Management (Academy-Wide Inventory & Sanctions)
      case 'equipment':
      case 'equipment_management':
        return <EquipmentManagementModule role="admin" />;

      default:
        return <AdminDashboard />;
    }
  };

  return (
    <div className="h-screen w-full bg-white text-[#172B50] flex overflow-hidden font-sans selection:bg-[#F4510B] selection:text-white">
      
      {/* ============================================================ */}
      {/* 1. LEFT SIDEBAR: Independent Navigation (100vh, fixed width) */}
      {/* ============================================================ */}
      <Sidebar />

      {/* ============================================================ */}
      {/* 2. RIGHT SECTION: Separate Header & Independent Dashboard    */}
      {/* ============================================================ */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden relative">
        
        {/* Ambient Mouse Floating Glow */}
        <MouseFloatingGlow />

        {/* Subtle Branded Background Watermark (img2) */}
        <div 
          aria-hidden="true"
          className="absolute inset-0 top-16 pointer-events-none select-none flex items-center justify-center z-0 overflow-hidden"
        >
          <img 
            src="/assets/little-spartans-watermark.png" 
            alt="" 
            className="w-[320px] sm:w-[480px] lg:w-[600px] max-w-[85%] h-auto object-contain opacity-[0.035] mix-blend-multiply"
          />
        </div>

        {/* Mobile Header Menu (Only for Parent Portal; Admin/Coach/Super Coach use Split Dock More) */}
        {currentPortal === 'parent' && (
          <div className="lg:hidden p-3 flex items-center justify-between bg-white border-b border-[#172B501A] shrink-0 z-20">
            <button 
              type="button"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="p-2 rounded-lg text-[#172B50] hover:bg-white transition-colors cursor-pointer"
              aria-label="Toggle Navigation Menu"
            >
              <Menu className="w-5 h-5 text-[#172B50]" />
            </button>
          </div>
        )}

        {/* Right Main Dashboard Content: independently scrollable */}
        <main className="flex-1 overflow-y-auto overflow-x-hidden relative z-10">
          <div className="px-3 sm:px-7 lg:px-9 py-6 pb-24 lg:pb-6 w-full space-y-6">
            
            {/* Active Portal Content guarded by ErrorBoundary to prevent white screens */}
            <ErrorBoundary key={`${currentPortal}_${currentView}`}>
              {currentPortal === 'admin' && <BrandSync />}
              {currentPortal === 'admin' && (
                <div className="admin-portal-flyin">
                  {renderAdminView()}
                </div>
              )}
              {currentPortal === 'super_coach' && <SuperCoachPortalView />}
              {currentPortal === 'parent' && <ParentPortalView />}
              {currentPortal === 'coach' && <CoachPortalView />}
              {currentPortal === 'support' && <SupportPortalView />}
            </ErrorBoundary>

          </div>
        </main>

      </div>

      {/* Global Interactive Notification Toasts */}
      <ToastContainer />

      {/* New WhatsApp messages: count, sound and notifications */}
      {isLoggedIn && currentPortal === 'admin' && <InboxWatcher />}

      {/* Role-based Login Modal */}
      <LoginModal 
        isOpen={isLoginModalOpen} 
        onClose={() => setIsLoginModalOpen(false)} 
      />

      {/* Mandatory First-Time Account Login Terms & Conditions Modal */}
      {shouldShowTermsModal && (
        <FirstTimeTermsModal
          isOpen={true}
          currentUser={currentUser}
          currentPortal={currentPortal}
        />
      )}

      {/* Daily Sports Motivational Welcome Modal (Displays once per day immediately after terms acceptance) */}
      {!shouldShowTermsModal && <DailyMotivationalModal />}

      {/* Role-Based Mobile Split Dock Pill (< 1024px) */}
      <MobileSplitDock />

    </div>
  );
}
