import React, { useEffect, useState } from 'react';
import { Bell, CheckCircle2, ChevronRight, CreditCard, Sparkles } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import MembershipPlansTab from './MembershipPlansTab';
import OffersTab from './OffersTab';
import PaymentsTab from './PaymentsTab';

// The sidebar picks which of these screens shows.
const TAB_IDS = ['payments', 'plans', 'offers', 'gateway'];

export default function FeesPaymentsModule() {
  const { activeSubTab, addToast } = useCrm();
  const [isNotified, setIsNotified] = useState(false);
  const [activeTab, setActiveTab] = useState(() => (TAB_IDS.includes(activeSubTab) ? activeSubTab : 'payments'));

  // Follow the sidebar.
  useEffect(() => {
    if (TAB_IDS.includes(activeSubTab)) setActiveTab(activeSubTab);
  }, [activeSubTab]);

  const handleNotifyMe = () => {
    setIsNotified(true);
    addToast('You have been subscribed for Little Spartans Fees & Payment Gateway launch updates!', 'success');
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs p-4 sm:p-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#172B50]/60 tracking-wide uppercase">
            <span>ZenConnect</span>
            <ChevronRight className="w-3 h-3 text-[#172B50]/40" />
            <span className="text-[#F4510B]">Fees &amp; Payments</span>
          </div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FFF5ED] to-[#FFE8D6] text-[#F4510B] border border-[#F4510B30] shadow-2xs flex items-center justify-center shrink-0">
              <CreditCard className="w-5 h-5 text-[#F4510B]" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-[#172B50] tracking-tight">Fees &amp; Payments</h1>
              <p className="text-xs text-[#172B50]/70 font-medium mt-0.5 leading-snug">Record the fees parents pay, and manage membership plans and offers</p>
            </div>
          </div>
        </div>
      </div>

      {activeTab === 'payments' && <PaymentsTab />}

      {activeTab === 'plans' && <MembershipPlansTab />}

      {activeTab === 'offers' && <OffersTab />}

      {/* ============================================================ */}
      {/* 4. TAB 2: PAYMENT GATEWAY & INVOICES SHOWCASE (COMING SOON)  */}
      {/* ============================================================ */}
      {activeTab === 'gateway' && (
        <div className="bg-white rounded-2xl border border-[#172B5014] shadow-xs relative overflow-hidden p-6 sm:p-10 lg:p-12">
          <div className="max-w-2xl mx-auto text-center relative z-10 space-y-6">
            <div className="relative inline-flex items-center justify-center">
              <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-gradient-to-br from-[#FFF0E6] via-[#FFE4D1] to-[#FFF5ED] flex items-center justify-center shadow-inner relative">
                <Sparkles className="w-5 h-5 text-[#F4510B] absolute -top-1 -right-1 animate-bounce" />
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white border border-[#F4510B25] shadow-md flex items-center justify-center transform -rotate-3 hover:rotate-0 transition-transform duration-300">
                  <CreditCard className="w-8 h-8 sm:w-10 sm:h-10 text-[#F4510B]" />
                </div>
              </div>
            </div>

            <div>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider bg-[#FFF4E8] text-[#F4510B] border border-[#F4510B30] mb-3">
                <Sparkles className="w-3 h-3 text-[#F4510B]" />
                <span>Coming Soon</span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-[#172B50] tracking-tight">
                Online Payment Gateway &amp; Tax Invoices
              </h2>
              <p className="text-xs sm:text-sm text-[#172B50]/75 font-medium max-w-lg mx-auto mt-2 leading-relaxed">
                Automated online tuition collection with UPI QR settlement, debit/credit cards, and automated GST-compliant invoice dispatch via WhatsApp &amp; Email.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleNotifyMe}
                className={`inline-flex items-center gap-2 px-6 py-2.5 rounded-full text-xs sm:text-sm font-extrabold transition-all cursor-pointer shadow-sm ${
                  isNotified
                    ? 'bg-emerald-600 text-white'
                    : 'bg-[#F4510B] text-white hover:bg-[#d94103] active:scale-95'
                }`}
              >
                {isNotified ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-white" />
                    <span>Subscribed for Launch Alert ✓</span>
                  </>
                ) : (
                  <>
                    <Bell className="w-4 h-4 text-white" />
                    <span>Notify Me at Launch</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
