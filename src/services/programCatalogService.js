/**
 * Little Spartans ZenConnect CRM - Shared Program, Batch & Enrollment Service
 *
 * Single source of truth for:
 *   Program Master -> Location Availability -> Training Batch ->
 *   Enrollment Request -> Confirmed Child Enrollment -> Parent Portal Programs
 */

export const PROGRAM_CATEGORIES = [
  'Football',
  'Basketball',
  'Cricket',
  'Athletics',
  'Multi-Sport',
  'Badminton',
  'After School Program',
  'Foundational Movement',
  'Gymnastics'
];

export const PROGRAM_TYPES = [
  'Ongoing Term',
  'Weekend Batch',
  'After School Program',
  'Seasonal Camp',
  'High Performance'
];

export const SKILL_LEVELS = [
  'Beginner',
  'Intermediate',
  'Advanced',
  'All Levels',
  'Competitive'
];

export const ENROLLMENT_REQUEST_STATUSES = {
  PENDING: 'Pending Admin Approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected'
};

export const CONFIRMED_ENROLLMENT_STATUSES = {
  ENROLLED: 'Enrolled',
  COMPLETED: 'Completed',
  INACTIVE: 'Inactive'
};

export function normalizeName(str) {
  return String(str || '').trim().toLowerCase();
}

export function normalizeLoc(str) {
  return String(str || '').trim().toUpperCase();
}

/**
 * Parses numeric age bounds from ageGroup strings like "Ages 5 – 12" or "4 - 8 Yrs".
 */
export function parseAgeRange(ageGroupStr, explicitMin, explicitMax) {
  let minAge = Number(explicitMin);
  let maxAge = Number(explicitMax);
  if (!Number.isNaN(minAge) && !Number.isNaN(maxAge) && minAge > 0 && maxAge >= minAge) {
    return { minAge, maxAge };
  }
  const nums = String(ageGroupStr || '').match(/\d+(?:\.\d+)?/g);
  if (nums && nums.length >= 2) {
    return {
      minAge: Number(nums[0]),
      maxAge: Number(nums[1])
    };
  }
  if (nums && nums.length === 1) {
    return {
      minAge: Number(nums[0]),
      maxAge: 18
    };
  }
  return { minAge: 2, maxAge: 18 };
}

/**
 * Parses startTime, endTime, and availableDays cleanly from a batch record.
 */
export function parseBatchTiming(batch = {}) {
  const scheduleStr = String(batch.schedule || batch.timing || '').trim();
  let availableDays = batch.availableDays || '';
  let startTime = batch.startTime || '';
  let endTime = batch.endTime || '';

  if ((!availableDays || !startTime || !endTime) && scheduleStr) {
    const timeMatch = scheduleStr.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[-–—to]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
    if (timeMatch) {
      if (!startTime) startTime = timeMatch[1].trim();
      if (!endTime) endTime = timeMatch[2].trim();
      if (!availableDays) {
        availableDays = scheduleStr
          .slice(0, timeMatch.index)
          .replace(/[•|,-]+\s*$/, '')
          .trim() || 'Mon, Wed, Fri';
      }
    } else if (!availableDays) {
      availableDays = scheduleStr;
    }
  }

  return {
    availableDays: availableDays || 'Mon, Wed, Fri',
    startTime: startTime || '04:00 PM',
    endTime: endTime || '05:00 PM'
  };
}

/**
 * Resolves live enrolled count and available seats for a batch using confirmed enrollments and student rosters.
 */
export function getBatchMetrics(batch, { confirmedEnrollments = [], students = [] } = {}) {
  if (!batch) {
    return { enrolledCount: 0, capacity: 0, availableSeats: 0, enrolledIds: [] };
  }
  const capacity = Math.max(1, Number(batch.capacity) || 15);
  const bId = normalizeName(batch.id);
  const bName = normalizeName(batch.name);
  const bCenter = normalizeLoc(batch.center);

  const idSet = new Set(Array.isArray(batch.enrolledStudentIds) ? batch.enrolledStudentIds : []);

  // Add from confirmed enrollments strictly matching this batch & active Enrolled status
  (confirmedEnrollments || []).forEach((enr) => {
    if (enr.status && enr.status !== CONFIRMED_ENROLLMENT_STATUSES.ENROLLED) return;
    const matchById = bId && normalizeName(enr.batchId) === bId;
    const matchByName = bName && normalizeName(enr.batchName) === bName;
    if (matchById || matchByName) {
      if (enr.childId) idSet.add(enr.childId);
      else if (enr.studentId) idSet.add(enr.studentId);
    }
  });

  // Reconcile with student records at the batch's academy location
  (students || []).forEach((s) => {
    if (bCenter && s.center && normalizeLoc(s.center) !== bCenter) return;
    const sEnrolled = Array.isArray(s.enrolledClasses) ? s.enrolledClasses.map(normalizeName) : [];
    const sBatch = normalizeName(s.batch || s.batchName);
    if (sEnrolled.includes(bId) || sEnrolled.includes(bName) || (bName && sBatch === bName) || (bId && normalizeName(s.batchId) === bId)) {
      idSet.add(s.id);
    }
  });

  // Prefer actual tracked IDs; fallback to legacy enrolledCount only if no student array records exist yet
  const trackedIds = Array.from(idSet);
  const enrolledCount = trackedIds.length;
  const availableSeats = Math.max(0, capacity - enrolledCount);

  return {
    enrolledIds: trackedIds,
    enrolledCount,
    capacity,
    availableSeats
  };
}

/**
 * Checks whether a program is active and offered at a specific academy location.
 */
export function isProgramAvailableAtLocation(program, locationName, activeLocations = []) {
  if (!program || (program.status || 'Active') !== 'Active') return false;
  const targetLoc = normalizeLoc(locationName);
  if (!targetLoc || targetLoc === 'ALL') return true;

  const activeNames = new Set((activeLocations || []).filter((l) => l.status !== 'Inactive').map((l) => normalizeLoc(l.name)));
  if (activeNames.size > 0 && !activeNames.has(targetLoc)) return false;

  const progLocs = Array.isArray(program.locations) && program.locations.length > 0
    ? program.locations.map(normalizeLoc)
    : (program.location ? [normalizeLoc(program.location)] : []);

  if (progLocs.length === 0) {
    return true;
  }
  return progLocs.includes(targetLoc);
}

/**
 * Normalizes a Program record from data.programs into a complete structured object.
 */
export function normalizeProgramRecord(prog, { classes = [], locations = [], confirmedEnrollments = [], students = [] } = {}) {
  const status = prog.status || 'Active';
  const { minAge, maxAge } = parseAgeRange(prog.ageGroup, prog.minAge, prog.maxAge);
  const activeLocNames = (locations || []).filter((l) => l.status !== 'Inactive').map((l) => l.name);
  const configuredLocations = Array.isArray(prog.locations) && prog.locations.length > 0
    ? prog.locations
    : (prog.location ? [prog.location] : activeLocNames);

  // Only show active locations unless preserving legacy display
  const activeSet = new Set(activeLocNames.map(normalizeLoc));
  const availableLocations = activeLocNames.length > 0
    ? configuredLocations.filter((loc) => activeSet.has(normalizeLoc(loc)))
    : configuredLocations;

  const coverImage =
    prog.coverImage ||
    prog.image ||
    'https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80';

  const parseListField = (val) => {
    if (Array.isArray(val)) return val.map((item) => String(item).trim()).filter(Boolean);
    if (typeof val === 'string' && val.trim()) {
      return val.split(/\n|,/).map((item) => item.trim()).filter(Boolean);
    }
    return [];
  };

  const parsedHighlights = parseListField(prog.highlights);
  const parsedSkills = parseListField(prog.skills);
  const highlights = parsedHighlights.length > 0
    ? parsedHighlights
    : parsedSkills.length > 0
    ? parsedSkills
    : ['Age-appropriate structured coaching', 'Fitness, balance & coordination drills'];

  const parsedObjectives = parseListField(prog.objectives);
  const objectives = parsedObjectives.length > 0
    ? parsedObjectives
    : [
        'Build foundational motor skills and athletic discipline',
        'Encourage teamwork, confidence, and active participation'
      ];

  const matchingBatches = (classes || []).filter(
    (b) =>
      (prog.id && b.programId && normalizeName(b.programId) === normalizeName(prog.id)) ||
      (prog.name && b.program && normalizeName(b.program) === normalizeName(prog.name))
  ).map((b) => {
    const timing = parseBatchTiming(b);
    const metrics = getBatchMetrics(b, { confirmedEnrollments, students });
    return {
      ...b,
      ...timing,
      ...metrics
    };
  });

  const activeBatches = matchingBatches.filter((b) => (b.status || 'Active') === 'Active');

  return {
    ...prog,
    status,
    category: prog.category || prog.name || 'Sports',
    coverImage,
    image: coverImage,
    highlights,
    objectives,
    minAge,
    maxAge,
    ageGroup: prog.ageGroup || `Ages ${minAge} – ${maxAge}`,
    skillLevel: prog.skillLevel || prog.level || 'Beginner to Advanced',
    programType: prog.programType || 'Ongoing Term',
    duration: prog.duration || '60 mins / session',
    availableLocations,
    allBatches: matchingBatches,
    activeBatches,
    batchCount: matchingBatches.length,
    activeBatchCount: activeBatches.length,
    enrolledCount: matchingBatches.reduce((sum, b) => sum + (b.enrolledCount || 0), 0)
  };
}

/**
 * Checks whether a child satisfies a program/batch age requirement.
 */
export function doesChildSatisfyAge(child, programOrBatch) {
  if (!child) return { eligible: false, reason: 'Child profile is missing.' };
  const childAge = Number(child.age);
  if (!childAge || Number.isNaN(childAge)) {
    return { eligible: true };
  }
  const { minAge, maxAge } = parseAgeRange(
    programOrBatch?.ageGroup,
    programOrBatch?.minAge,
    programOrBatch?.maxAge
  );
  if (childAge < minAge || childAge > maxAge) {
    return {
      eligible: false,
      reason: `${child.name} (Age ${childAge}) is outside the eligible age range (${minAge}–${maxAge} yrs).`
    };
  }
  return { eligible: true };
}

/**
 * Checks if an identical active confirmed enrollment or pending enrollment request already exists.
 */
export function findExistingChildProgramState({
  childId,
  programId,
  programName,
  enrollmentRequests = [],
  confirmedEnrollments = [],
  student = null
}) {
  const cId = normalizeName(childId);
  const pId = normalizeName(programId);
  const pName = normalizeName(programName);

  const matchProgram = (item) =>
    (pId && normalizeName(item.programId) === pId) ||
    (pName && normalizeName(item.programName || item.program) === pName);

  const activeEnrollment = (confirmedEnrollments || []).find(
    (e) =>
      normalizeName(e.childId || e.studentId) === cId &&
      matchProgram(e) &&
      (e.status === CONFIRMED_ENROLLMENT_STATUSES.ENROLLED || !e.status)
  );
  if (activeEnrollment) {
    return { exists: true, type: 'Enrolled', record: activeEnrollment };
  }

  // Also check legacy direct enrollment field on student profile
  if (student && normalizeName(student.program) === pName && (student.enrolledClasses || []).length > 0) {
    return {
      exists: true,
      type: 'Enrolled',
      record: {
        id: `ENR-${student.id}`,
        childId: student.id,
        programName: student.program,
        locationName: student.center,
        batchName: student.batch || student.enrolledClasses[0],
        status: CONFIRMED_ENROLLMENT_STATUSES.ENROLLED
      }
    };
  }

  const pendingReq = (enrollmentRequests || []).find(
    (r) =>
      normalizeName(r.childId || r.studentId) === cId &&
      matchProgram(r) &&
      r.status === ENROLLMENT_REQUEST_STATUSES.PENDING
  );
  if (pendingReq) {
    return { exists: true, type: 'Pending Admin Approval', record: pendingReq };
  }

  return { exists: false, type: null, record: null };
}

/**
 * Resolves confirmed enrollments specifically for ONE child (never mixes siblings or other families).
 */
export function getChildConfirmedEnrollments(child, data = {}) {
  if (!child || !child.id) return [];
  const childId = normalizeName(child.id);
  const altId = normalizeName(child.childId);
  const programs = data.programs || [];
  const classes = data.classes || [];
  const locations = data.locations || [];
  const confirmedEnrollments = data.programEnrollments || [];

  const results = [];
  const seenKeys = new Set();

  const attachMetadata = (enr) => {
    const matchedProg = programs.find(
      (p) =>
        (enr.programId && p.id && normalizeName(p.id) === normalizeName(enr.programId)) ||
        ((enr.programName || enr.program) && p.name && normalizeName(p.name) === normalizeName(enr.programName || enr.program))
    );
    const matchedBatch = classes.find(
      (c) =>
        (enr.batchId && c.id && normalizeName(c.id) === normalizeName(enr.batchId)) ||
        (enr.batchName && c.name && normalizeName(c.name) === normalizeName(enr.batchName) &&
          (!c.center || !(enr.locationName || enr.center) || normalizeLoc(c.center) === normalizeLoc(enr.locationName || enr.center)))
    );
    const normalizedProg = matchedProg
      ? normalizeProgramRecord(matchedProg, { classes, locations, confirmedEnrollments, students: data.students || [] })
      : null;
    const timing = parseBatchTiming(matchedBatch || enr);

    let derivedStatus = enr.status || CONFIRMED_ENROLLMENT_STATUSES.ENROLLED;
    if (
      derivedStatus === CONFIRMED_ENROLLMENT_STATUSES.ENROLLED &&
      ((matchedProg && matchedProg.status === 'Inactive') || (matchedBatch && matchedBatch.status === 'Inactive'))
    ) {
      derivedStatus = 'Historical / Inactive';
    }

    return {
      enrollmentId: enr.id || `ENR-${child.id}-${enr.programId || enr.programName}`,
      childId: child.id,
      childName: child.name,
      parentId: enr.parentId || child.parentId || '',
      programId: matchedProg?.id || enr.programId || `PRG-${enr.programName}`,
      programName: matchedProg?.name || enr.programName || enr.program || 'Training Program',
      category: normalizedProg?.category || matchedProg?.category || 'Sports',
      coverImage: normalizedProg?.coverImage || matchedProg?.image || 'https://images.unsplash.com/photo-1517466787929-bc90951d0974?w=800&auto=format&fit=crop&q=80',
      description: normalizedProg?.description || matchedProg?.description || '',
      highlights: normalizedProg?.highlights || ['Structured sports coaching', 'Skill development & fitness'],
      objectives: normalizedProg?.objectives || [],
      duration: normalizedProg?.duration || '60 mins / session',
      ageGroup: normalizedProg?.ageGroup || matchedBatch?.ageGroup || 'All Ages',
      skillLevel: normalizedProg?.skillLevel || matchedBatch?.level || 'Beginner to Advanced',
      locationName: matchedBatch?.center || enr.locationName || child.center || 'KK NAGAR',
      locationId: enr.locationId || child.locationId || '',
      batchId: matchedBatch?.id || enr.batchId || enr.batchName || '',
      batchName: matchedBatch?.name || enr.batchName || child.batch || 'Assigned Batch',
      availableDays: timing.availableDays,
      startTime: timing.startTime,
      endTime: timing.endTime,
      coachName: matchedBatch?.coach || child.coachName || 'Academy Coach',
      status: derivedStatus,
      rawStatus: enr.status || CONFIRMED_ENROLLMENT_STATUSES.ENROLLED,
      enrollmentDate: enr.enrollmentDate || child.joined || '',
      confirmationDate: enr.confirmationDate || enr.enrollmentDate || ''
    };
  };

  // 1. Explicit confirmed enrollments from data.programEnrollments
  confirmedEnrollments.forEach((enr) => {
    const eChildId = normalizeName(enr.childId || enr.studentId);
    if (eChildId !== childId && (!altId || eChildId !== altId)) return;
    const item = attachMetadata(enr);
    const dedupeKey = `${normalizeName(item.programName)}::${normalizeName(item.batchId)}`;
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      results.push(item);
    }
  });

  // 2. Hydrate from child's active enrolledClasses + primary program if not explicitly duplicated in programEnrollments
  const enrolledClassRefs = Array.isArray(child.enrolledClasses) ? child.enrolledClasses : [];
  enrolledClassRefs.forEach((clsRef) => {
    const matchedBatch = classes.find(
      (c) =>
        (normalizeName(c.id) === normalizeName(clsRef) || normalizeName(c.name) === normalizeName(clsRef)) &&
        (!child.center || normalizeLoc(c.center) === normalizeLoc(child.center))
    );
    const progName = matchedBatch?.program || child.program;
    if (!progName) return;

    const item = attachMetadata({
      id: `ENR-${child.id}-${matchedBatch?.id || clsRef}`,
      childId: child.id,
      parentId: child.parentId,
      programId: matchedBatch?.programId || '',
      programName: progName,
      locationName: matchedBatch?.center || child.center,
      batchId: matchedBatch?.id || clsRef,
      batchName: matchedBatch?.name || clsRef,
      status: CONFIRMED_ENROLLMENT_STATUSES.ENROLLED,
      enrollmentDate: child.joined || ''
    });

    const dedupeKey = `${normalizeName(item.programName)}::${normalizeName(item.batchId)}`;
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      results.push(item);
    }
  });

  // 3. Fallback if child has direct child.program & child.batch without enrolledClasses array
  if (results.length === 0 && child.program && child.status !== 'Inactive') {
    const matchedBatch = classes.find(
      (c) =>
        normalizeName(c.program) === normalizeName(child.program) &&
        (!child.center || normalizeLoc(c.center) === normalizeLoc(child.center)) &&
        (!child.batch || normalizeName(c.name) === normalizeName(child.batch))
    );
    results.push(
      attachMetadata({
        id: `ENR-${child.id}`,
        childId: child.id,
        parentId: child.parentId,
        programName: child.program,
        locationName: child.center,
        batchId: matchedBatch?.id || child.batchId || child.batch || '',
        batchName: matchedBatch?.name || child.batch || child.batchName || 'Assigned Batch',
        status: CONFIRMED_ENROLLMENT_STATUSES.ENROLLED,
        enrollmentDate: child.joined || ''
      })
    );
  }

  return results;
}
