// API data for the Locations and Holidays tabs of Settings.
import { useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDay } from '../scheduling/sessionAdapter';
import { useCrm } from '../../context/CrmContext';
import { declareHoliday, listHolidays, removeHoliday } from '../../services/academyCalendar';
import { activateCenter, createCenter, deactivateCenter, listAllCenters, updateCenter } from '../../services/masterData';

const text = (v) => String(v ?? '').trim() || null;

// The form says "Center" / "School"; the API says AFTER_SCHOOL / SCHOOL.
const TYPE_TO_UI = { AFTER_SCHOOL: 'Center', SCHOOL: 'School' };
const TYPE_TO_API = { Center: 'AFTER_SCHOOL', School: 'SCHOOL' };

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

  const locations = useMemo(() => (centersQuery.data || []).map(toUiCenter), [centersQuery.data]);
  const holidays = (holidaysQuery.data || [])
    .map((h) => ({
      id: h.id,
      name: h.note || 'Holiday',
      from: h.dateFrom,
      to: h.dateTo,
      date: h.dateFrom === h.dateTo ? formatDay(h.dateFrom) : `${formatDay(h.dateFrom)} to ${formatDay(h.dateTo)}`,
      place: h.batch ? h.batch.name : h.center ? h.center.name : 'All Locations',
      type: h.category || (h.reason === 'PUBLIC' ? 'National Holiday' : h.reason === 'RAIN' ? 'Weather / Emergency Break' : 'Academy Holiday'),
    }))
    .sort((a, b) => a.from.localeCompare(b.from));

  const refresh = () => Promise.all(['centers', 'holidays', 'settings', 'sessions', 'kids', 'attendance', 'compensation'].map((key) => qc.invalidateQueries({ queryKey: [key] })));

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
    holidays,
    loadError: centersQuery.error || holidaysQuery.error || null,
    // A save error is shown by the form itself, so these two return it instead of raising a toast.
    addLocation: async (form) => {
      let created;
      try {
        created = await createCenter(toBody(form));
      } catch (error) {
        return { success: false, error: error.errors?.[0]?.message || error.message };
      }
      await refresh();
      addToast(`${form.name} added.`, 'success');
      return { success: true, id: created?.id };
    },
    updateLocation: async (id, form) => {
      try {
        await updateCenter(id, toBody(form));
      } catch (error) {
        return { success: false, error: error.errors?.[0]?.message || error.message };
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
    /** The classes of those days go to the end of the plan, or to the day given in `moves`. The form shows an error itself. */
    addAcademicHoliday: async ({ name, from, to, type, centerId, batchId, moves }) => {
      try {
        await declareHoliday({
          scope: batchId ? 'BATCH' : centerId ? 'CENTER' : 'GLOBAL', centerId: batchId ? null : centerId || null, batchId: batchId || null,
          dateFrom: from, dateTo: to, reason: reasonFor(type), note: name, category: type, moves,
        });
      } catch (error) {
        return { success: false, error: error.errors?.[0]?.message || error.message };
      }
      await refresh();
      return { success: true };
    },
    /** Sensitive change: the page asks for confirmation and a reason first. */
    deleteAcademicHoliday: (id, reason) =>
      runConfirmed(() => removeHoliday(id, { confirm: true, reason: reason.trim() }), 'Holiday removed.'),
  };
}
