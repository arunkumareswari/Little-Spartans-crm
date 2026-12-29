// Programs and centres: API records <-> the fields of the Sports Programs and Academy Locations screens.
const DEFAULT_COVER = 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80';

const years = (months) => Math.round((months / 12) * 10) / 10;

export const toLocation = (c) => ({
  id: c.id,
  name: c.name,
  city: c.city || 'Chennai',
  courts: c.courts || [],
  address: c.address || '',
  status: c.status === 'ACTIVE' ? 'Active' : 'Inactive',
});

export function toProgram(p, { centers = [], batches = [] } = {}) {
  const mine = batches.filter((b) => b.programId === p.id);
  const minAge = years(p.minAgeMonths);
  const maxAge = years(p.maxAgeMonths);
  // Where the program runs: the centres picked on the program, plus every centre that has one of its batches.
  const where = new Set([...p.centerIds, ...mine.map((b) => b.centerId)]);
  const locations = centers.filter((c) => where.has(c.id) && c.status === 'ACTIVE').map((c) => c.name);
  return {
    id: p.id,
    code: `PRG-${p.id.slice(-6).toUpperCase()}`,
    name: p.name,
    status: p.status === 'ACTIVE' ? 'Active' : 'Inactive',
    // Programs created before the form had a category get one from their family.
    category: p.category || (p.family === 'GYMNASTICS' ? 'Gymnastics' : 'Multi-Sport'),
    coverImage: p.coverImage || DEFAULT_COVER,
    description: p.descriptionMd || '',
    highlights: p.highlights,
    objectives: p.objectives,
    minAge,
    maxAge,
    ageGroup: p.ageLabel || `${minAge}-${maxAge} yrs`,
    skillLevel: p.skillLevel || 'All Levels',
    defaultSessionsTotal: p.defaultSessionsTotal,
    sessionsPerWeek: p.sessionsPerWeek ?? 2,
    planIds: p.planIds || [],
    programType: p.programType || 'Ongoing Term',
    duration: p.durationLabel || '60 mins / session',
    locations,
    /** The branches picked on the program itself; empty means any branch. */
    chosenLocations: centers.filter((c) => p.centerIds.includes(c.id) && c.status === 'ACTIVE').map((c) => c.name),
    batchCount: mine.length,
    activeBatchCount: mine.filter((b) => b.status === 'ACTIVE').length,
    enrolledCount: mine.reduce((n, b) => n + (b.enrolled || 0), 0),
  };
}

/** The form has no "family": a new program takes it from the category, an edit keeps the stored one. */
const familyOf = (category) => (category === 'Gymnastics' ? 'GYMNASTICS' : 'MULTI_SPORTS');

export const toProgramBody = (form) => ({
  name: form.name,
  category: form.category,
  minAgeMonths: Math.round(form.minAge * 12),
  maxAgeMonths: Math.round(form.maxAge * 12),
  descriptionMd: form.description || null,
  highlights: form.highlights,
  objectives: form.objectives,
  skillLevel: form.skillLevel,
  programType: form.programType,
  durationLabel: form.duration,
  ageLabel: form.ageGroup,
  sessionsPerWeek: form.sessionsPerWeek,
  planIds: form.planIds,
  // Only an uploaded picture is stored; the default placeholder is not.
  ...(form.coverImage === DEFAULT_COVER ? {} : { coverImage: form.coverImage || null }),
  centerIds: form.locationIds,
  status: form.status === 'Active' ? 'ACTIVE' : 'INACTIVE',
});

export const toNewProgramBody = (form) => ({ ...toProgramBody(form), family: familyOf(form.category) });

export const toCenterBody = (form) => ({
  name: form.name.trim(),
  city: form.city.trim() || null,
  courts: form.courts.split(',').map((c) => c.trim()).filter(Boolean),
  address: form.address.trim(),
});
