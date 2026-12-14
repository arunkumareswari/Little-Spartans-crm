// API data for the Center Management and Academic Calendar tabs of Academy Settings.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCrm } from '../../context/CrmContext';
import { declareHoliday, getAcademicYear, listHolidays, removeHoliday, saveAcademicYear } from '../../services/academyCalendar';
import { listPrograms } from '../../services/catalogue';
import { activateCenter, createCenter, deactivateCenter, listAllCenters, updateCenter } from '../../services/masterData';

const text = (v) => String(v ?? '').trim() || null;

// The form says "After School Program" / "School Program"; the API says AFTER_SCHOOL / SCHOOL.
const TYPE_TO_UI = { AFTER_SCHOOL: 'After School Program', SCHOOL: 'School Program' };
const TYPE_TO_API = { 'After School Program': 'AFTER_SCHOOL', 'School Program': 'SCHOOL' };

const toUiCenter = (c) => ({
  id: c.id,
  name: c.name,
  code: c.code || '',
  address: c.address,
  city: c.city || '',
  state: c.state || '',
  pinCode: c.pinCode || '',
  contactPerson: c.venueManagerName || '',
  contactPhone: c.venueManagerPhone || '',
  operatingDays: c.operatingDays || '',
  operatingHours: c.operatingHours || '',
  capacity: c.capacity || 0,
  programTypes: (c.programTypes || []).map((t) => TYPE_TO_UI[t]).filter(Boolean),
  courts: c.courts,
  facilities: c.courts,
  status: c.status === 'ACTIVE' ? 'Active' : 'Inactive',
});

const toBody = (form) => ({
  name: form.name,
  code: text(form.code),
  address: form.address,
  city: text(form.city),
  state: text(form.state),
  pinCode: text(form.pinCode),
  venueManagerName: text(form.contactPerson),
  venueManagerPhone: text(form.contactPhone),
  operatingDays: text(form.operatingDays),
  operatingHours: text(form.operatingHours),
  capacity: Number(form.capacity) || null,
  courts: form.courts,
  ...((form.programTypes || []).length ? { programTypes: form.programTypes.map((t) => TYPE_TO_API[t]).filter(Boolean) } : {}),
});

const reasonFor = (category) => (category === 'National Holiday' ? 'PUBLIC' : category.startsWith('Weather') ? 'RAIN' : 'OTHER');

export function useCenterCalendarApi() {
  const qc = useQueryClient();
  const { addToast } = useCrm();

  const centersQuery = useQuery({ queryKey: ['centers', 'all'], queryFn: listAllCenters });
  const holidaysQuery = useQuery({ queryKey: ['holidays'], queryFn: listHolidays });
  const yearQuery = useQuery({ queryKey: ['settings', 'academic-year'], queryFn: getAcademicYear });
  // The overview's "Active Programs" card.
  const activeProgramsQuery = useQuery({ queryKey: ['programs', 'active'], queryFn: listPrograms });

  const locations = useMemo(() => (centersQuery.data || []).map(toUiCenter), [centersQuery.data]);
  const holidays = (holidaysQuery.data || [])
    .map((h) => ({
      id: h.id,
      name: h.note || 'Holiday',
      date: h.dateFrom === h.dateTo ? h.dateFrom : `${h.dateFrom} to ${h.dateTo}`,
      type: h.category || (h.reason === 'PUBLIC' ? 'National Holiday' : h.reason === 'RAIN' ? 'Weather / Emergency Break' : 'Academy Holiday'),
    }))
    .sort((a, b) => a.date.localeCompare(b.date));

  const refresh = () => Promise.all(['centers', 'holidays', 'settings', 'sessions'].map((key) => qc.invalidateQueries({ queryKey: [key] })));
  const run = async (call, message) => {
    try {
      await call();
      addToast(message, 'success');
      return { success: true };
    } catch (error) {
      addToast(error.message, 'error');
      return { success: false };
    } finally {
      await refresh();
    }
  };

  /** For the confirm-with-reason dialog: the error comes back to the dialog instead of a toast. */
  const runConfirmed = async (call, message) => {
    try {
      await call();
    } catch (error) {
      return { success: false, error: error.message };
    }
    await refresh();
    addToast(message, 'success');
    return { success: true };
  };

  return {
    locations,
    activeProgramCount: activeProgramsQuery.data?.length ?? 0,
    holidays,
    // Terms have no screen to create them and no backend yet.
    terms: [],
    academicYear: yearQuery.data?.academicYear || '',
    loadError: centersQuery.error || holidaysQuery.error || null,
    // A save error is shown by the form itself, so these two return it instead of raising a toast.
    addLocation: async (form) => {
      let created;
      try {
        created = await createCenter(toBody(form));
      } catch (error) {
        return { success: false, error: error.message };
      }
      await refresh();
      addToast(`${form.name} added.`, 'success');
      return { success: true, id: created?.id };
    },
    updateLocation: async (id, form) => {
      try {
        await updateCenter(id, toBody(form));
      } catch (error) {
        return { success: false, error: error.message };
      }
      await refresh();
      addToast(`${form.name} saved.`, 'success');
      return { success: true };
    },
    /** Sensitive change: the page asks for confirmation and a reason first ({ confirm: true, reason }). */
    toggleLocationStatus: (id, reason) => {
      const center = locations.find((c) => c.id === id);
      const active = center.status === 'Active';
      const change = { confirm: true, reason: reason.trim() };
      return runConfirmed(() => (active ? deactivateCenter(id, change) : activateCenter(id, change)), `${center.name} ${active ? 'deactivated' : 'activated'}.`);
    },
    updateAcademicYear: (year) => run(() => saveAcademicYear(year.trim()), 'Academic year saved.'),
    /** A holiday cancels that day's classes, so the Admin sees how many before confirming. */
    addAcademicHoliday: async (form) => {
      const body = { scope: 'GLOBAL', dateFrom: form.date, dateTo: form.date, reason: reasonFor(form.type), note: form.name.trim(), category: form.type };
      try {
        const preview = await declareHoliday({ ...body, dryRun: true });
        if (!window.confirm(`Add "${body.note}" on ${form.date}? ${preview.affectedSessions} class(es) will be marked as holiday.`)) return undefined;
      } catch (error) {
        addToast(error.message, 'error');
        return { success: false };
      }
      return run(() => declareHoliday(body), 'Holiday added.');
    },
    /** Sensitive change: the page asks for confirmation and a reason first. */
    deleteAcademicHoliday: (id, reason) =>
      runConfirmed(() => removeHoliday(id, { confirm: true, reason: reason.trim() }), 'Holiday removed.'),
  };
}
