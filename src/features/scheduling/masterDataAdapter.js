// Programs and centres API <-> the shapes the Sports Programs page uses.
export const FAMILY_OPTIONS = [
  { value: 'MULTI_SPORTS', label: 'Multi-sports' },
  { value: 'GYMNASTICS', label: 'Gymnastics' },
  { value: 'YOGA', label: 'Yoga' },
  { value: 'JUDO', label: 'Judo' },
];
export const VENUE_OPTIONS = [
  { value: 'INDOOR', label: 'Indoor' },
  { value: 'OUTDOOR', label: 'Outdoor' },
  { value: 'MIXED', label: 'Indoor + Outdoor' },
];
const FAMILY_LABEL = Object.fromEntries(FAMILY_OPTIONS.map((f) => [f.value, f.label]));
const VENUE_LABEL = Object.fromEntries(VENUE_OPTIONS.map((v) => [v.value, v.label]));

const yearsText = (months) => {
  const y = months / 12;
  return Number.isInteger(y) ? String(y) : String(Math.round(y * 10) / 10);
};
export const ageGroupText = (min, max) => `${yearsText(min)} - ${yearsText(max)} Yrs`;

const live = (batches) => batches.filter((b) => b.status !== 'CLOSED');

/** Counts the batches and enrolled kids of a program, and the centres it runs in. */
export function toUiProgram(p, batches = []) {
  const mine = live(batches).filter((b) => b.programId === p.id);
  return {
    id: p.id,
    name: p.name,
    family: p.family,
    familyLabel: FAMILY_LABEL[p.family] || p.family,
    minAgeMonths: p.minAgeMonths,
    maxAgeMonths: p.maxAgeMonths,
    ageGroup: ageGroupText(p.minAgeMonths, p.maxAgeMonths),
    sessionsTotal: p.defaultSessionsTotal,
    termWeeks: p.termWeeks,
    description: p.descriptionMd || '',
    status: p.status === 'ACTIVE' ? 'Active' : 'Inactive',
    batchCount: mine.length,
    kidCount: mine.reduce((n, b) => n + (b.enrolled || 0), 0),
    centers: [...new Set(mine.map((b) => b.center.name))].sort(),
  };
}

export function toUiCenter(c, batches = []) {
  return {
    id: c.id,
    name: c.name,
    address: c.address,
    venueType: c.venueType,
    venueLabel: VENUE_LABEL[c.venueType] || c.venueType,
    spaceDetails: c.spaceDetails || '',
    managerName: c.venueManagerName || '',
    managerPhone: c.venueManagerPhone || '',
    status: c.status === 'ACTIVE' ? 'Active' : 'Inactive',
    batchCount: live(batches).filter((b) => b.centerId === c.id).length,
  };
}

export const emptyProgramForm = () => ({ name: '', family: 'MULTI_SPORTS', minAge: '4', maxAge: '8', sessionsTotal: '24', termWeeks: '12', description: '', status: 'Active' });

export const programFormFrom = (p) => ({
  name: p.name,
  family: p.family,
  minAge: yearsText(p.minAgeMonths),
  maxAge: yearsText(p.maxAgeMonths),
  sessionsTotal: String(p.sessionsTotal),
  termWeeks: String(p.termWeeks),
  description: p.description,
  status: p.status,
});

const toMonths = (years) => Math.round(Number(years) * 12);

export function toProgramBody(form) {
  return {
    name: form.name.trim(),
    family: form.family,
    minAgeMonths: toMonths(form.minAge),
    maxAgeMonths: toMonths(form.maxAge),
    defaultSessionsTotal: Number(form.sessionsTotal),
    termWeeks: Number(form.termWeeks),
    descriptionMd: form.description.trim() || null,
    status: form.status === 'Active' ? 'ACTIVE' : 'INACTIVE',
  };
}

/** Only the fields that differ from the program being edited. */
export function toProgramPatch(form, original) {
  const next = toProgramBody(form);
  const before = toProgramBody(programFormFrom(original));
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== before[k]));
}

export const emptyCenterForm = () => ({ name: '', address: '', venueType: 'INDOOR', spaceDetails: '', managerName: '', managerPhone: '' });
export const centerFormFrom = (c) => ({ name: c.name, address: c.address, venueType: c.venueType, spaceDetails: c.spaceDetails, managerName: c.managerName, managerPhone: c.managerPhone });

export function toCenterBody(form) {
  return {
    name: form.name.trim(),
    address: form.address.trim(),
    venueType: form.venueType,
    spaceDetails: form.spaceDetails.trim() || null,
    venueManagerName: form.managerName.trim() || null,
    venueManagerPhone: form.managerPhone.trim() || null,
  };
}

export function toCenterPatch(form, original) {
  const next = toCenterBody(form);
  const before = toCenterBody(centerFormFrom(original));
  return Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== before[k]));
}
