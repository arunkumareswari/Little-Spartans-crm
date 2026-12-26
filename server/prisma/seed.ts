/**
 * Idempotent seed: role permissions, real centres and programs, and (optionally)
 * the first admin user from SEED_ADMIN_* environment variables.
 * No credentials are hard-coded. Run: `npm run db:seed`.
 */
import { PrismaClient, type ProgramFamily, type VenueType } from '@prisma/client';
import { Argon2PasswordHasher, PASSWORD_POLICY } from '../src/lib/password-hasher.js';
import { DEFAULT_ROLE_PERMISSIONS, ROLES } from '../src/core/permissions.js';

const prisma = new PrismaClient();

// Source: littlespartans.co.in/contact-us (Nov 2026). Admin can edit these in the app.
const CENTERS: { name: string; address: string; venueType: VenueType }[] = [
  { name: 'KK Nagar', address: '#1063, First Floor, Munusamy Salai, K.K. Nagar, Chennai 600078', venueType: 'INDOOR' },
  { name: 'Kilpauk', address: 'Edit Hybrid Fitness, 2nd floor, 474, Kilpauk Garden Road, Kilpauk, Chennai 600010', venueType: 'INDOOR' },
  { name: 'Anna Nagar', address: 'Little Peepal Montessori, 204, 14th Main Rd, AL Block, Anna Nagar, Chennai 600040', venueType: 'INDOOR' },
  { name: 'Mahalingapuram', address: '2nd floor, Emelem Complex, 1/1, Mahalingapuram Main Rd, Nungambakkam, Chennai 600034', venueType: 'INDOOR' },
  { name: 'Kolathur', address: 'The Turf Tales, 1a, 5th St, Bhavani Nagar, Teachers Colony, Kolathur, Chennai 600099', venueType: 'OUTDOOR' },
];

// Multi-Sports age bands from the website. Flippers/Yogis/Art of Falling use the academy-wide
// 1.5–10 yr range until the client confirms their exact bands (admin can edit).
const PROGRAMS: { name: string; family: ProgramFamily; minAgeMonths: number; maxAgeMonths: number; descriptionMd: string }[] = [
  { name: 'Multi-Sports Graspers', family: 'MULTI_SPORTS', minAgeMonths: 18, maxAgeMonths: 30, descriptionMd: 'Exploring sports through play: a fun-filled introduction to sports.' },
  { name: 'Multi-Sports Movers', family: 'MULTI_SPORTS', minAgeMonths: 30, maxAgeMonths: 42, descriptionMd: 'Building athletic foundation through sports and football for energetic preschoolers.' },
  { name: 'Multi-Sports Gamers', family: 'MULTI_SPORTS', minAgeMonths: 42, maxAgeMonths: 60, descriptionMd: 'Developing skills, coordination and love for sports and football.' },
  { name: 'Multi-Sports Teamers', family: 'MULTI_SPORTS', minAgeMonths: 60, maxAgeMonths: 84, descriptionMd: 'Enhancing versatile sports skills and fostering teamwork in youngsters.' },
  { name: 'Multi-Sports Players', family: 'MULTI_SPORTS', minAgeMonths: 84, maxAgeMonths: 108, descriptionMd: 'Mastering techniques and exploring sports passion and potential.' },
  { name: 'Little Flippers (Gymnastics)', family: 'GYMNASTICS', minAgeMonths: 18, maxAgeMonths: 120, descriptionMd: 'Gymnastics program. Age band to be confirmed by the academy.' },
  { name: 'Little Yogis (Yoga)', family: 'YOGA', minAgeMonths: 18, maxAgeMonths: 120, descriptionMd: 'Yoga for focus, fitness and calm. Age band to be confirmed by the academy.' },
  { name: 'The Art of Falling (Judo)', family: 'JUDO', minAgeMonths: 18, maxAgeMonths: 120, descriptionMd: 'Judo fundamentals and safe falling. Age band to be confirmed by the academy.' },
];

async function seedPermissions(): Promise<void> {
  await prisma.$transaction(async (tx) => {
    for (const role of ROLES) {
      await tx.rolePermission.deleteMany({ where: { role } });
      await tx.rolePermission.createMany({
        data: DEFAULT_ROLE_PERMISSIONS[role].map((permission) => ({ role, permission })),
      });
    }
  });
  console.log(`✓ role permissions (${ROLES.length} roles)`);
}

async function seedMasterData(): Promise<void> {
  for (const c of CENTERS) {
    await prisma.center.upsert({ where: { name: c.name }, update: {}, create: c });
  }
  for (const p of PROGRAMS) {
    await prisma.program.upsert({ where: { name: p.name }, update: {}, create: p });
  }
  console.log(`✓ ${CENTERS.length} centres, ${PROGRAMS.length} programs`);
}

/** The rate card. Created once; later edits by the Admin are never overwritten by a deploy. */
const PLANS = [
  { name: 'Monthly Plan', priceInr: 3000, durationMonths: 1, paidWeeks: 4, extraWeeks: 0, compensationAllowed: false, registrationFeeInr: 1000, reportCardFeeInr: 1000, breakFeeInr: null, jerseyIncluded: false, batchCertificate: false, eventsDiscountPct: 0, freeClassFreeze: false, paymentWindowMonths: [], sortOrder: 1 },
  { name: 'Quarterly Plan', priceInr: 7500, durationMonths: 3, paidWeeks: 12, extraWeeks: 1, compensationAllowed: true, registrationFeeInr: 1000, reportCardFeeInr: 1000, breakFeeInr: 750, jerseyIncluded: false, batchCertificate: true, eventsDiscountPct: 0, freeClassFreeze: false, paymentWindowMonths: [], sortOrder: 2 },
  { name: 'Half-Yearly Plan', priceInr: 13500, durationMonths: 7, paidWeeks: 24, extraWeeks: 4, compensationAllowed: true, registrationFeeInr: 500, reportCardFeeInr: 1000, breakFeeInr: 500, jerseyIncluded: false, batchCertificate: true, eventsDiscountPct: 10, freeClassFreeze: false, paymentWindowMonths: [10], sortOrder: 3 },
  { name: 'Annual Plan', priceInr: 18000, durationMonths: 10, paidWeeks: 36, extraWeeks: 4, compensationAllowed: true, registrationFeeInr: 500, reportCardFeeInr: 0, breakFeeInr: 0, jerseyIncluded: true, batchCertificate: true, eventsDiscountPct: 15, freeClassFreeze: true, paymentWindowMonths: [7], sortOrder: 4 },
];

async function seedPlans(): Promise<void> {
  for (const p of PLANS) await prisma.membershipPlan.upsert({ where: { name: p.name }, update: {}, create: p });
  console.log(`✓ ${PLANS.length} membership plans`);
}

async function seedAdmin(): Promise<void> {
  const email = process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_ADMIN_PASSWORD;
  const fullName = process.env.SEED_ADMIN_NAME?.trim() || 'Academy Admin';
  if (!email || !password) {
    console.log('• SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set: skipping admin user');
    return;
  }
  if (password.length < PASSWORD_POLICY.minLength) {
    throw new Error(`SEED_ADMIN_PASSWORD must be at least ${PASSWORD_POLICY.minLength} characters`);
  }
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`• admin ${email} already exists: not changed`);
    return;
  }
  const passwordHash = await new Argon2PasswordHasher().hash(password);
  await prisma.user.create({
    data: { email, fullName, passwordHash, status: 'ACTIVE', roles: { create: [{ role: 'ADMIN' }] } },
  });
  console.log(`✓ admin user ${email}`);
}

/**
 * `--update` is what every later deploy runs: new permissions reach the roles, and the rate card is created if there
 * is none yet. Centres and programs are left alone, so one the Admin renamed or removed does not come back.
 */
async function main(): Promise<void> {
  await seedPermissions();
  if (process.argv.includes('--update')) {
    if ((await prisma.membershipPlan.count()) === 0) await seedPlans();
    return;
  }
  await seedMasterData();
  await seedPlans();
  await seedAdmin();
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
