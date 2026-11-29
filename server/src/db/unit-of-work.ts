import type { PrismaClient } from '@prisma/client';
import type { DbClient } from '../lib/prisma.js';
import { PrismaAuditRepository, type AuditRepository } from '../modules/audit/audit.repository.js';
import { PrismaCenterRepository, type CenterRepository } from '../modules/centers/center.repository.js';
import {
  PrismaSessionRepository,
  PrismaUserRepository,
  type SessionRepository,
  type UserRepository,
} from '../modules/identity/identity.repository.js';
import { PrismaDomainEventRepository, type DomainEventRepository } from '../modules/events/domain-event.repository.js';
import { PrismaEnrolmentRepository, PrismaKidRepository, type EnrolmentRepository, type KidRepository } from '../modules/kids/kid.repository.js';
import { PrismaProgramRepository, type ProgramRepository } from '../modules/programs/program.repository.js';
import { PrismaBatchRepository, type BatchRepository } from '../modules/scheduling/batch.repository.js';
import { PrismaHolidayRepository, type HolidayRepository } from '../modules/scheduling/holiday.repository.js';
import { PrismaSessionRepository as PrismaScheduleSessionRepository, type SessionRepository as ScheduleSessionRepository } from '../modules/scheduling/session.repository.js';

/** Every repository available inside a transaction. */
export interface Repositories {
  audit: AuditRepository;
  centers: CenterRepository;
  programs: ProgramRepository;
  users: UserRepository;
  /** Login sessions (identity). */
  sessions: SessionRepository;
  batches: BatchRepository;
  classSessions: ScheduleSessionRepository;
  holidays: HolidayRepository;
  events: DomainEventRepository;
  kids: KidRepository;
  enrolments: EnrolmentRepository;
}

/**
 * Runs a unit of work atomically. Services depend on this interface with only
 * the repositories they need (interface segregation), e.g.
 * `UnitOfWork<Pick<Repositories, 'centers' | 'audit'>>`.
 */
export interface UnitOfWork<R = Repositories> {
  /** Non-transactional access for reads. */
  readonly repos: R;
  run<T>(work: (repos: R) => Promise<T>): Promise<T>;
}

export function createRepositories(db: DbClient): Repositories {
  return {
    audit: new PrismaAuditRepository(db),
    centers: new PrismaCenterRepository(db),
    programs: new PrismaProgramRepository(db),
    users: new PrismaUserRepository(db),
    sessions: new PrismaSessionRepository(db),
    batches: new PrismaBatchRepository(db),
    classSessions: new PrismaScheduleSessionRepository(db),
    holidays: new PrismaHolidayRepository(db),
    events: new PrismaDomainEventRepository(db),
    kids: new PrismaKidRepository(db),
    enrolments: new PrismaEnrolmentRepository(db),
  };
}

export class PrismaUnitOfWork implements UnitOfWork<Repositories> {
  readonly repos: Repositories;

  constructor(private readonly prisma: PrismaClient) {
    this.repos = createRepositories(prisma);
  }

  run<T>(work: (repos: Repositories) => Promise<T>): Promise<T> {
    return this.prisma.$transaction((tx) => work(createRepositories(tx)));
  }
}
