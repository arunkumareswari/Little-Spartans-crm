import { memoryStore } from './memoryStore';
/**
 * Little Spartans ZenConnect CRM - Unified Journey ID System
 * 
 * Implements a single permanent Unified Journey ID for every child across the entire CRM:
 * Format: LS-[CENTER]-[YEAR]-[SEQUENCE] (e.g. LS-KKN-2026-001)
 * 
 * Rules:
 * 1. Generated automatically on child's first enquiry.
 * 2. Shared across Enquiry, Demo, Enrolment, and Parent Portal.
 * 3. Never regenerated on change of program, batch, center, or enrolment status.
 * 4. When an existing parent returns after weeks/months for the same child, retrieves existing ID.
 * 5. Sibling disambiguation: Different children under same parent receive different IDs.
 * 6. Preserves full historical journey (enquiries, demos, follow-ups, attendance).
 */

export const LOCATION_CODES = {
  'KK NAGAR': 'KKN',
  'ANNA NAGAR': 'ANN',
  'KILPAUK': 'KLP',
  'MAHALINGAPURAM': 'MHL',
  'KOLATHUR': 'KOL',
};

const REGISTRY_STORAGE_KEY = 'little_spartans_unified_journey_registry_v1';
const JOURNEY_ACTIVITY_PREFIX = 'little_spartans_journey_activities_';

/**
 * Returns standardized 3-letter location code
 */
export function getLocationCode(locationName = '') {
  const normalized = String(locationName || '').trim().toUpperCase();
  if (LOCATION_CODES[normalized]) return LOCATION_CODES[normalized];

  const words = normalized.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    if (words[0] === 'KK') return 'KKN';
    return (words[0].slice(0, 2) + words[1].slice(0, 1)).toUpperCase();
  }
  return (normalized.replace(/[^A-Z]/g, '').slice(0, 3) || 'KKN').padEnd(3, 'X');
}

/**
 * Normalizes 10-digit phone number for consistent child/parent lookup
 */
export function normalizePhoneDigits(phone = '') {
  const digits = String(phone || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

/**
 * Normalizes child name for exact & fuzzy matching
 */
export function normalizeChildName(name = '') {
  return String(name || '')
    .toLowerCase()
    .trim()
    .replace(/[.\-_]/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Check if two child names represent the same child
 */
export function isSameChildName(name1 = '', name2 = '') {
  const n1 = normalizeChildName(name1);
  const n2 = normalizeChildName(name2);
  if (!n1 || !n2) return false;
  if (n1 === n2) return true;

  // Check prefix / first name match if initials differ (e.g. "Aarav K" vs "Aarav")
  const parts1 = n1.split(' ');
  const parts2 = n2.split(' ');
  if (parts1[0] && parts2[0] && parts1[0] === parts2[0]) {
    // If one is just first name and another has 1-letter initial
    if (parts1.length === 1 || parts2.length === 1) return true;
    if (parts1[1]?.[0] === parts2[1]?.[0]) return true;
  }

  return false;
}

/**
 * In-memory synchronized registry for atomic sequence generation and instant lookups
 */
class UnifiedIdRegistry {
  constructor() {
    this.childJourneys = new Map(); // key: phone + childName -> journeyRecord
    this.idToJourney = new Map(); // key: LS-KKN-2026-001 -> journeyRecord
    this.centerYearMaxSeq = new Map(); // key: KKN-2026 -> maxSeq number
    this.initFromStorage();
  }

  initFromStorage() {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const raw = memoryStore.getItem(REGISTRY_STORAGE_KEY);
        if (raw) {
          const list = JSON.parse(raw);
          if (Array.isArray(list)) {
            list.forEach(item => this.registerDirect(item, false));
          }
        }
      } catch (err) {
        console.warn('[UnifiedIdRegistry] Error loading registry from storage:', err);
      }
    }
  }

  saveToStorage() {
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        const list = Array.from(this.idToJourney.values());
        memoryStore.setItem(REGISTRY_STORAGE_KEY, JSON.stringify(list));
      } catch (err) {
        console.warn('[UnifiedIdRegistry] Error saving registry to storage:', err);
      }
    }
  }

  registerDirect(journey, persist = true) {
    if (!journey || !journey.unifiedJourneyId) return;
    const id = journey.unifiedJourneyId;
    this.idToJourney.set(id, journey);

    const normPhone = normalizePhoneDigits(journey.parentPhone);
    const normEmail = String(journey.parentEmail || '').toLowerCase().trim();
    const normName = normalizeChildName(journey.childName);

    if (normPhone && normName) {
      this.childJourneys.set(`${normPhone}:::${normName}`, journey);
    }
    if (normEmail && normName) {
      this.childJourneys.set(`${normEmail}:::${normName}`, journey);
    }

    // Update sequence tracker
    const match = /^LS-([A-Z0-9]+)-(\d{4})-(\d+)$/i.exec(id);
    if (match) {
      const cCode = match[1].toUpperCase();
      const yr = match[2];
      const seq = parseInt(match[3], 10);
      const key = `${cCode}-${yr}`;
      const curMax = this.centerYearMaxSeq.get(key) || 0;
      if (!Number.isNaN(seq) && seq > curMax) {
        this.centerYearMaxSeq.set(key, seq);
      }
    }

    if (persist) {
      this.saveToStorage();
    }
  }

  find(parentPhone, parentEmail, childName) {
    const normPhone = normalizePhoneDigits(parentPhone);
    const normEmail = String(parentEmail || '').toLowerCase().trim();
    const normName = normalizeChildName(childName);

    // Direct key lookup
    if (normPhone && normName && this.childJourneys.has(`${normPhone}:::${normName}`)) {
      return this.childJourneys.get(`${normPhone}:::${normName}`);
    }
    if (normEmail && normName && this.childJourneys.has(`${normEmail}:::${normName}`)) {
      return this.childJourneys.get(`${normEmail}:::${normName}`);
    }

    // Fuzzy matching over all records
    for (const j of this.idToJourney.values()) {
      const jPhone = normalizePhoneDigits(j.parentPhone);
      const jEmail = String(j.parentEmail || '').toLowerCase().trim();
      const phoneMatch = Boolean(normPhone && jPhone && (normPhone === jPhone || normPhone.slice(-10) === jPhone.slice(-10)));
      const emailMatch = Boolean(normEmail && jEmail && normEmail === jEmail);

      if ((phoneMatch || emailMatch) && isSameChildName(j.childName, childName)) {
        return j;
      }
    }

    return null;
  }

  getNextSequence(centerCode, year) {
    const key = `${centerCode.toUpperCase()}-${year}`;
    const curMax = this.centerYearMaxSeq.get(key) || 0;
    const next = curMax + 1;
    this.centerYearMaxSeq.set(key, next);
    return next;
  }
}

export const unifiedRegistry = new UnifiedIdRegistry();

/**
 * Scan all existing application data and find if this child has already been registered
 */
export function findExistingChildJourney(data, { parentPhone, parentEmail, childName }) {
  if (!childName) return null;

  // 1. Check registry
  const fromRegistry = unifiedRegistry.find(parentPhone, parentEmail, childName);
  if (fromRegistry) {
    return {
      found: true,
      unifiedJourneyId: fromRegistry.unifiedJourneyId,
      record: fromRegistry,
      source: 'registry'
    };
  }

  const normPhone = normalizePhoneDigits(parentPhone);
  const normEmail = String(parentEmail || '').toLowerCase().trim();

  const isMatch = (entityPhone, entityEmail, entityChildName) => {
    const ePhone = normalizePhoneDigits(entityPhone);
    const eEmail = String(entityEmail || '').toLowerCase().trim();
    const phoneMatch = Boolean(normPhone && ePhone && (normPhone === ePhone || normPhone.slice(-10) === ePhone.slice(-10)));
    const emailMatch = Boolean(normEmail && eEmail && normEmail === eEmail);
    if (!phoneMatch && !emailMatch) return false;
    return isSameChildName(entityChildName, childName);
  };

  // 2. Search in existing Students
  const existingStudent = (data?.students || []).find(s => 
    (s.unifiedJourneyId || (s.id && s.id.startsWith('LS-'))) &&
    isMatch(s.parentPhone, s.parentEmail, s.name)
  );
  if (existingStudent) {
    const id = existingStudent.unifiedJourneyId || existingStudent.id;
    return {
      found: true,
      unifiedJourneyId: id,
      record: existingStudent,
      source: 'students'
    };
  }

  // 3. Search in existing Enquiries
  const existingEnq = (data?.enquiries || []).find(e => 
    (e.unifiedJourneyId || (e.id && e.id.startsWith('LS-'))) &&
    isMatch(e.phone, e.email, e.childName)
  );
  if (existingEnq) {
    const id = existingEnq.unifiedJourneyId || existingEnq.id;
    return {
      found: true,
      unifiedJourneyId: id,
      record: existingEnq,
      source: 'enquiries'
    };
  }

  // 4. Search in existing Demos
  const existingDemo = (data?.demos || []).find(d => 
    (d.unifiedJourneyId || (d.id && d.id.startsWith('LS-'))) &&
    isMatch(d.phone, d.email, d.childName)
  );
  if (existingDemo) {
    const id = existingDemo.unifiedJourneyId || existingDemo.id;
    return {
      found: true,
      unifiedJourneyId: id,
      record: existingDemo,
      source: 'demos'
    };
  }

  return null;
}

/**
 * Generate a brand-new collision-free Unified Journey ID
 * Format: LS-[CENTER]-[YEAR]-[SEQUENCE]
 * Example: LS-KKN-2026-001
 */
export function generateUnifiedJourneyId(data, centerName = 'KK NAGAR', customYear) {
  const centerCode = getLocationCode(centerName);
  const year = customYear || new Date().getFullYear();
  const prefix = `LS-${centerCode}-${year}`;
  const regex = new RegExp(`^LS-${centerCode}-${year}-(\\d+)$`, 'i');

  let maxNum = 0;

  const scanCollection = (items = []) => {
    (items || []).forEach(item => {
      const candidates = [item?.id, item?.unifiedJourneyId, item?.studentId];
      candidates.forEach(cand => {
        if (!cand) return;
        const match = regex.exec(String(cand));
        if (match) {
          const num = parseInt(match[1], 10);
          if (!Number.isNaN(num) && num > maxNum) maxNum = num;
        }
      });
    });
  };

  scanCollection(data?.enquiries);
  scanCollection(data?.demos);
  scanCollection(data?.students);
  (data?.parents || []).forEach(p => {
    (p.linkedStudentIds || []).forEach(lid => {
      const match = regex.exec(String(lid));
      if (match) {
        const num = parseInt(match[1], 10);
        if (!Number.isNaN(num) && num > maxNum) maxNum = num;
      }
    });
  });

  // Also query internal registry max sequence to guarantee atomic safety
  const regKey = `${centerCode}-${year}`;
  const registryMax = unifiedRegistry.centerYearMaxSeq.get(regKey) || 0;
  if (registryMax > maxNum) {
    maxNum = registryMax;
  }

  const nextSeq = maxNum + 1;
  unifiedRegistry.centerYearMaxSeq.set(regKey, nextSeq);

  return `${prefix}-${String(nextSeq).padStart(3, '0')}`;
}

/**
 * Resolves or creates the permanent Unified Journey ID for a child
 */
export function resolveChildUnifiedJourneyId(data, {
  childName,
  parentName,
  parentPhone,
  parentEmail,
  center,
  existingUnifiedId
}) {
  // If an explicit valid Unified Journey ID is already passed in, keep it!
  if (existingUnifiedId && /^LS-[A-Z0-9]+-\d{4}-\d+$/i.test(existingUnifiedId)) {
    unifiedRegistry.registerDirect({
      unifiedJourneyId: existingUnifiedId,
      childName,
      parentName,
      parentPhone,
      parentEmail,
      center: center || 'KK NAGAR',
      registeredAt: new Date().toISOString()
    });
    return {
      unifiedJourneyId: existingUnifiedId,
      isReturning: false,
      existingRecord: null
    };
  }

  // Check if child already exists
  const existing = findExistingChildJourney(data, {
    parentPhone,
    parentEmail,
    childName
  });

  if (existing && existing.found) {
    return {
      unifiedJourneyId: existing.unifiedJourneyId,
      isReturning: true,
      existingRecord: existing.record
    };
  }

  // Generate new Unified Journey ID
  const newId = generateUnifiedJourneyId(data, center);
  unifiedRegistry.registerDirect({
    unifiedJourneyId: newId,
    childName,
    parentName,
    parentPhone,
    parentEmail,
    center: center || 'KK NAGAR',
    registeredAt: new Date().toISOString()
  });

  return {
    unifiedJourneyId: newId,
    isReturning: false,
    existingRecord: null
  };
}

const memoryActivityStore = new Map();

/**
 * Record a discrete milestone or event in the child's journey
 */
export function recordUnifiedJourneyActivity(unifiedJourneyId, activity = {}) {
  if (!unifiedJourneyId) return [];
  try {
    const storageKey = `${JOURNEY_ACTIVITY_PREFIX}${unifiedJourneyId}`;
    let current = [];
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = memoryStore.getItem(storageKey);
      current = raw ? JSON.parse(raw) : [];
    } else {
      current = memoryActivityStore.get(storageKey) || [];
    }

    const newEntry = {
      id: `ACT-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      author: activity.author || 'ZenConnect System',
      ...activity
    };

    const updated = [newEntry, ...current];
    if (typeof window !== 'undefined' && window.localStorage) {
      memoryStore.setItem(storageKey, JSON.stringify(updated));
    } else {
      memoryActivityStore.set(storageKey, updated);
    }
    return updated;
  } catch (e) {
    console.warn('[UnifiedJourney] Failed to record journey activity:', e);
    return [];
  }
}

/**
 * Retrieve all chronological activities for a given Unified Journey ID
 */
export function getUnifiedJourneyActivities(unifiedJourneyId) {
  if (!unifiedJourneyId) return [];
  try {
    const storageKey = `${JOURNEY_ACTIVITY_PREFIX}${unifiedJourneyId}`;
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = memoryStore.getItem(storageKey);
      return raw ? JSON.parse(raw) : [];
    }
    return memoryActivityStore.get(storageKey) || [];
  } catch {
    return [];
  }
}

/**
 * Complete Migration & Backfill Engine:
 * Migrates any legacy records across enquiries, demos, students and parents to Unified IDs.
 */
export function migrateAllRecordsToUnifiedId(stateSnapshot) {
  if (!stateSnapshot) return stateSnapshot;

  const enquiries = [...(stateSnapshot.enquiries || [])];
  const demos = [...(stateSnapshot.demos || [])];
  const students = [...(stateSnapshot.students || [])];
  const parents = [...(stateSnapshot.parents || [])];

  let hasChanged = false;

  // Map to hold resolved child journey IDs and old ID mappings
  const resolvedChildMap = new Map(); // key: phone + childName -> unifiedId
  const oldStudentIdToUnifiedMap = new Map();

  // 1. Process Enrolled Students first
  const migratedStudents = students.map(st => {
    let uId = st.unifiedJourneyId;
    if (!uId && st.id && /^LS-[A-Z0-9]+-\d{4}-\d+$/i.test(st.id)) {
      uId = st.id;
    }
    if (!uId) {
      uId = generateUnifiedJourneyId({ enquiries, demos, students, parents }, st.center || 'KK NAGAR');
      hasChanged = true;
    }

    if (st.id && st.id !== uId) {
      oldStudentIdToUnifiedMap.set(st.id, uId);
    }

    const normPhone = normalizePhoneDigits(st.parentPhone);
    const normName = normalizeChildName(st.name);
    if (normPhone && normName) {
      resolvedChildMap.set(`${normPhone}:::${normName}`, uId);
    }

    unifiedRegistry.registerDirect({
      unifiedJourneyId: uId,
      childName: st.name,
      parentName: st.parentName,
      parentPhone: st.parentPhone,
      parentEmail: st.parentEmail,
      center: st.center || 'KK NAGAR',
      registeredAt: st.createdAt || st.joinDate || '2026-01-01'
    }, false);

    return {
      ...st,
      id: uId,
      unifiedJourneyId: uId
    };
  });

  // 2. Process Enquiries
  const migratedEnquiries = enquiries.map(enq => {
    let uId = enq.unifiedJourneyId;
    const normPhone = normalizePhoneDigits(enq.phone);
    const normName = normalizeChildName(enq.childName);

    if (!uId && normPhone && normName && resolvedChildMap.has(`${normPhone}:::${normName}`)) {
      uId = resolvedChildMap.get(`${normPhone}:::${normName}`);
    } else if (!uId && enq.id && /^LS-[A-Z0-9]+-\d{4}-\d+$/i.test(enq.id)) {
      uId = enq.id;
    } else if (!uId) {
      uId = generateUnifiedJourneyId({ enquiries: migratedStudents, demos, students: migratedStudents, parents }, enq.center || 'KK NAGAR');
      hasChanged = true;
    }

    if (normPhone && normName) {
      resolvedChildMap.set(`${normPhone}:::${normName}`, uId);
    }

    unifiedRegistry.registerDirect({
      unifiedJourneyId: uId,
      childName: enq.childName,
      parentName: enq.parentName,
      parentPhone: enq.phone,
      parentEmail: enq.email,
      center: enq.center || 'KK NAGAR',
      registeredAt: enq.createdAt || enq.enquiryDate || '2026-01-01'
    }, false);

    return {
      ...enq,
      id: uId,
      unifiedJourneyId: uId
    };
  });

  // 3. Process Demos
  const migratedDemos = demos.map(demo => {
    let uId = demo.unifiedJourneyId;
    const normPhone = normalizePhoneDigits(demo.phone);
    const normName = normalizeChildName(demo.childName);

    if (!uId && normPhone && normName && resolvedChildMap.has(`${normPhone}:::${normName}`)) {
      uId = resolvedChildMap.get(`${normPhone}:::${normName}`);
    } else if (!uId && demo.enquiryId && /^LS-[A-Z0-9]+-\d{4}-\d+$/i.test(demo.enquiryId)) {
      uId = demo.enquiryId;
    } else if (!uId && demo.id && /^LS-[A-Z0-9]+-\d{4}-\d+$/i.test(demo.id)) {
      uId = demo.id;
    } else if (!uId) {
      uId = generateUnifiedJourneyId({ enquiries: migratedEnquiries, demos, students: migratedStudents, parents }, demo.location || 'KK NAGAR');
      hasChanged = true;
    }

    return {
      ...demo,
      id: uId,
      unifiedJourneyId: uId,
      enquiryId: uId
    };
  });

  // 4. Update Parent records so linked children point to the unified IDs
  const migratedParents = parents.map(p => {
    const pPhone = normalizePhoneDigits(p.phone);
    const pEmail = String(p.email || '').toLowerCase().trim();

    const linkedStudentIds = [];
    migratedStudents.forEach(st => {
      const stPhone = normalizePhoneDigits(st.parentPhone);
      const stEmail = String(st.parentEmail || '').toLowerCase().trim();
      if ((pPhone && stPhone && pPhone === stPhone) || (pEmail && stEmail && pEmail === stEmail)) {
        linkedStudentIds.push(st.id);
      }
    });

    const replacedExistingLinked = (p.linkedStudentIds || []).map(sid => oldStudentIdToUnifiedMap.get(sid) || sid);

    return {
      ...p,
      linkedStudentIds: Array.from(new Set([...replacedExistingLinked, ...linkedStudentIds]))
    };
  });

  // 5. Update childJourneys so journeys are indexed by Unified Journey IDs and student IDs
  const existingJourneys = stateSnapshot.childJourneys || {};
  const migratedJourneys = { ...existingJourneys };
  Object.entries(existingJourneys).forEach(([k, j]) => {
    if (oldStudentIdToUnifiedMap.has(k)) {
      const newId = oldStudentIdToUnifiedMap.get(k);
      migratedJourneys[newId] = {
        ...j,
        childId: newId,
        unifiedJourneyId: newId
      };
    }
    if (j && j.name) {
      const matchSt = migratedStudents.find(st => isSameChildName(st.name, j.name));
      if (matchSt) {
        migratedJourneys[matchSt.id] = {
          ...j,
          childId: matchSt.id,
          unifiedJourneyId: matchSt.unifiedJourneyId || matchSt.id
        };
      }
    }
  });

  unifiedRegistry.saveToStorage();

  return {
    ...stateSnapshot,
    enquiries: migratedEnquiries,
    demos: migratedDemos,
    students: migratedStudents,
    parents: migratedParents,
    childJourneys: migratedJourneys
  };
}
