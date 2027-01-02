import type { PrismaClient } from '@prisma/client';
import { CompensationSlotService } from './modules/compensation/compensation-slot.service.js';
import { SettingsService } from './modules/settings/settings.service.js';
import { WhatsappService } from './modules/whatsapp/whatsapp.service.js';
import { WhatsappCampaignService } from './modules/whatsapp/whatsapp-campaign.service.js';
import { WhatsappAutomationService } from './modules/whatsapp/whatsapp-automation.service.js';
import { GraphWhatsappCloudApi, type WhatsappCloudApi } from './integrations/whatsapp-cloud.js';
import { ReportsService } from './modules/reports/reports.service.js';
import { ClassPlanService } from './modules/scheduling/class-plan.service.js';
import type { AppConfig } from './config/env.js';
import { systemClock, type Clock } from './core/context.js';
import { PrismaUnitOfWork } from './db/unit-of-work.js';
import type { Notifier } from './integrations/notifier.js';
import { OpenStreetMapPlaceLookup, type PlaceLookup } from './integrations/place-lookup.js';
import { AesGcmFieldCipher } from './lib/field-crypto.js';
import { Argon2PasswordHasher, type PasswordHasher } from './lib/password-hasher.js';
import { TokenHasher } from './lib/token-hasher.js';
import { PrismaAuditRepository } from './modules/audit/audit.repository.js';
import { CenterService } from './modules/centers/center.service.js';
import { PlanService } from './modules/plans/plan.service.js';
import { OfferService } from './modules/offers/offer.service.js';
import { PaymentService } from './modules/payments/payment.service.js';
import type { HealthCheck } from './modules/health/health.routes.js';
import { AccessGatePolicy } from './modules/identity/access-gate.policy.js';
import { AccountService } from './modules/identity/account.service.js';
import { AuthService } from './modules/identity/auth.service.js';
import {
  CachedPermissionRepository,
  PrismaAuthTokenRepository,
  PrismaPermissionRepository,
  PrismaSessionRepository,
  PrismaUserRepository,
} from './modules/identity/identity.repository.js';
import { LoginGuard } from './modules/identity/login-guard.js';
import { MfaService } from './modules/identity/mfa.service.js';
import { OtpLoginService } from './modules/identity/otp-login.service.js';
import { SessionIssuer } from './modules/identity/session-issuer.js';
import { UserAdminService } from './modules/identity/user-admin.service.js';
import { PrismaLegalRepository } from './modules/legal/legal.repository.js';
import { LegalService } from './modules/legal/legal.service.js';
import { AssignmentService, type CoachLeaveChecker } from './modules/assignments/assignment.service.js';
import { CompensationService } from './modules/compensation/compensation.service.js';
import { LocalFileStore, type FileStore } from './integrations/file-store.js';
import { CoachAttendanceService } from './modules/coach-attendance/coach-attendance.service.js';
import { CoachRatingService } from './modules/coach-ratings/coach-rating.service.js';
import { CoachIssueService } from './modules/coach-issues/coach-issue.service.js';
import { ObservationService } from './modules/observations/observation.service.js';
import { FamilyService } from './modules/family/family.service.js';
import { AchievementService } from './modules/achievements/achievement.service.js';
import { EvaluationService } from './modules/evaluations/evaluation.service.js';
import { LeaveService } from './modules/leave/leave.service.js';
import { PrismaLeaveRepository } from './modules/leave/leave.repository.js';
import { AttendanceService } from './modules/attendance/attendance.service.js';
import { ClassMoveService } from './modules/compensation/class-move.service.js';
import { PrismaClassMoveRepository } from './modules/compensation/class-move.repository.js';
import { PrismaAttendanceRepository } from './modules/attendance/attendance.repository.js';
import { EquipmentService } from './modules/equipment/equipment.service.js';
import { PrismaAssignmentRepository } from './modules/assignments/assignment.repository.js';
import { CoachSensitiveService } from './modules/coaches/coach-sensitive.service.js';
import { CoachService } from './modules/coaches/coach.service.js';
import { LeadAgeingService } from './modules/leads/lead-ageing.service.js';
import { DemoService } from './modules/leads/demo.service.js';
import { LeadService } from './modules/leads/lead.service.js';
import { PushService, type SendPush } from './modules/push/push.service.js';
import { ProgramService } from './modules/programs/program.service.js';
import { EnrolmentService } from './modules/kids/enrolment.service.js';
import { KidQueryService } from './modules/kids/kid-query.service.js';
import { KidService } from './modules/kids/kid.service.js';
import { BatchService } from './modules/scheduling/batch.service.js';
import { HolidayService } from './modules/scheduling/holiday.service.js';
import { CompositeDependencies, NoDependencies, type SessionDependencies } from './modules/scheduling/session-dependencies.js';
import { SessionGenerator } from './modules/scheduling/session-generator.js';
import { SessionService } from './modules/scheduling/session.service.js';

export interface Container {
  pushService: PushService;
  authService: AuthService;
  otpLoginService: OtpLoginService;
  mfaService: MfaService;
  accountService: AccountService;
  userAdminService: UserAdminService;
  legalService: LegalService;
  centerService: CenterService;
  planService: PlanService;
  offerService: OfferService;
  paymentService: PaymentService;
  programService: ProgramService;
  batchService: BatchService;
  holidayService: HolidayService;
  sessionService: SessionService;
  classPlanService: ClassPlanService;
  compensationSlotService: CompensationSlotService;
  settingsService: SettingsService;
  whatsappService: WhatsappService;
  whatsappCampaignService: WhatsappCampaignService;
  whatsappAutomationService: WhatsappAutomationService;
  reportsService: ReportsService;
  kidQueryService: KidQueryService;
  kidService: KidService;
  enrolmentService: EnrolmentService;
  leadService: LeadService;
  demoService: DemoService;
  leadAgeingService: LeadAgeingService;
  coachService: CoachService;
  assignmentService: AssignmentService;
  equipmentService: EquipmentService;
  attendanceService: AttendanceService;
  leaveService: LeaveService;
  coachRatingService: CoachRatingService;
  coachIssueService: CoachIssueService;
  evaluationService: EvaluationService;
  achievementService: AchievementService;
  observationService: ObservationService;
  familyService: FamilyService;
  coachAttendanceService: CoachAttendanceService;
  compensationService: CompensationService;
  classMoveService: ClassMoveService;
  coachSensitiveService: CoachSensitiveService;
  health: HealthCheck;
}

export interface ContainerOverrides {
  clock?: Clock;
  hasher?: PasswordHasher;
  /** Later modules (demos, rosters, assignments) register what depends on a session. */
  sessionDependencies?: SessionDependencies;
  /** BR-24: the leave module registers itself here when it exists. */
  coachLeave?: CoachLeaveChecker;
  /** Where uploaded files go. Defaults to the UPLOAD_DIR folder. */
  fileStore?: FileStore;
  /** Meta's WhatsApp Cloud API. Tests pass the memory fake. */
  whatsappCloud?: WhatsappCloudApi;
  /** Sends a Web Push notification. Tests pass their own. */
  sendPush?: SendPush;
  /** Area name of a coach's position. Tests pass one that stays offline. */
  placeLookup?: PlaceLookup;
}

/**
 * Composition root: the ONLY place that knows concrete implementations.
 * Everything else depends on interfaces passed in through constructors.
 */
export function createContainer(config: AppConfig, prisma: PrismaClient, notifier: Notifier, overrides: ContainerOverrides = {}): Container {
  const clock = overrides.clock ?? systemClock;
  const hasher = overrides.hasher ?? new Argon2PasswordHasher();
  const tokenHasher = new TokenHasher(config.authSecret);
  const cipher = new AesGcmFieldCipher(config.fieldEncryptionKey);
  const uow = new PrismaUnitOfWork(prisma);
  const whatsappService = new WhatsappService(uow, overrides.whatsappCloud ?? new GraphWhatsappCloudApi(config.whatsappGraphVersion), cipher, clock, config.appBaseUrl, overrides.fileStore ?? new LocalFileStore(config.uploadDir));

  const pushService = new PushService({ prisma, cipher, clock, appBaseUrl: config.appBaseUrl, send: overrides.sendPush });
  whatsappService.onInbound = (phone, body) => pushService.newMessage(phone, body);

  const users = new PrismaUserRepository(prisma);
  const sessions = new PrismaSessionRepository(prisma);
  const tokens = new PrismaAuthTokenRepository(prisma);
  const audit = new PrismaAuditRepository(prisma);
  const legal = new PrismaLegalRepository(prisma);
  const permissions = new CachedPermissionRepository(new PrismaPermissionRepository(prisma));

  const guard = new LoginGuard({ users, audit, clock });
  const issuer = new SessionIssuer({ sessions, users, audit, clock }, { staff: config.sessionTtlHours, parent: config.parentSessionTtlHours });
  const gates = new AccessGatePolicy(legal, config.mfaRequiredRoles);
  const accountService = new AccountService({ users, tokens, sessions, audit, hasher, tokenHasher, notifier, clock, appBaseUrl: config.appBaseUrl, passwordMinLength: config.passwordMinLength });

  const enrolmentService = new EnrolmentService({ uow, cipher, clock });
  const coachLeave = overrides.coachLeave ?? new PrismaLeaveRepository(prisma);
  const assignmentService = new AssignmentService({ uow, clock, leave: coachLeave });

  const sessionDependencies = new CompositeDependencies([overrides.sessionDependencies ?? new NoDependencies(), new PrismaAssignmentRepository(prisma), new PrismaAttendanceRepository(prisma), new PrismaClassMoveRepository(prisma)]);
  const sessionService = new SessionService({ uow, clock, enrolments: enrolmentService, moves: assignmentService, dependencies: sessionDependencies });
  return {
    authService: new AuthService({ users, sessions, tokens, permissions, audit, hasher, tokenHasher, cipher, guard, issuer, gates, clock }),
    otpLoginService: new OtpLoginService({ users, tokens, audit, tokenHasher, notifier, guard, issuer, clock }),
    mfaService: new MfaService({ users, audit, cipher, clock }),
    accountService,
    userAdminService: new UserAdminService({ uow, accounts: accountService, clock }),
    legalService: new LegalService({ legal, audit, gates, clock, settings: uow.repos.settings }),
    centerService: new CenterService(uow, clock),
    planService: new PlanService(uow, clock),
    offerService: new OfferService(uow, clock),
    paymentService: new PaymentService(uow, clock, overrides.fileStore ?? new LocalFileStore(config.uploadDir)),
    programService: new ProgramService(uow, clock),
    batchService: new BatchService({ uow, generator: new SessionGenerator(clock, coachLeave), leave: coachLeave, dependencies: sessionDependencies, clock, enrolments: enrolmentService }),
    holidayService: new HolidayService({ uow, clock, enrolments: enrolmentService, sessions: sessionService }),
    classPlanService: new ClassPlanService({ uow, clock }),
    compensationSlotService: new CompensationSlotService({ uow, clock }),
    settingsService: new SettingsService(uow),
    pushService,
    whatsappService,
    whatsappCampaignService: new WhatsappCampaignService(uow, whatsappService, clock),
    whatsappAutomationService: new WhatsappAutomationService(uow, clock),
    reportsService: new ReportsService(uow, clock),
    sessionService,
    kidQueryService: new KidQueryService({ uow, clock }),
    kidService: new KidService({ uow, cipher, clock, accounts: accountService }),
    enrolmentService,
    leadService: new LeadService(uow, clock),
    demoService: new DemoService(uow, clock),
    leadAgeingService: new LeadAgeingService(uow, clock),
    coachService: new CoachService({ uow, accounts: accountService, clock, files: overrides.fileStore ?? new LocalFileStore(config.uploadDir) }),
    assignmentService,
    equipmentService: new EquipmentService({ uow, clock }),
    attendanceService: new AttendanceService({ uow, clock }),
    leaveService: new LeaveService({ uow, clock }),
    coachRatingService: new CoachRatingService({ uow, clock }),
    coachIssueService: new CoachIssueService({ uow, clock }),
    evaluationService: new EvaluationService({ uow, clock }),
    achievementService: new AchievementService({ uow, clock }),
    observationService: new ObservationService({ uow, clock }),
    familyService: new FamilyService({ uow }),
    coachAttendanceService: new CoachAttendanceService({ uow, clock, files: overrides.fileStore ?? new LocalFileStore(config.uploadDir), places: overrides.placeLookup ?? new OpenStreetMapPlaceLookup() }),
    classMoveService: new ClassMoveService({ uow, clock }),
    compensationService: new CompensationService({ uow, clock, enrolments: enrolmentService }),
    coachSensitiveService: new CoachSensitiveService({ uow, cipher }),
    health: { pingDatabase: async () => void (await prisma.$queryRaw`SELECT 1`) },
  };
}
