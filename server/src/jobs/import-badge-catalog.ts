/**
 * Loads the sample badge and milestone catalogue from the frontend file into a DEVELOPMENT database.
 * Badges go to the program of the same name (programs the client has not created are skipped). Safe to run again.
 *   npm run job:badge-catalog -- ../src/services/childDevelopmentService.js
 */
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

interface CatalogBadge { name: string; category: string; description?: string; rubricCriteria?: string; ageGroup?: string; iconType?: string; badgeColor?: string; whatChildDid?: string[] }
interface CatalogMilestone { title: string; category: string; program: string; description?: string; defaultAge?: string; iconType?: string }

const file = process.argv[2];
if (!file) throw new Error('Give the path of the frontend catalogue file.');
const catalog = (await import(pathToFileURL(path.resolve(file)).href)) as { PROGRAM_BADGE_CATALOG: Record<string, CatalogBadge[]>; MILESTONE_CATALOG: CatalogMilestone[] };
const prisma = new PrismaClient();

let badges = 0;
let milestones = 0;
for (const [programName, list] of Object.entries(catalog.PROGRAM_BADGE_CATALOG)) {
  const program = await prisma.program.findUnique({ where: { name: programName } });
  if (!program) { console.log(`skip badges of "${programName}": no such program`); continue; }
  for (const [i, b] of list.entries()) {
    const data = { category: b.category, description: b.description ?? null, rubricCriteria: b.rubricCriteria ?? null, ageGroup: b.ageGroup ?? null, iconType: b.iconType ?? 'star', color: b.badgeColor ?? null, demonstrates: b.whatChildDid ?? [], sequence: i + 1 };
    await prisma.badge.upsert({ where: { programId_name: { programId: program.id, name: b.name } }, create: { programId: program.id, name: b.name, ...data }, update: data });
    badges += 1;
  }
}
for (const m of catalog.MILESTONE_CATALOG) {
  const program = m.program === 'All Programs' ? null : await prisma.program.findUnique({ where: { name: m.program } });
  if (m.program !== 'All Programs' && !program) { console.log(`skip milestone "${m.title}": no program "${m.program}"`); continue; }
  const programId = program?.id ?? null;
  const data = { category: m.category, description: m.description ?? null, ageGroup: m.defaultAge ?? null, iconType: m.iconType ?? 'star' };
  const existing = await prisma.milestone.findFirst({ where: { programId, title: m.title } });
  if (existing) await prisma.milestone.update({ where: { id: existing.id }, data }); else await prisma.milestone.create({ data: { programId, title: m.title, ...data } });
  milestones += 1;
}
console.log(`imported ${badges} badges and ${milestones} milestones`);
await prisma.$disconnect();
