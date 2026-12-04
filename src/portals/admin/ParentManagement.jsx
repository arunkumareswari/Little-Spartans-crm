import React, { useEffect, useState } from 'react';
import {
  Users,
  Search,
  Phone,
  Mail,
  MapPin,
  Send,
  CheckCircle2,
  Plus,
  Key,
  ShieldCheck,
  Edit3,
  Eye,
  EyeOff,
  Copy,
  Check
} from 'lucide-react';
import { useCrm } from '../../context/CrmContext';
import Modal from '../../components/common/Modal';
import { getCommonLocations } from '../../services/locationService';

export default function ParentManagement() {
  const { data, addParent, updateParent, addToast, focusedRecord, setFocusedRecord } = useCrm();
  const commonLocations = getCommonLocations(data);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('All');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingParent, setEditingParent] = useState(null);
  const [highlightedParentId, setHighlightedParentId] = useState(null);
  const [visiblePasswords, setVisiblePasswords] = useState({});
  const [copiedParentId, setCopiedParentId] = useState(null);

  const togglePasswordVisibility = (id) => {
    setVisiblePasswords((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleCopyPassword = (id, password) => {
    if (!password) return;
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(password).then(() => {
        setCopiedParentId(id);
        addToast(`Password copied for ${id}!`, 'info');
        setTimeout(() => setCopiedParentId(null), 2000);
      }).catch(() => {
        addToast(`Password: ${password}`, 'info');
      });
    } else {
      addToast(`Password: ${password}`, 'info');
    }
  };

  useEffect(() => {
    if (focusedRecord?.type === 'parent' && focusedRecord.id) {
      const target = (data.parents || []).find((p) => p.id === focusedRecord.id);
      if (target) {
        setHighlightedParentId(target.id);
        setSelectedLocation('All');
        setSearchTerm(target.id);
      }
      setFocusedRecord(null);
    }
  }, [focusedRecord, data.parents, setFocusedRecord]);

  // Add Parent Modal form states
  const [parentName, setParentName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [center, setCenter] = useState(commonLocations[0]?.name || 'KK NAGAR');
  const [address, setAddress] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState([]);
  const [customChildName, setCustomChildName] = useState('');
  const [grantPortalAccess, setGrantPortalAccess] = useState(true);

  const filteredParents = (data.parents || []).filter(p => {
    const matchesSearch =
      p.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.phone || '').includes(searchTerm) ||
      (p.email || '').toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLocation = selectedLocation === 'All' || p.center === selectedLocation;
    return matchesSearch && matchesLocation;
  });

  const locationStudents = (data.students || []).filter(
    s => s.center === center
  );

  const handleOpenAddModal = () => {
    if (selectedLocation !== 'All') {
      setCenter(selectedLocation);
    } else {
      setCenter(commonLocations[0]?.name || 'KK NAGAR');
    }
    setSelectedStudentIds([]);
    setIsAddOpen(true);
  };

  const handleLocationFormChange = (nextLoc) => {
    setCenter(nextLoc);
    setSelectedStudentIds([]);
  };

  const handleAddParentSubmit = (e) => {
    e.preventDefault();
    if (!parentName.trim() || !phone.trim() || !email.trim()) {
      addToast('Please fill in Parent Name, Phone Number, and Email ID.', 'error');
      return;
    }

    const linkedNames = (data.students || [])
      .filter(s => selectedStudentIds.includes(s.id))
      .map(s => s.name);

    const extraChildren = customChildName
      .split(',')
      .map(c => c.trim())
      .filter(Boolean);

    const allChildren = Array.from(new Set([...linkedNames, ...extraChildren]));

    const res = addParent({
      name: parentName,
      phone,
      email,
      center,
      address,
      children: allChildren,
      linkedStudentIds: selectedStudentIds,
      grantPortalAccess,
    });

    if (res?.success) {
      setIsAddOpen(false);
      setParentName('');
      setPhone('');
      setEmail('');
      setAddress('');
      setSelectedStudentIds([]);
      setCustomChildName('');
      setGrantPortalAccess(true);
    }
  };

  const handleSendReminder = (name) => {
    addToast(`SMS payment reminder dispatched to ${name}`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-2">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[#172B50] tracking-tight">
            Directory &amp; Billing
          </h2>
          <p className="text-xs sm:text-sm text-[#172B50] opacity-75 mt-0.5">
            Add by academy location, link children &amp; issue portal access
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAddModal}
          className="flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all self-start sm:self-auto cursor-pointer"
        >
          <Plus className="w-4 h-4 text-white" />
          <span>Add Parent</span>
        </button>
      </div>

      {/* Search & Location Filter Bar */}
      <div className="bg-white rounded-2xl p-4 border border-[#172B501A] shadow-card flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-4 h-4 text-[#172B50] opacity-50 absolute left-3 top-2.5" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search parent by name, phone or email..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-[#FFF4E8] text-[#172B50] placeholder-[#172B5080] border border-[#172B5020] rounded-xl focus:outline-none focus:ring-2 focus:ring-[#F4510B]"
            />
          </div>

          <div className="flex items-center gap-2">
            <label className="text-xs font-bold text-[#172B50] whitespace-nowrap inline-flex items-center gap-1">
              <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
              <span>Location:</span>
            </label>
            <select
              aria-label="Filter parents by academy location"
              value={selectedLocation}
              onChange={(e) => setSelectedLocation(e.target.value)}
              className="px-3 py-2 rounded-xl text-xs font-bold bg-[#FFF4E8] text-[#172B50] border border-[#172B5020] outline-none cursor-pointer focus:ring-2 focus:ring-[#F4510B]"
            >
              <option value="All">All Locations ({(data.parents || []).length})</option>
              {commonLocations.map(loc => (
                <option key={loc.id} value={loc.name}>
                  {loc.name} ({(data.parents || []).filter(p => p.center === loc.name).length})
                </option>
              ))}
            </select>
          </div>
        </div>

        <span className="text-xs font-bold text-[#172B50] whitespace-nowrap">
          Total Guardians: {filteredParents.length}
        </span>
      </div>

      {/* Parents Grid or Empty State */}
      {filteredParents.length === 0 ? (
        <div className="bg-white rounded-2xl p-10 border border-[#172B501A] shadow-card text-center space-y-3">
          <Users className="w-10 h-10 text-[#F4510B] opacity-75 mx-auto" />
          <h3 className="text-sm font-extrabold text-[#172B50]">
            {selectedLocation === 'All'
              ? 'No Parents Added Yet'
              : `No Parents Registered Under ${selectedLocation}`}
          </h3>
          <p className="text-xs text-[#172B50] opacity-70 max-w-md mx-auto">
            Click <strong>Add Parent</strong> to register a guardian under a Chennai branch location, link their children, and grant immediate Parent Portal login access.
          </p>
          <button
            type="button"
            onClick={handleOpenAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 transition-all"
          >
            <Plus className="w-4 h-4" />
            <span>Add First Parent</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredParents.map(parent => {
            const normParentPhone = String(parent.phone || '').replace(/\D/g, '');
            const normParentEmail = String(parent.email || '').trim().toLowerCase();
            const normParentName = String(parent.name || '').trim().toLowerCase();

            const matchedStudent = (data.students || []).find((s) => {
              const sPhone = String(s.parentPhone || '').replace(/\D/g, '');
              const sEmail = String(s.parentEmail || '').trim().toLowerCase();
              const sParentName = String(s.parentName || '').trim().toLowerCase();
              const childName = String(s.name || '').trim().toLowerCase();

              return (
                s.id === parent.id ||
                s.parentId === parent.id ||
                (Array.isArray(parent.linkedStudentIds) && parent.linkedStudentIds.includes(s.id)) ||
                (normParentEmail && sEmail && normParentEmail === sEmail) ||
                (normParentPhone && sPhone && (normParentPhone.slice(-10) === sPhone.slice(-10))) ||
                (normParentName && sParentName && normParentName === sParentName) ||
                (Array.isArray(parent.children) && parent.children.some((cn) => String(cn || '').trim().toLowerCase() === childName))
              );
            });

            // One Common ID for Kid & Parent (e.g. LS-KKN-2026-001)
            const displayParentId =
              (parent.id && parent.id.startsWith('LS-'))
                ? parent.id
                : (matchedStudent?.id || parent.linkedStudentIds?.[0] || parent.id);

            const linkedAccount = (data.userAccounts || []).find(
              acc => acc.role === 'parent' && acc.email.toLowerCase() === (parent.email || '').toLowerCase()
            );

            const parentPassword =
              parent.password ||
              parent.tempPassword ||
              parent.tempPasswordDisplay ||
              linkedAccount?.tempPasswordDisplay ||
              `Spartan@${String(parent.phone || '').replace(/\D/g, '').slice(-4) || '2026'}`;

            const isPasswordVisible = !!visiblePasswords[displayParentId] || !!visiblePasswords[parent.id];
            const isCopied = copiedParentId === displayParentId || copiedParentId === parent.id;

            return (
              <div
                key={displayParentId || parent.id}
                className={`bg-white rounded-2xl p-5 border shadow-card flex flex-col justify-between hover:shadow-dropdown transition-shadow ${
                  highlightedParentId === parent.id || highlightedParentId === displayParentId ? 'border-[#F4510B] ring-2 ring-[#F4510B]/30' : 'border-[#172B501A]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#F4510B]">
                        {displayParentId} • {parent.center}
                      </span>
                      <h3 className="text-base font-extrabold text-[#172B50] mt-0.5">{parent.name}</h3>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setEditingParent({ ...parent, id: displayParentId })}
                        title="Edit Parent Record"
                        className="p-1.5 rounded-lg bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                        parent.pendingDue === '₹0'
                          ? 'bg-[#172B50] text-white'
                          : 'bg-[#F4510B] text-white'
                      }`}>
                        {parent.pendingDue === '₹0' ? 'No Dues' : `Due ${parent.pendingDue}`}
                      </span>
                    </div>
                  </div>

                  {/* Portal Access & Auto-Generated Password with View Option */}
                  <div className="mt-2.5 p-2 rounded-xl bg-[#FFF5ED] border border-[#F4510B20] space-y-2">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        <ShieldCheck className="w-3 h-3" />
                        <span>Parent Portal: Active</span>
                      </span>
                      <span className="text-[10px] font-bold text-[#F4510B] uppercase tracking-wide">
                        Auto-Credentials
                      </span>
                    </div>

                    {/* Auto-Generated Password with View and Copy buttons */}
                    <div className="flex items-center justify-between gap-2 bg-white px-2.5 py-1.5 rounded-lg border border-[#172B5015] shadow-2xs">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <Key className="w-3.5 h-3.5 text-[#F4510B] shrink-0" />
                        <span className="text-[10px] font-bold text-[#172B50]/65 uppercase tracking-wider">Pass:</span>
                        <span className="font-mono text-xs font-black text-[#172B50] tracking-wider select-all truncate">
                          {isPasswordVisible ? parentPassword : '••••••••••••'}
                        </span>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => togglePasswordVisibility(displayParentId)}
                          title={isPasswordVisible ? 'Hide Password' : 'View Password'}
                          className="p-1 hover:bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] rounded-md transition-colors cursor-pointer"
                        >
                          {isPasswordVisible ? (
                            <EyeOff className="w-3.5 h-3.5 text-[#F4510B]" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 opacity-70" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyPassword(displayParentId, parentPassword)}
                          title="Copy Password to Clipboard"
                          className="p-1 hover:bg-[#FFF4E8] text-[#172B50] hover:text-[#F4510B] rounded-md transition-colors cursor-pointer"
                        >
                          {isCopied ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600 stroke-[2.5]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5 opacity-70" />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Children enrolled */}
                  <div className="mt-3 p-2.5 rounded-xl bg-[#FFF4E8] border border-[#172B5015]">
                    <span className="text-[10px] font-bold uppercase text-[#172B50] opacity-65 block mb-1">
                      Enrolled Spartan Children:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {(parent.children || []).length === 0 ? (
                        <span className="text-[11px] text-[#172B50] opacity-60">No children linked yet</span>
                      ) : (
                        parent.children.map((c, i) => (
                          <span key={i} className="px-2 py-0.5 rounded-md text-xs font-extrabold bg-white text-[#172B50] border border-[#172B5020]">
                            {c}
                          </span>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Contact info */}
                  <div className="mt-3 space-y-1.5 text-xs text-[#172B50]">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span className="font-semibold">{parent.phone}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Mail className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span className="opacity-80 truncate">{parent.email}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="w-3.5 h-3.5 text-[#F4510B]" />
                      <span className="opacity-75 truncate">{parent.address}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-[#172B5015] flex items-center justify-between">
                  <div>
                    <span className="text-[10px] text-[#172B50] opacity-60 block">Lifetime Tuition</span>
                    <span className="text-xs font-extrabold text-[#172B50]">{parent.totalFeesPaid}</span>
                  </div>

                  {parent.pendingDue !== '₹0' ? (
                    <button
                      onClick={() => handleSendReminder(parent.name)}
                      className="px-3 py-1.5 text-xs font-bold bg-[#F4510B] text-white rounded-lg shadow-sm hover:brightness-110 transition-all flex items-center gap-1"
                    >
                      <Send className="w-3 h-3 text-white" />
                      <span>Send Reminder</span>
                    </button>
                  ) : (
                    <span className="text-[11px] font-bold text-[#172B50] flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4 text-[#F4510B]" />
                      <span>All Clear</span>
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Add Parent Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title="Add Parent & Grant Portal Access"
        subtitle="Register guardian with academy location and enable Parent Portal login"
      >
        <form onSubmit={handleAddParentSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent / Guardian Name *</label>
              <input
                type="text"
                required
                value={parentName}
                onChange={(e) => setParentName(e.target.value)}
                placeholder="e.g. Karthik Subramanian"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Location *</label>
              <select
                value={center}
                onChange={(e) => handleLocationFormChange(e.target.value)}
                className="w-full px-3 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              >
                {commonLocations.map(loc => (
                  <option key={loc.id} value={loc.name}>{loc.name}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98..."
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Email ID *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="parent@example.com"
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">Residential Address</label>
            <input
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder={`e.g. ${center}, Chennai`}
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          {locationStudents.length > 0 && (
            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">
                Link Enrolled Children ({center})
              </label>
              <div className="max-h-28 overflow-y-auto border border-[#172B5020] rounded-xl p-2 space-y-1 bg-[#FFF4E8]/40">
                {locationStudents.map(stu => (
                  <label key={stu.id} className="flex items-center gap-2 text-xs text-[#172B50] cursor-pointer hover:bg-white p-1.5 rounded-lg">
                    <input
                      type="checkbox"
                      checked={selectedStudentIds.includes(stu.id)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedStudentIds([...selectedStudentIds, stu.id]);
                        } else {
                          setSelectedStudentIds(selectedStudentIds.filter(id => id !== stu.id));
                        }
                      }}
                      className="rounded border-[#172B5030] text-[#F4510B] focus:ring-[#F4510B]"
                    />
                    <span className="font-bold">{stu.name}</span>
                    <span className="opacity-65">({stu.program})</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="text-xs font-bold text-[#172B50] block mb-1">
              Child Name(s) {locationStudents.length > 0 ? '(Optional / Additional)' : ''}
            </label>
            <input
              type="text"
              value={customChildName}
              onChange={(e) => setCustomChildName(e.target.value)}
              placeholder="e.g. Pranav Karthik (comma-separated for siblings)"
              className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl focus:ring-2 focus:ring-[#F4510B] outline-none"
            />
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#FFF4E8] border border-[#172B5015] cursor-pointer">
            <input
              type="checkbox"
              checked={grantPortalAccess}
              onChange={(e) => setGrantPortalAccess(e.target.checked)}
              className="rounded border-[#172B5030] text-[#F4510B] focus:ring-[#F4510B]"
            />
            <div>
              <span className="text-xs font-extrabold text-[#172B50] block">
                Grant Parent Portal Login Access Immediately
              </span>
              <span className="text-[10px] text-[#172B50] opacity-70">
                Issues a Parent account in Account Management with a temporary login password
              </span>
            </div>
          </label>

          <div className="pt-3 border-t border-[#172B5015] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl shadow-sm hover:brightness-110 active:scale-95 transition-all"
            >
              Save Parent &amp; Grant Access
            </button>
          </div>
        </form>
      </Modal>
      {/* Edit Parent Modal */}
      <Modal
        isOpen={Boolean(editingParent)}
        onClose={() => setEditingParent(null)}
        title={editingParent ? `Edit Parent: ${editingParent.id}` : 'Edit Parent'}
        subtitle="Update guardian contact info or academy location"
      >
        {editingParent && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateParent(editingParent.id, {
                name: editingParent.name,
                phone: editingParent.phone,
                email: editingParent.email,
                center: editingParent.center,
                address: editingParent.address,
              });
              setEditingParent(null);
            }}
            className="space-y-3.5"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Parent Name *</label>
                <input
                  type="text"
                  required
                  value={editingParent.name || ''}
                  onChange={(e) => setEditingParent({ ...editingParent, name: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Academy Location *</label>
                <select
                  value={editingParent.center || ''}
                  onChange={(e) => setEditingParent({ ...editingParent, center: e.target.value })}
                  className="w-full px-3 py-2 text-xs font-bold bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
                >
                  {commonLocations.map((loc) => (
                    <option key={loc.id} value={loc.name}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Phone *</label>
                <input
                  type="tel"
                  required
                  value={editingParent.phone || ''}
                  onChange={(e) => setEditingParent({ ...editingParent, phone: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-[#172B50] block mb-1">Email *</label>
                <input
                  type="email"
                  required
                  value={editingParent.email || ''}
                  onChange={(e) => setEditingParent({ ...editingParent, email: e.target.value })}
                  className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
                />
              </div>
            </div>

            <div>
              <label className="text-xs font-bold text-[#172B50] block mb-1">Address</label>
              <input
                type="text"
                value={editingParent.address || ''}
                onChange={(e) => setEditingParent({ ...editingParent, address: e.target.value })}
                className="w-full px-3 py-2 text-xs bg-white text-[#172B50] border border-[#172B5025] rounded-xl"
              />
            </div>

            <div className="pt-3 border-t border-[#172B5015] flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingParent(null)}
                className="px-4 py-2 text-xs font-semibold text-[#172B50] hover:bg-[#FFF4E8] rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-5 py-2 text-xs font-bold bg-[#F4510B] text-white rounded-xl cursor-pointer"
              >
                Save Parent
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
