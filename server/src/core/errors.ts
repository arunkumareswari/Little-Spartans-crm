/**
 * Domain/application errors. Services throw these; the HTTP error handler maps
 * them to RFC 9457 problem+json responses. Services never know about HTTP.
 */
export abstract class AppError extends Error {
  abstract readonly status: number;
  abstract readonly code: string;

  constructor(
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class ValidationError extends AppError {
  readonly status = 400;
  readonly code = 'VALIDATION_ERROR';
}

export class UnauthenticatedError extends AppError {
  readonly status = 401;
  readonly code = 'UNAUTHENTICATED';
  constructor(message = 'Authentication required') {
    super(message);
  }
}

export class InvalidCredentialsError extends AppError {
  readonly status = 401;
  readonly code = 'INVALID_CREDENTIALS';
  constructor() {
    super('Invalid email or password');
  }
}

export class AccountLockedError extends AppError {
  readonly status = 423;
  readonly code = 'ACCOUNT_LOCKED';
  constructor(readonly lockedUntil: Date) {
    super('Too many failed attempts. Try again later.');
  }
}

export class ForbiddenError extends AppError {
  readonly status = 403;
  readonly code = 'FORBIDDEN';
  constructor(message = 'You do not have permission to perform this action') {
    super(message);
  }
}

/** A one-time code (OTP / TOTP) or link token is wrong, expired or used up. */
export class InvalidCodeError extends AppError {
  readonly status = 401;
  readonly code = 'INVALID_CODE';
  constructor(message = 'That code is not valid or has expired. Request a new one and try again.') {
    super(message);
  }
}

export class InvalidTokenError extends AppError {
  readonly status = 400;
  readonly code = 'INVALID_TOKEN';
  constructor(message = 'This link is invalid or has expired. Ask for a new one.') {
    super(message);
  }
}

/** The session is signed in but must clear a gate (MFA setup, T&C) first. */
export class GateError extends AppError {
  readonly status = 403;
  readonly code: string;
  constructor(gate: string) {
    super(gate === 'MFA_SETUP_REQUIRED' ? 'Set up two-step verification to continue' : 'Please accept the latest terms to continue');
    this.code = gate;
  }
}

export class NotFoundError extends AppError {
  readonly status = 404;
  readonly code = 'NOT_FOUND';
  constructor(entity: string, id?: string) {
    super(id ? `${entity} ${id} not found` : `${entity} not found`);
  }
}

export class ConflictError extends AppError {
  readonly status = 409;
  readonly code = 'CONFLICT';
}

/** A business rule (BR-xx) was violated. */
export class BusinessRuleError extends AppError {
  readonly status = 422;
  readonly code: string;
  constructor(code: string, message: string, details?: unknown) {
    super(message, details);
    this.code = code;
  }
}

/** A conflict with a specific, machine-readable code (for example ALREADY_ENROLLED). */
export class CodedConflictError extends AppError {
  readonly status = 409;
  readonly code: string;
  constructor(code: string, message: string, details?: unknown) {
    super(message, details);
    this.code = code;
  }
}
