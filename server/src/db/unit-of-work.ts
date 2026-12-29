import type { PrismaClient } from '@prisma/client';
import { PrismaCompensationSlotRepository, type CompensationSlotRepository } from '../modules/compensation/compensation-slot.repository.js';
import { PrismaSettingsRepository, type SettingsRepository } from '../modules/settings/settings.repository.js';
import { PrismaWhatsappRepository, type WhatsappRepository } from '../modules/whatsapp/whatsapp.repository.js';
import { PrismaWhatsappCampaignRepository, type WhatsappCampaignRepository } from '../modules/whatsapp/whatsapp-campaign.repository.js';
import { PrismaWhatsappAutomationRepository, type WhatsappAutomationRepository } from '../modules/whatsapp/whatsapp-automation.repository.js';
import { PrismaClassPlanRepository, type ClassPlanRepository } from '../modules/scheduling/class-plan.repository.js';
import type { DbClient } from '../lib/prisma.js';
import { runIdempotent, type IdempotencyRequest } from './idempotency.js';
import { PrismaClassMoveRepository } from '../modules/compensation/class-move.repository.js';
import { PrismaRowLockRepository, type RowLockRepository } from './row-locks.js';
import { PrismaReportsRepository, type ReportsRepository } from '../modules/reports/reports.repository.js';
import { PrismaAuditReadRepository, PrismaAuditRepository, type AuditReadRepository, type AuditRepository } from '../modules/audit/audit.repository.js';
import { PrismaCenterRepository, type CenterRepository } from '../modules/centers/center.repository.js';
import { PrismaPlanRepository, type PlanRepository } from '../modules/plans/plan.repository.js';
import { PrismaOfferRepository, type OfferRepository } from '../modules/offers/offer.repository.js';
import { PrismaPaymentRepository, type PaymentRepository } from '../modules/payments/payment.repository.js';
import {
  PrismaSessionRepository,
  PrismaUserRepository,
  type SessionRepository,
  type UserRepository,
} from '../modules/identity/identity.repository.js';
import { PrismaAssignmentRepository, type AssignmentRepository } from '../modules/assignments/assignment.repository.js';
import { PrismaCoachRepository, type CoachRepository } from '../modules/coaches/coach.repository.js';
import { PrismaCompensationRepository, type CompensationRepository } from '../modules/compensation/compensation.repository.js';
import { PrismaCoachAttendanceRepository, type CoachAttendanceRepository } from '../modules/coach-attendance/coach-attendance.repository.js';
import { PrismaObservationRepository, type ObservationRepository } from '../modules/observations/observation.repository.js';
import { PrismaFamilyRepository, type FamilyRepository } from '../modules/family/family.repository.js';
import { PrismaAchievementRepository, type AchievementRepository } from '../modules/achievements/achievement.repository.js';
import { PrismaEvaluationRepository, type EvaluationRepository } from '../modules/evaluations/evaluation.repository.js';
import { PrismaCoachRatingRepository, type CoachRatingRepository } from '../modules/coach-ratings/coach-rating.repository.js';
import { PrismaCoachIssueRepository, type CoachIssueRepository } from '../modules/coach-issues/coach-issue.repository.js';
import { PrismaLeaveRepository, type LeaveRepository } from '../modules/leave/leave.repository.js';
import { PrismaAttendanceRepository, type AttendanceRepository } from '../modules/attendance/attendance.repository.js';
import { PrismaEquipmentRepository, type EquipmentRepository } from '../modules/equipment/equipment.repository.js';
import { PrismaDomainEventRepository, type DomainEventRepository } from '../modules/events/domain-event.repository.js';
import { PrismaEnrolmentRepository, PrismaKidRepository, type EnrolmentRepository, type KidRepository } from '../modules/kids/kid.repository.js';
import { PrismaDemoRepository, type DemoRepository } from '../modules/leads/demo.repository.js';
import { PrismaLeadRepository, type LeadRepository } from '../modules/leads/lead.repository.js';
import { PrismaProgramRepository, type ProgramRepository } from '../modules/programs/program.repository.js';
import { PrismaBatchRepository, type BatchRepository } from '../modules/scheduling/batch.repository.js';
import { PrismaHolidayRepository, type HolidayRepository } from '../modules/scheduling/holiday.repository.js';
import { PrismaSessionRepository as PrismaScheduleSessionRepository, type SessionRepository as ScheduleSessionRepository } from '../modules/scheduling/session.repository.js';

/** Every repository available inside a transaction. */
export interface Repositories {
  locks: RowLockRepository;
  audit: AuditRepository;
  auditLog: AuditReadRepository;
  centers: CenterRepository;
  plans: PlanRepository;
  offers: OfferRepository;
  payments: PaymentRepository;
  programs: ProgramRepository;
  users: UserRepository;
  /** Login sessions (identity). */
  sessions: SessionRepository;
  batches: BatchRepository;
  classSessions: ScheduleSessionRepository;
  classPlan: ClassPlanRepository;
  compensationSlots: CompensationSlotRepository;
  settings: SettingsRepository;
  reports: ReportsRepository;
  holidays: HolidayRepository;
  events: DomainEventRepository;
  kids: KidRepository;
  enrolments: EnrolmentRepository;
  leads: LeadRepository;
  demos: DemoRepository;
  coaches: CoachRepository;
  assignments: AssignmentRepository;
  equipment: EquipmentRepository;
  attendance: AttendanceRepository;
  leaves: LeaveRepository;
  coachRatings: CoachRatingRepository;
  coachIssues: CoachIssueRepository;
  evaluations: EvaluationRepository;
  achievements: AchievementRepository;
  observations: ObservationRepository;
  family: FamilyRepository;
  coachAttendance: CoachAttendanceRepository;
  compensation: CompensationRepository;
  classMoves: PrismaClassMoveRepository;
  whatsapp: WhatsappRepository;
  whatsappCampaigns: WhatsappCampaignRepository;
  whatsappAutomations: WhatsappAutomationRepository;
}

/**
 * Runs a unit of work atomically. Services depend on this interface with only
 * the repositories they need (interface segregation), e.g.
 * `UnitOfWork<Pick<Repositories, 'centers' | 'audit'>>`.
 */
export interface UnitOfWork<R = Repositories> {
  /** Non-transactional access for reads. */
  readonly repos: R;
  /**
   * Runs `work` in one transaction. With `idempotency` (F-11), the key is claimed and the result stored in that
   * same transaction; a repeat of the request returns the stored result without running `work` again.
   */
  run<T>(work: (repos: R) => Promise<T>, idempotency?: IdempotencyRequest): Promise<T>;
}

export function createRepositories(db: DbClient): Repositories {
  return {
    locks: new PrismaRowLockRepository(db),
    audit: new PrismaAuditRepository(db),
    auditLog: new PrismaAuditReadRepository(db),
    centers: new PrismaCenterRepository(db),
    plans: new PrismaPlanRepository(db),
    offers: new PrismaOfferRepository(db),
    payments: new PrismaPaymentRepository(db),
    programs: new PrismaProgramRepository(db),
    users: new PrismaUserRepository(db),
    sessions: new PrismaSessionRepository(db),
    batches: new PrismaBatchRepository(db),
    classSessions: new PrismaScheduleSessionRepository(db),
    classPlan: new PrismaClassPlanRepository(db),
    compensationSlots: new PrismaCompensationSlotRepository(db),
    settings: new PrismaSettingsRepository(db),
    reports: new PrismaReportsRepository(db),
    holidays: new PrismaHolidayRepository(db),
    events: new PrismaDomainEventRepository(db),
    kids: new PrismaKidRepository(db),
    enrolments: new PrismaEnrolmentRepository(db),
    leads: new PrismaLeadRepository(db),
    demos: new PrismaDemoRepository(db),
    coaches: new PrismaCoachRepository(db),
    assignments: new PrismaAssignmentRepository(db),
    equipment: new PrismaEquipmentRepository(db),
    attendance: new PrismaAttendanceRepository(db),
    leaves: new PrismaLeaveRepository(db),
    coachRatings: new PrismaCoachRatingRepository(db),
    coachIssues: new PrismaCoachIssueRepository(db),
    evaluations: new PrismaEvaluationRepository(db),
    achievements: new PrismaAchievementRepository(db),
    observations: new PrismaObservationRepository(db),
    family: new PrismaFamilyRepository(db),
    coachAttendance: new PrismaCoachAttendanceRepository(db),
    compensation: new PrismaCompensationRepository(db),
    classMoves: new PrismaClassMoveRepository(db),
    whatsapp: new PrismaWhatsappRepository(db),
    whatsappCampaigns: new PrismaWhatsappCampaignRepository(db),
    whatsappAutomations: new PrismaWhatsappAutomationRepository(db),
  };
}

export class PrismaUnitOfWork implements UnitOfWork<Repositories> {
  readonly repos: Repositories;

  constructor(private readonly prisma: PrismaClient) {
    this.repos = createRepositories(prisma);
  }

  run<T>(work: (repos: Repositories) => Promise<T>, idempotency?: IdempotencyRequest): Promise<T> {
    return this.prisma.$transaction((tx) =>
      idempotency ? runIdempotent(tx, idempotency, () => work(createRepositories(tx))) : work(createRepositories(tx)));
  }
}
