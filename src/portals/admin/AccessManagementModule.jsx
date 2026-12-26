import React, { useState, useMemo, useEffect } from 'react';
import { 
  Users, 
  ShieldCheck, 
  Shield, 
  Key, 
  MapPin, 
  History, 
  Plus, 
  Search, 
  Filter, 
  Mail, 
  Phone, 
  Lock, 
  Eye, 
  EyeOff, 
  Check, 
  X, 
  AlertTriangle, 
  AlertCircle, 
  RefreshCw, 
  UserX, 
  UserCheck, 
  MoreVertical, 
  ChevronDown, 
  Calendar, 
  Award, 
  GraduationCap, 
  Edit2, 
  Trash2, 
  CheckCircle2, 
  Copy,
  Clock,
  Sparkles,
  Info
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { 
  validatePassword, 
  generateSecureTemporaryPassword, 
  PASSWORD_REQUIREMENTS 
} from '../../services/passwordService';
import { useAccessApi } from '../../features/access/useAccessApi';
import AppSelect from '../../components/common/AppSelect';

export default function AccessManagementModule() {
  const { addToast } = useCrm();
  const api = useAccessApi();
  const ACADEMY_CENTERS = api.centerNames;

  const users = api.users;
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('ALL');
  const [locationFilter, setLocationFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [visibleAccountPasswords, setVisibleAccountPasswords] = useState({});
  const [profilePasswordVisible, setProfilePasswordVisible] = useState(false);

  const toggleAccountPassword = (userId) => {
    setVisibleAccountPasswords(prev => ({ ...prev, [userId]: !prev[userId] }));
  };

  // Modals
  const [modalType, setModalType] = useState(null); // 'add_user' | 'edit_user' | 'view_profile' | 'assign_locations' | 'reset_password' | 'confirm_status' | 'invite_user'
  const [selectedUser, setSelectedUser] = useState(null);

  // Form states for Add / Edit User
  const [formName, setFormName] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formRole, setFormRole] = useState('coach');
  const [formLocations, setFormLocations] = useState(['KK NAGAR']);
  const [formSendInvite, setFormSendInvite] = useState(true);
  const [formNotes, setFormNotes] = useState('');

  // Password fields for Add User modal (Coach & Super Coach)
  const [formPassword, setFormPassword] = useState('');
  const [formConfirmPassword, setFormConfirmPassword] = useState('');
  const [showFormPassword, setShowFormPassword] = useState(false);
  const [showFormConfirmPassword, setShowFormConfirmPassword] = useState(false);
  const [isFormPasswordTemporary, setIsFormPasswordTemporary] = useState(false);

  // Password reset modal state
  const [resetMode, setResetMode] = useState('manual'); // 'manual' | 'temporary'
  const [resetPasswordVal, setResetPasswordVal] = useState('');
  const [resetConfirmPasswordVal, setResetConfirmPasswordVal] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);
  const [tempGeneratedPass, setTempGeneratedPass] = useState('');
  const [tempPassCopied, setTempPassCopied] = useState(false);
  const [requirePasswordChange, setRequirePasswordChange] = useState(true);
  const [generatedPassword, setGeneratedPassword] = useState('');

  // Status toggle confirmation
  const [pendingStatusTarget, setPendingStatusTarget] = useState(null); // { user, newStatus, reason }
  const [statusReason, setStatusReason] = useState('');

  // Delete confirmation modal state
  const [deleteConfirmTarget, setDeleteConfirmTarget] = useState(null);

  const handleInitiateDeleteUser = (user) => {
    if (user.role === 'super_admin' || user.id === 'USR-001' || user.email === 'admin@littlespartans.co.in') {
      addToast('The primary Super Admin root account cannot be deleted for system governance.', 'error');
      return;
    }
    setDeleteConfirmTarget(user);
  };

  // Accounts are never deleted (their records stay): this suspends the sign-in.
  const handleConfirmDeleteUser = async () => {
    if (!deleteConfirmTarget) return;
    const target = deleteConfirmTarget;
    setDeleteConfirmTarget(null);
    await api.setStatus(target, false, 'Suspended from the delete button');
  };

  // Filtered Users (case-insensitive & trimmed)
  const filteredUsers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return users.filter(u => {
      const matchesSearch = !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.phone || '').includes(q) ||
        (u.id || '').toLowerCase().includes(q) ||
        (u.code || '').toLowerCase().includes(q);
      
      const uRole = (u.role || '').toLowerCase().trim();
      const fRole = roleFilter.toLowerCase().trim();
      const matchesRole = fRole === 'all' || uRole === fRole || (fRole === 'admin' && (uRole === 'admin' || uRole === 'super_admin'));

      const uLocs = (u.locations || [u.center || 'KK NAGAR']).map(l => String(l || '').toUpperCase().trim());
      const fLoc = locationFilter.toUpperCase().trim();
      const matchesLocation = fLoc === 'ALL' || uLocs.some(l => l.includes(fLoc) || fLoc.includes(l));

      const matchesStatus = statusFilter === 'ALL' || (u.status || 'Active').toLowerCase() === statusFilter.toLowerCase();

      return matchesSearch && matchesRole && matchesLocation && matchesStatus;
    });
  }, [users, searchQuery, roleFilter, locationFilter, statusFilter]);

  // Filtered Activity Logs
  // Metrics
  // Handlers
  const handleOpenAddUser = () => {
    setFormName('');
    setFormEmail('');
    setFormPhone('');
    setFormRole('admin');
    setFormLocations(['KK NAGAR']);
    setFormSendInvite(true);
    setFormNotes('');
    setFormPassword('');
    setFormConfirmPassword('');
    setShowFormPassword(false);
    setShowFormConfirmPassword(false);
    setIsFormPasswordTemporary(false);
    setModalType('add_user');
  };

  const handleGenerateAddUserTempPassword = () => {
    const tempPass = generateSecureTemporaryPassword();
    setFormPassword(tempPass);
    setFormConfirmPassword(tempPass);
    setIsFormPasswordTemporary(true);
    setShowFormPassword(true);
    setShowFormConfirmPassword(true);
    addToast('Strong temporary password generated!', 'info');
  };

  const handleOpenEditUser = (user) => {
    setSelectedUser(user);
    setFormName(user.name);
    setFormEmail(user.email);
    setFormPhone(user.phone);
    setFormRole(user.role);
    setFormLocations([...user.locations]);
    setFormNotes(user.notes || '');
    setModalType('edit_user');
  };

  const handleOpenViewProfile = (user) => {
    setProfilePasswordVisible(false);
    setSelectedUser(user);
    setModalType('view_profile');
  };

  const handleOpenAssignLocations = (user) => {
    setSelectedUser(user);
    setFormLocations([...user.locations]);
    setModalType('assign_locations');
  };

  const handleOpenResetPassword = (user) => api.sendLink(user);
  const handleQuickGenerateTempPassword = (user) => user && api.sendLink(user);

  const handleToggleAccountStatus = (user) => {
    // Only a suspended account is activated; someone still invited can be suspended too.
    const activate = user.status === 'Suspended';
    if (!activate && !window.confirm(`Suspend ${user.name}? They will be signed out.`)) return;
    api.setStatus(user, activate);
  };

  const handleToggleLocationInForm = (loc) => {
    if (formLocations.includes(loc)) {
      if (formLocations.length === 1) {
        addToast('User must have at least one assigned location.', 'error');
        return;
      }
      setFormLocations(formLocations.filter(l => l !== loc));
    } else {
      setFormLocations([...formLocations, loc]);
    }
  };

  const handleSaveAddUser = async (e) => {
    e.preventDefault();
    if (!formName.trim() || !formEmail.trim()) {
      addToast('Please enter full name and email.', 'error');
      return;
    }
    const sent = await api.invite({ name: formName.trim(), email: formEmail.trim().toLowerCase(), phone: formPhone.trim(), role: formRole });
    if (sent) setModalType(null);
  };

  const handleSaveResetPassword = (e) => e?.preventDefault();

  const handleSaveEditUser = async (e) => {
    e.preventDefault();
    if (!selectedUser) return;
    const changes = {};
    if (formName.trim() !== selectedUser.name) changes.name = formName.trim();
    if (formEmail.trim().toLowerCase() !== (selectedUser.email || '').toLowerCase()) changes.email = formEmail.trim().toLowerCase();
    if (formPhone.trim() !== (selectedUser.phone || '')) changes.phone = formPhone.trim();
    if (Object.keys(changes).length > 0 && !(await api.updateDetails(selectedUser, changes))) return;
    if (formRole === selectedUser.role || (await api.changeRole(selectedUser, formRole))) setModalType(null);
  };

  const handleSaveLocations = () => {
    addToast('Coaches are assigned to locations by the Super Coach.', 'warning');
    setModalType(null);
  };

  const handleInitiateStatusChange = (user, newStatus) => {
    setPendingStatusTarget({ user, newStatus });
    setStatusReason('');
    setModalType('confirm_status');
  };

  const handleConfirmStatusChange = async () => {
    if (!pendingStatusTarget) return;
    const { user, newStatus } = pendingStatusTarget;
    setModalType(null);
    setPendingStatusTarget(null);
    await api.setStatus(user, newStatus === 'Active', statusReason);
  };

  const handleSendInvite = (user) => api.sendLink(user);

  const handleCopyPassword = () => {
    navigator.clipboard.writeText(generatedPassword);
    addToast('Temporary password copied to clipboard!');
  };

  // Helper formatting badges
  const renderRoleBadge = (role) => {
    switch (role) {
      case 'super_admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-indigo-50 text-indigo-700 border border-indigo-200">
            <Shield className="w-3 h-3 text-indigo-600" />
            Super Admin
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-sky-50 text-sky-700 border border-sky-200">
            <ShieldCheck className="w-3 h-3 text-sky-600" />
            Admin
          </span>
        );
      case 'super_coach':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-amber-50 text-amber-800 border border-amber-300">
            <Shield className="w-3 h-3 text-amber-600" />
            Super Coach
          </span>
        );
      case 'coach':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-[#FFF5ED] text-[#F4510B] border border-[#FED7AA]">
            <Award className="w-3 h-3 text-[#F4510B]" />
            Coach
          </span>
        );
      case 'parent':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-black bg-emerald-50 text-emerald-700 border border-emerald-200">
            <GraduationCap className="w-3 h-3 text-emerald-600" />
            Parent
          </span>
        );
      default:
        return <span className="text-xs font-bold capitalize">{role}</span>;
    }
  };

  const renderStatusBadge = (status) => {
    switch (status) {
      case 'Active':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#DCFCE7] text-[#16A34A] border border-[#BBF7D0]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] animate-pulse" />
            Active
          </span>
        );
      case 'Inactive':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#F1F5F9] text-[#64748B] border border-[#CBD5E1]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#64748B]" />
            Inactive
          </span>
        );
      case 'Pending':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
            <Clock className="w-3 h-3 text-[#D97706]" />
            Pending Invite
          </span>
        );
      case 'Suspended':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#FFE4E6] text-[#E11D48] border border-[#FECDD3]">
            <AlertTriangle className="w-3 h-3 text-[#E11D48]" />
            Suspended
          </span>
        );
      default:
        return <span>{status}</span>;
    }
  };

  return (
    <div className="space-y-6 animate-slide-up pb-12">
      
      {/* ============================================================ */}
      {/* 1. TOP HEADER & PRIMARY ACTIONS                              */}
      {/* ============================================================ */}
      {api.loadError && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-rose-50 border-rose-200 text-rose-800">
          Could not load: {api.loadError.message}
        </div>
      )}
      {api.inviteLink && (
        <div className="px-4 py-3 rounded-xl border text-xs font-bold bg-emerald-50 border-emerald-200 text-emerald-800 flex flex-wrap items-center gap-2">
          <span>{api.inviteLink.label || 'Invite link'} for {api.inviteLink.name}:</span>
          <code className="break-all">{api.inviteLink.url}</code>
          <button type="button" className="px-2 py-1 rounded-lg bg-emerald-600 text-white cursor-pointer" onClick={() => { navigator.clipboard.writeText(api.inviteLink.url); addToast('Link copied.', 'success'); }}>Copy</button>
          <button type="button" className="px-2 py-1 rounded-lg border border-emerald-300 cursor-pointer" onClick={api.dismissInviteLink}>Close</button>
        </div>
      )}
      <div className="flex justify-end">
        <button
          type="button"
          onClick={handleOpenAddUser}
          className="px-4 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold flex items-center gap-2 hover:bg-[#d94406] shadow-sm transition-all cursor-pointer active:scale-95"
        >
          <Plus className="w-4 h-4 text-white stroke-[2.5]" />
          <span>Add Admin</span>
        </button>
      </div>

      {/* ============================================================ */}
      {/* 4. TAB 2: FULL USER ACCOUNTS DIRECTORY                       */}
      {/* ============================================================ */}
      {(
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="bg-white rounded-2xl p-4 border border-[#172B5012] shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3">
            {/* Search */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#172B50]/40 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Search by name, email or phone..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-[#FFF4E8]/40 border border-[#172B5015] rounded-xl text-xs font-bold text-[#172B50] placeholder:text-[#172B50]/40 focus:outline-none focus:border-[#F4510B]"
              />
            </div>

            {/* Filters */}
            <div className="flex items-center gap-2 flex-wrap">

              {/* Location filter */}

              {/* Status filter */}
              <AppSelect
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 bg-[#FFF4E8]/40 border border-[#172B5015] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B] cursor-pointer"
              >
                <option value="ALL">All Statuses</option>
                <option value="Active">Active</option>
                <option value="Inactive">Inactive</option>
                <option value="Pending">Pending Invite</option>
                <option value="Suspended">Suspended</option>
              </AppSelect>

              {(searchQuery || roleFilter !== 'ALL' || locationFilter !== 'ALL' || statusFilter !== 'ALL') && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setRoleFilter('ALL');
                    setLocationFilter('ALL');
                    setStatusFilter('ALL');
                  }}
                  className="px-2.5 py-2 text-xs font-bold text-[#F4510B] hover:underline cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          {/* User Table */}
          <div className="bg-white rounded-[24px] border border-[#172B5012] shadow-2xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs whitespace-nowrap">
                <thead>
                  <tr className="border-b border-[#172B5010] bg-[#FFF4E8]/30 text-[#172B50]/65 font-black uppercase tracking-wider text-[10px]">
                    <th className="py-3 px-4">User Name</th>
                    <th className="py-3 px-4">Email Address</th>
                    <th className="py-3 px-4">Role</th>
                    <th className="py-3 px-4">Account Status</th>
                    <th className="py-3 px-4">Last Login</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#172B500C]">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-[#172B50]/60">
                        <Users className="w-8 h-8 text-[#172B50]/30 mx-auto mb-2" />
                        <p className="font-bold text-sm">No user accounts found matching your filter</p>
                        <p className="text-xs mt-1">Try resetting search keywords or role filters</p>
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => (
                      <tr key={u.id} className="hover:bg-[#FFF4E8]/40 transition-colors group">
                        {/* Name */}
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className={`w-9 h-9 rounded-full ${u.avatarBg} text-white flex items-center justify-center font-black text-xs shrink-0 shadow-2xs`}>
                              {u.name.charAt(0)}
                            </div>
                            <div>
                              <p className="font-black text-[#172B50]">{u.name}</p>
                              <span className="text-[10px] font-bold text-[#172B50]/50">{u.code || u.id}</span>
                            </div>
                          </div>
                        </td>

                        {/* Email */}
                        <td className="py-3.5 px-4 font-bold text-[#172B50]/80">
                          {u.email}
                        </td>

                        {/* Role */}
                        <td className="py-3.5 px-4">
                          {renderRoleBadge(u.role)}
                        </td>

                        {/* Account Status */}
                        <td className="py-3.5 px-4">
                          {renderStatusBadge(u.status)}
                        </td>

                        {/* Last Login */}
                        <td className="py-3.5 px-4 text-[#172B50]/75 font-medium text-[11px]">
                          {u.lastLogin}
                        </td>

                        {/* Actions */}
                        <td className="py-3.5 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {/* Edit User Details */}
                            <button
                              type="button"
                              onClick={() => handleOpenEditUser(u)}
                              className="w-7 h-7 rounded-lg border border-[#172B5018] bg-white hover:bg-[#FFF4E8] hover:text-[#F4510B] text-[#172B50] flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                              title="Edit User Details"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>

                            {/* A link to copy: invite or password reset */}
                            <button
                              type="button"
                              onClick={() => handleSendInvite(u)}
                              className="w-7 h-7 rounded-lg border border-[#172B5018] bg-white hover:bg-[#FFF4E8] hover:text-[#F4510B] text-[#172B50] flex items-center justify-center transition-all cursor-pointer shadow-2xs"
                              title="Get login link"
                            >
                              <Key className="w-3.5 h-3.5" />
                            </button>

                            {/* Activate / Deactivate Account */}
                            <button
                              type="button"
                              onClick={() => handleToggleAccountStatus(u)}
                              className={`w-7 h-7 rounded-lg border ${
                                u.status !== 'Suspended'
                                  ? 'border-[#172B5018] bg-white hover:bg-slate-100 hover:text-slate-700 text-[#172B50]'
                                  : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                              } flex items-center justify-center transition-all cursor-pointer shadow-2xs`}
                              title={u.status !== 'Suspended' ? 'Suspend Account' : 'Activate Account'}
                            >
                              {u.status !== 'Suspended' ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                            </button>

                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {/* Table Footer */}
            <div className="p-3 bg-[#FFF4E8]/20 border-t border-[#172B500C] flex items-center justify-between text-xs text-[#172B50]/65 font-bold">
              <span>Showing {filteredUsers.length} of {users.length} accounts</span>
              <span>Accounts from the academy database</span>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* 8. MODAL 1: ADD USER                                         */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'add_user'}
        onClose={() => setModalType(null)}
        title="Add Admin"
      >
        <form onSubmit={handleSaveAddUser} className="space-y-4">
          <div>
            <label className="block text-xs font-black text-[#172B50] mb-1">Full Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Coach Ramesh / Anand Sharma"
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-[#172B50] mb-1">Email Address *</label>
              <input
                type="email"
                required
                placeholder="user@littlespartans.co.in"
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-[#172B50] mb-1">Mobile Number</label>
              <input
                type="tel"
                placeholder="+91 98765 00000"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>
          </div>

          <p className="p-3 rounded-xl bg-[#FFF5ED] border border-[#F4510B25] text-xs font-bold text-[#172B50]">
            An invite link is created when you save. The person sets their own password from it. Coaches and Super
            Coaches are added from Coach Management &gt; Coaches.
          </p>

          <div>
            <label className="hidden">
              <input
                type="checkbox"
                checked={formSendInvite}
                onChange={(e) => setFormSendInvite(e.target.checked)}
                className="w-4 h-4 rounded text-[#F4510B] focus:ring-[#F4510B] border-[#172B5025] accent-[#F4510B]"
              />
              <span className="text-xs font-bold text-[#172B50]">
                Create invitation link
              </span>
            </label>
          </div>

          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d94406] shadow-sm cursor-pointer"
            >
              Save &amp; Invite User
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* 9. MODAL 2: EDIT USER                                        */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'edit_user'}
        onClose={() => setModalType(null)}
        title={selectedUser ? `Edit User: ${selectedUser.name}` : 'Edit User'}
      >
        <form onSubmit={handleSaveEditUser} className="space-y-4">
          <div>
            <label className="block text-xs font-black text-[#172B50] mb-1">Full Name</label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-black text-[#172B50] mb-1">Email</label>
              <input
                type="email"
                required
                value={formEmail}
                onChange={(e) => setFormEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>
            <div>
              <label className="block text-xs font-black text-[#172B50] mb-1">Mobile Phone</label>
              <input
                type="tel"
                value={formPhone}
                onChange={(e) => setFormPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-bold text-[#172B50] focus:outline-none focus:border-[#F4510B]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d94406] shadow-sm cursor-pointer"
            >
              Save Changes
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* 10. MODAL 3: VIEW USER PROFILE                                */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'view_profile'}
        onClose={() => setModalType(null)}
        title={selectedUser ? `Profile: ${selectedUser.name}` : 'User Profile'}
      >
        {selectedUser && (
          <div className="space-y-4">
            {/* Header info */}
            <div className="flex items-center gap-3.5 p-3.5 rounded-2xl bg-[#FFF4E8]/50 border border-[#172B5010]">
              <div className={`w-12 h-12 rounded-2xl ${selectedUser.avatarBg} text-white font-black text-base flex items-center justify-center shadow-sm`}>
                {selectedUser.name.charAt(0)}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <h3 className="text-base font-black text-[#172B50] truncate">{selectedUser.name}</h3>
                  {renderStatusBadge(selectedUser.status)}
                </div>
                <p className="text-xs font-bold text-[#172B50]/70">{selectedUser.email}</p>
                <div className="flex items-center gap-2 mt-1">
                  {renderRoleBadge(selectedUser.role)}
                  <span className="text-[10px] font-bold text-[#172B50]/50">ID: {selectedUser.code || selectedUser.id}</span>
                </div>
              </div>
            </div>

            {/* Quick stats grid */}
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="p-3 bg-[#FFF4E8]/30 rounded-xl border border-[#172B5010]">
                <span className="text-[10.5px] font-bold text-[#172B50]/60">Mobile Phone</span>
                <p className="font-black text-[#172B50] mt-0.5">{selectedUser.phone}</p>
              </div>
              <div className="p-3 bg-[#FFF4E8]/30 rounded-xl border border-[#172B5010]">
                <span className="text-[10.5px] font-bold text-[#172B50]/60">Last Login</span>
                <p className="font-black text-[#172B50] mt-0.5">{selectedUser.lastLogin}</p>
              </div>
              <div className="p-3 bg-[#FFF4E8]/30 rounded-xl border border-[#172B5010]">
                <span className="text-[10.5px] font-bold text-[#172B50]/60">Member Since</span>
                <p className="font-black text-[#172B50] mt-0.5">{selectedUser.createdAt}</p>
              </div>
              <div className="p-3 bg-[#FFF4E8]/30 rounded-xl border border-[#172B5010]">
                <span className="text-[10.5px] font-bold text-[#172B50]/60">Two-Factor Authentication</span>
                <p className="font-black text-[#172B50] mt-0.5">{selectedUser.twoFactorEnabled ? 'Enabled (App/SMS)' : 'Disabled'}</p>
              </div>
            </div>

            {/* Locations */}
            <div>
              <p className="text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-1.5">Assigned Locations:</p>
              <div className="flex flex-wrap gap-1.5">
                {selectedUser.locations.map(loc => (
                  <span key={loc} className="px-2.5 py-1 rounded-xl text-xs font-bold bg-[#172B50] text-white">
                    {loc}
                  </span>
                ))}
              </div>
            </div>

            {/* Account Password & Security Status */}
            <div className="p-3.5 bg-[#FFF5ED] rounded-xl border border-[#F4510B20] space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-black uppercase tracking-wider text-[#F4510B] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#F4510B]" />
                  Password &amp; Security Status
                </span>
                {selectedUser.passwordStatus === 'Reset Required' || selectedUser.isTemporaryPassword || selectedUser.mustChangePassword ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#FEF3C7] text-[#D97706] border border-[#FDE68A]">
                    <Clock className="w-3 h-3 text-[#D97706]" />
                    Reset Required
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black bg-[#DCFCE7] text-[#16A34A] border border-[#BBF7D0]">
                    <Check className="w-3 h-3 text-[#16A34A]" />
                    Set
                  </span>
                )}
              </div>
              <div className="bg-white p-3 rounded-lg border border-[#172B5015] text-xs space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#172B50]/70">Password Storage:</span>
                  <span className="text-[11px] font-black text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Salted Cryptographic Hash (Protected)
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[#172B50]/70">Plaintext Security:</span>
                  <span className="font-bold text-[#172B50]/80">Never displayed or stored in plain text</span>
                </div>
                {selectedUser.lastPasswordReset && (
                  <div className="flex items-center justify-between pt-1 border-t border-[#172B5010]">
                    <span className="font-bold text-[#172B50]/70">Last Password Reset:</span>
                    <span className="font-medium text-[#172B50]/80 text-[11px]">
                      {new Date(selectedUser.lastPasswordReset.timestamp).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })} by {selectedUser.lastPasswordReset.by}
                    </span>
                  </div>
                )}
                {selectedUser.isTemporaryPassword && (
                  <p className="text-[11px] text-amber-800 font-medium bg-amber-50/80 p-2 rounded border border-amber-200 mt-1">
                    Temporary password assigned by Admin. The user must update their password upon next sign-in.
                  </p>
                )}
                <div className="pt-2 border-t border-[#172B5010] flex justify-end">
                  <button
                    type="button"
                    onClick={() => {
                      setModalType(null);
                      handleOpenResetPassword(selectedUser);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#172B50] hover:bg-[#0f1f3a] text-white text-[11px] font-bold flex items-center gap-1.5 transition-all shadow-2xs cursor-pointer"
                  >
                    <Key className="w-3 h-3 text-amber-400" />
                    <span>Reset Password</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Role-Specific Content */}
            {selectedUser.role === 'parent' && selectedUser.linkedChildren && (
              <div className="pt-2 border-t border-[#172B5010]">
                <p className="text-[11px] font-black uppercase tracking-wider text-[#172B50]/60 mb-2">Linked Kids ({selectedUser.linkedChildren.length}):</p>
                <div className="space-y-2">
                  {selectedUser.linkedChildren.map((ch, idx) => (
                    <div key={idx} className="p-3 rounded-xl bg-white border border-[#172B5015] shadow-2xs">
                      <div className="flex items-center justify-between">
                        <span className="font-black text-[#172B50] text-xs">{ch.name} (Age {ch.age})</span>
                        <span className="px-2 py-0.5 rounded-full text-[9.5px] font-black bg-[#DCFCE7] text-[#16A34A]">
                          {ch.center}
                        </span>
                      </div>
                      <p className="text-[10.5px] font-medium text-[#172B50]/65 mt-0.5">{ch.program} • {ch.batch}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {selectedUser.role === 'coach' && (
              <div className="pt-2 border-t border-[#172B5010] space-y-2">
                <p className="text-[11px] font-black uppercase tracking-wider text-[#172B50]/60">Coaching Allocations:</p>
                <div className="p-3 rounded-xl bg-white border border-[#172B5015] text-xs space-y-1.5 shadow-2xs">
                  <div>
                    <span className="text-[10px] font-bold text-[#172B50]/60">Disciplines: </span>
                    <span className="font-black text-[#172B50]">{(selectedUser.assignedPrograms || ['Junior Football']).join(', ')}</span>
                  </div>
                  <div>
                    <span className="text-[10px] font-bold text-[#172B50]/60">Batches: </span>
                    <span className="font-black text-[#172B50]">{(selectedUser.assignedBatches || ['Morning Regular']).join(', ')}</span>
                  </div>
                </div>
              </div>
            )}

            {/* Notes */}
            {selectedUser.notes && (
              <div className="p-3 rounded-xl bg-[#FFF4E8]/40 border border-[#172B5010] text-xs text-[#172B50]/80">
                <span className="font-bold">Administrative Note: </span>
                <span>{selectedUser.notes}</span>
              </div>
            )}

            {/* Footer Buttons */}
            <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-4 py-2 rounded-xl bg-[#172B50] text-white text-xs font-bold hover:bg-[#0f1f3a] cursor-pointer"
              >
                Close Profile
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* ============================================================ */}
      {/* 11. MODAL 4: ASSIGN LOCATIONS                                 */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'assign_locations'}
        onClose={() => setModalType(null)}
        title={selectedUser ? `Location Clearances: ${selectedUser.name}` : 'Assign Locations'}
      >
        <div className="space-y-4">
          <p className="text-xs font-medium text-[#172B50]/70">
            Select one or multiple Little Spartans training centers to grant operational clearance for this account.
          </p>

          <div className="space-y-2">
            {ACADEMY_CENTERS.map((center) => {
              const isSelected = formLocations.includes(center);
              return (
                <div
                  key={center}
                  onClick={() => handleToggleLocationInForm(center)}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-[#FFF5ED] border-[#F4510B] shadow-2xs'
                      : 'bg-white border-[#172B5015] hover:bg-[#FFF4E8]/30'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <MapPin className={`w-4 h-4 ${isSelected ? 'text-[#F4510B]' : 'text-[#172B50]/40'}`} />
                    <span className="text-xs font-black text-[#172B50]">{center}</span>
                  </div>
                  <div className={`w-5 h-5 rounded-md border flex items-center justify-center ${
                    isSelected ? 'bg-[#F4510B] border-[#F4510B] text-white' : 'border-[#172B5025] bg-white'
                  }`}>
                    {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-between">
            <button
              type="button"
              onClick={() => setFormLocations([...ACADEMY_CENTERS])}
              className="text-xs font-black text-[#F4510B] hover:underline cursor-pointer"
            >
              Select All 5 Centers
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setModalType(null)}
                className="px-3.5 py-1.5 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveLocations}
                className="px-4 py-1.5 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d94406] shadow-sm cursor-pointer"
              >
                Apply Clearances
              </button>
            </div>
          </div>
        </div>
      </Modal>

      {/* ============================================================ */}
      {/* 12. MODAL 5: RESET PASSWORD                                   */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'reset_password'}
        onClose={() => setModalType(null)}
        title={selectedUser ? `Reset Password: ${selectedUser.name}` : 'Reset Password'}
      >
        <form onSubmit={handleSaveResetPassword} className="space-y-4">
          {/* Target User Info Banner */}
          <div className="p-3 rounded-2xl bg-[#FFF4E8]/50 border border-[#172B5012] flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className={`w-8 h-8 rounded-xl ${selectedUser?.avatarBg || 'bg-[#172B50]'} text-white flex items-center justify-center font-black text-xs`}>
                {selectedUser?.name?.charAt(0) || 'U'}
              </div>
              <div>
                <p className="font-black text-xs text-[#172B50]">{selectedUser?.name}</p>
                <p className="text-[10.5px] font-medium text-[#172B50]/65">{selectedUser?.email}</p>
              </div>
            </div>
            <div>
              {selectedUser && renderRoleBadge(selectedUser.role)}
            </div>
          </div>

          {/* Mode Switcher Tabs */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#172B5008] rounded-xl">
            <button
              type="button"
              onClick={() => setResetMode('manual')}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                resetMode === 'manual'
                  ? 'bg-white text-[#172B50] shadow-2xs'
                  : 'text-[#172B50]/60 hover:text-[#172B50]'
              }`}
            >
              Manual Password Entry
            </button>
            <button
              type="button"
              onClick={() => {
                setResetMode('temporary');
                if (!tempGeneratedPass) {
                  const temp = generateSecureTemporaryPassword();
                  setTempGeneratedPass(temp);
                }
              }}
              className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                resetMode === 'temporary'
                  ? 'bg-white text-[#172B50] shadow-2xs'
                  : 'text-[#172B50]/60 hover:text-[#172B50]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>Temporary Password</span>
            </button>
          </div>

          {/* Mode 1: Manual Password Entry */}
          {resetMode === 'manual' && (
            <div className="space-y-3 pt-1">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* New Password */}
                <div>
                  <label className="block text-[11px] font-black text-[#172B50] mb-1">
                    New Password *
                  </label>
                  <div className="relative flex items-center bg-white border border-[#172B5018] rounded-xl px-3 py-2 focus-within:border-[#F4510B] focus-within:ring-1 focus-within:ring-[#F4510B]">
                    <Lock className="w-3.5 h-3.5 text-[#172B50]/40 mr-2 shrink-0" />
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      placeholder="Enter new password..."
                      value={resetPasswordVal}
                      onChange={(e) => setResetPasswordVal(e.target.value)}
                      className="w-full bg-transparent border-0 outline-none text-xs font-bold text-[#172B50] placeholder:text-[#172B50]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword(!showResetPassword)}
                      className="p-1 text-[#172B50]/50 hover:text-[#F4510B] transition-colors cursor-pointer"
                      title={showResetPassword ? 'Hide password' : 'Show password'}
                    >
                      {showResetPassword ? <EyeOff className="w-3.5 h-3.5 text-[#F4510B]" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                {/* Confirm New Password */}
                <div>
                  <label className="block text-[11px] font-black text-[#172B50] mb-1">
                    Confirm New Password *
                  </label>
                  <div className="relative flex items-center bg-white border border-[#172B5018] rounded-xl px-3 py-2 focus-within:border-[#F4510B] focus-within:ring-1 focus-within:ring-[#F4510B]">
                    <Lock className="w-3.5 h-3.5 text-[#172B50]/40 mr-2 shrink-0" />
                    <input
                      type={showResetConfirmPassword ? 'text' : 'password'}
                      required
                      placeholder="Re-enter new password..."
                      value={resetConfirmPasswordVal}
                      onChange={(e) => setResetConfirmPasswordVal(e.target.value)}
                      className="w-full bg-transparent border-0 outline-none text-xs font-bold text-[#172B50] placeholder:text-[#172B50]/40"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetConfirmPassword(!showResetConfirmPassword)}
                      className="p-1 text-[#172B50]/50 hover:text-[#F4510B] transition-colors cursor-pointer"
                      title={showResetConfirmPassword ? 'Hide password' : 'Show password'}
                    >
                      {showResetConfirmPassword ? <EyeOff className="w-3.5 h-3.5 text-[#F4510B]" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Match status */}
              {resetPasswordVal && resetConfirmPasswordVal && (
                <div className="text-[11px] font-bold">
                  {resetPasswordVal === resetConfirmPasswordVal ? (
                    <span className="text-emerald-600 flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Passwords match
                    </span>
                  ) : (
                    <span className="text-rose-600 flex items-center gap-1">
                      <AlertCircle className="w-3.5 h-3.5" /> Passwords do not match
                    </span>
                  )}
                </div>
              )}

              {/* Password Strength Indicator */}
              {resetPasswordVal && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[10.5px]">
                    <span className="font-bold text-[#172B50]/60">Strength:</span>
                    <span className={`font-black ${
                      validatePassword(resetPasswordVal).score === 5 ? 'text-emerald-600' :
                      validatePassword(resetPasswordVal).score === 4 ? 'text-teal-600' :
                      validatePassword(resetPasswordVal).score === 3 ? 'text-amber-600' : 'text-rose-600'
                    }`}>
                      {validatePassword(resetPasswordVal).strengthLabel}
                    </span>
                  </div>
                  <div className="w-full h-1.5 bg-[#172B5010] rounded-full overflow-hidden">
                    <div 
                      className={`h-full rounded-full transition-all duration-300 ${validatePassword(resetPasswordVal).strengthColor}`}
                      style={{ width: `${validatePassword(resetPasswordVal).strengthPercent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Criteria checklist */}
              <div className="p-3 rounded-xl bg-[#FFF4E8]/40 border border-[#172B5010] space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-[#172B50]/50">
                  Password Policy Requirements:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                  {PASSWORD_REQUIREMENTS.map((req) => {
                    const isMet = req.validator(resetPasswordVal);
                    return (
                      <div key={req.id} className="flex items-center gap-1.5">
                        {isMet ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <div className="w-3.5 h-3.5 rounded-full border border-[#172B5030] flex items-center justify-center shrink-0">
                            <span className="w-1 h-1 rounded-full bg-[#172B5040]" />
                          </div>
                        )}
                        <span className={isMet ? 'text-emerald-700 font-bold' : 'text-[#172B50]/60 font-medium'}>
                          {req.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Require reset on next login */}
              <label className="flex items-center gap-2 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={requirePasswordChange}
                  onChange={(e) => setRequirePasswordChange(e.target.checked)}
                  className="w-4 h-4 rounded text-[#F4510B] focus:ring-[#F4510B] border-[#172B5025] accent-[#F4510B]"
                />
                <span className="text-xs font-bold text-[#172B50]">
                  Require user to change password upon next login
                </span>
              </label>
            </div>
          )}

          {/* Mode 2: Generate Temporary Password */}
          {resetMode === 'temporary' && (
            <div className="space-y-3 pt-1">
              <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <div className="flex items-center gap-2 font-bold">
                  <Key className="w-4 h-4 text-amber-700 shrink-0" />
                  <span>Secure Temporary Password Generator</span>
                </div>
                <p className="text-[11px] text-amber-800/80">
                  Generates an initial 10-character strong password that meets all Little Spartans criteria. The user will be required to change it on their next login.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-[11px] font-black text-[#172B50]">
                    Generated Temporary Password
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      const newTemp = generateSecureTemporaryPassword();
                      setTempGeneratedPass(newTemp);
                      setTempPassCopied(false);
                      addToast('New temporary password generated!', 'info');
                    }}
                    className="text-[11px] font-black text-[#F4510B] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Regenerate</span>
                  </button>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={tempGeneratedPass}
                    className="flex-1 px-3.5 py-2.5 bg-white border border-[#172B5018] rounded-xl text-sm font-black text-[#172B50] tracking-wider select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(tempGeneratedPass);
                      setTempPassCopied(true);
                      addToast('Temporary password copied to clipboard!');
                    }}
                    className="px-3.5 py-2.5 rounded-xl bg-[#172B50] text-white text-xs font-black hover:bg-[#0f1f3a] transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs"
                  >
                    {tempPassCopied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{tempPassCopied ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              <div className="p-2.5 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-800 text-[11px] font-medium flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Meets all 5 Little Spartans complexity &amp; character criteria.</span>
              </div>
            </div>
          )}

          {/* Modal Footer */}
          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-[#F4510B] text-white text-xs font-extrabold hover:bg-[#d94406] shadow-sm cursor-pointer flex items-center gap-1.5"
            >
              <Key className="w-3.5 h-3.5" />
              <span>{resetMode === 'manual' ? 'Apply New Password' : 'Apply Temporary Password'}</span>
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* 13. MODAL 6: CONFIRM STATUS CHANGE (ACTIVATE/SUSPEND)         */}
      {/* ============================================================ */}
      <Modal
        isOpen={modalType === 'confirm_status'}
        onClose={() => setModalType(null)}
        title={pendingStatusTarget ? `Confirm ${pendingStatusTarget.newStatus}: ${pendingStatusTarget.user.name}` : 'Confirm Action'}
      >
        <div className="space-y-4">
          <div className={`p-3.5 rounded-xl border text-xs flex items-start gap-2.5 ${
            pendingStatusTarget?.newStatus === 'Suspended'
              ? 'bg-rose-50 border-rose-200 text-rose-900'
              : pendingStatusTarget?.newStatus === 'Inactive'
              ? 'bg-slate-50 border-slate-200 text-slate-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
          }`}>
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-black text-sm">
                Are you sure you want to change status to "{pendingStatusTarget?.newStatus}"?
              </p>
              <p className="mt-1 leading-relaxed">
                {pendingStatusTarget?.newStatus === 'Suspended'
                  ? 'The user will immediately be blocked from logging into the portal and ongoing court authorizations will be revoked.'
                  : pendingStatusTarget?.newStatus === 'Inactive'
                  ? 'Account will be placed in dormant mode. Can be reactivated at any time.'
                  : 'Full portal access and assigned center clearances will be immediately restored.'}
              </p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-black text-[#172B50] mb-1">Reason / Note (Optional)</label>
            <input
              type="text"
              placeholder="e.g. End of term / Fee recovery resolution / Seasonal leave"
              value={statusReason}
              onChange={(e) => setStatusReason(e.target.value)}
              className="w-full px-3.5 py-2 bg-[#FFF4E8]/40 border border-[#172B5018] rounded-xl text-xs font-medium text-[#172B50] focus:outline-none focus:border-[#F4510B]"
            />
          </div>

          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setModalType(null)}
              className="px-4 py-2 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmStatusChange}
              className={`px-5 py-2 rounded-xl text-white text-xs font-extrabold shadow-sm cursor-pointer ${
                pendingStatusTarget?.newStatus === 'Suspended'
                  ? 'bg-rose-600 hover:bg-rose-700'
                  : 'bg-[#F4510B] hover:bg-[#d94406]'
              }`}
            >
              Confirm Status Change
            </button>
          </div>
        </div>
      </Modal>

      {/* 11. CONFIRM DELETE USER MODAL */}
      <Modal
        isOpen={Boolean(deleteConfirmTarget)}
        onClose={() => setDeleteConfirmTarget(null)}
        title="Suspend Account"
      >
        <div className="space-y-4">
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs leading-relaxed space-y-1">
              <p className="font-black text-sm text-rose-950">
                Suspend this account?
              </p>
              <p>
                Target Account: <strong className="font-black">{deleteConfirmTarget?.name}</strong> ({deleteConfirmTarget?.email})
              </p>
              <p className="text-rose-800">
                The person is signed out and cannot sign in. Their records are kept, and you can activate the account again.
              </p>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11.5px] text-slate-700 font-medium flex items-center justify-between">
            <div>
              Role: <strong className="font-bold uppercase text-[#172B50]">{deleteConfirmTarget?.role}</strong>
            </div>
            <div>
              Assigned Centers: <strong className="font-bold text-[#172B50]">{deleteConfirmTarget?.locations?.join(', ') || 'None'}</strong>
            </div>
          </div>

          <div className="pt-3 border-t border-[#172B5010] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setDeleteConfirmTarget(null)}
              className="px-4 py-2 rounded-xl border border-[#172B5018] text-xs font-bold text-[#172B50] hover:bg-[#FFF4E8] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDeleteUser}
              className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-black shadow-sm cursor-pointer flex items-center gap-1.5 active:scale-95 transition-all"
            >
              <Trash2 className="w-3.5 h-3.5 text-white" />
              <span>Suspend Account</span>
            </button>
          </div>
        </div>
      </Modal>

    </div>
  );
}
