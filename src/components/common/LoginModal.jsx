import React, { useState } from 'react';
import { Shield, Lock, Mail, ArrowRight, UserCheck2, GraduationCap, LifeBuoy, CheckCircle2 } from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from './Modal';
import { loginWithPassword, toUiAccount } from '../../services/authApi';

export default function LoginModal({ isOpen, onClose }) {
  const { currentPortal, setCurrentPortal, login, addToast } = useCrm();

  const [selectedRole, setSelectedRole] = useState(currentPortal);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Labels only: the account comes from the API, never from a demo address.
  const roleLabels = {
    admin: { title: 'Admin Command Login', roleDesc: 'Director / Operations Head' },
    super_coach: { title: 'Super Coach Portal Login', roleDesc: 'Multi-Location Lead' },
    coach: { title: 'Coach Portal Login', roleDesc: 'Certified Academy Coach' },
    parent: { title: 'Parent Portal Login', roleDesc: 'Parent / Guardian' },
    support: { title: 'Customer Support Login', roleDesc: 'Relations & Admissions Desk' },
  };

  const handleRoleSelect = (roleKey) => {
    setSelectedRole(roleKey);
  };

  // Same path as the login page: the real API only, and the role is the one the server returns.
  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    try {
      const result = await loginWithPassword(email.trim().toLowerCase(), password);
      if (result?.status !== 'AUTHENTICATED' || !result.user) {
        addToast('Please sign in on the login page to finish two-step verification.', 'error');
        return;
      }
      const account = toUiAccount(result.user);
      setCurrentPortal(account.role);
      login(account.role, account);
      addToast(`Authenticated successfully into ${roleLabels[account.role]?.title || 'Little Spartans'}!`);
      setPassword('');
      onClose();
    } catch (err) {
      addToast(err.status === 401 ? 'That email and password do not match. Please try again.' : err.message, 'error');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Academy Portal Authentication"
      subtitle="Role-based access gateway for Little Spartans Sports Academy"
      maxWidth="max-w-lg"
    >
      <div className="space-y-4">
        
        {/* Role Selector Tabs */}
        <div>
          <label className="text-xs font-bold text-[#172B50] block mb-1.5">Select Role Account</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {[
              { id: 'admin', label: 'Admin', icon: Shield },
              { id: 'super_coach', label: 'Super Coach', icon: Shield },
              { id: 'coach', label: 'Coach', icon: UserCheck2 },
              { id: 'parent', label: 'Parent', icon: GraduationCap },
              { id: 'support', label: 'Support', icon: LifeBuoy },
            ].map(r => {
              const Icon = r.icon;
              const isActive = selectedRole === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleRoleSelect(r.id)}
                  className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                    isActive
                      ? 'bg-[#172B50] text-white border-[#172B50] shadow-sm'
                      : 'bg-[#FFF4E8] text-[#172B50] border-[#172B5015] hover:bg-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-[#F4510B]' : 'text-[#172B50]'}`} />
                  <div>
                    <span className="text-xs font-black block leading-tight">{r.label}</span>
                    <span className="text-[10px] opacity-75 block leading-tight">{roleLabels[r.id].roleDesc.split('/')[0]}</span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Demo Credentials Box */}
        <div className="p-3 rounded-xl bg-[#FFF4E8] border border-[#172B5015] text-xs text-[#172B50]">
          <span className="text-[10px] font-extrabold uppercase text-[#F4510B] block">Demo Access</span>
          <p className="font-bold mt-0.5">{roleLabels[selectedRole].title}</p>
        </div>

        {/* Form */}
        <form onSubmit={handleLoginSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#172B50] opacity-50 absolute left-3 top-2.5" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Password</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#172B50] opacity-50 absolute left-3 top-2.5" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#172B5015] flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all flex items-center gap-1.5"
            >
              <span>Login to {selectedRole.toUpperCase()}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </form>

      </div>
    </Modal>
  );
}
