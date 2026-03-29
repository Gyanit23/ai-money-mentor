/**
 * API Gateway — BFF (Backend for Frontend)
 *
 * Exposes all domain service operations as a unified request/response interface.
 * In production this would be an HTTP server (Express/Fastify); here it is a
 * typed in-process router so every module can be tested without a network.
 */

import {
  CreateProfileInput,
  UserProfile,
  LifeEvent,
  ManualSalaryInput,
  RiskProfile,
} from '@ai-money-mentor/types';

import { profileService, validateProfileInput } from '@ai-money-mentor/profile-service';
import { healthScoreService } from '@ai-money-mentor/health-score-service';
import { firePlannerService } from '@ai-money-mentor/fire-planner-service';
import { lifeEventAdvisorService } from '@ai-money-mentor/life-event-advisor-service';
import { analyzeTax, constructTaxProfile } from '@ai-money-mentor/tax-wizard-service';
import { couplesPlannerService } from '@ai-money-mentor/couples-planner-service';
import { portfolioXRayService } from '@ai-money-mentor/portfolio-xray-service';
import { parseForm16, parsePortfolioStatement } from '@ai-money-mentor/parser-service';

// ─── Response helpers ─────────────────────────────────────────────────────────

export interface ApiResponse<T> {
  status: number;
  body: T | { error: string; errors?: Record<string, string>; code?: string };
}

function ok<T>(body: T): ApiResponse<T> {
  return { status: 200, body };
}

function created<T>(body: T): ApiResponse<T> {
  return { status: 201, body };
}

function badRequest(error: string, errors?: Record<string, string>): ApiResponse<never> {
  return { status: 400, body: { error, errors } } as any;
}

function notFound(error: string): ApiResponse<never> {
  return { status: 404, body: { error } } as any;
}

function unprocessable(error: string, code?: string): ApiResponse<never> {
  return { status: 422, body: { error, code } } as any;
}

function unauthorized(error: string, code?: string): ApiResponse<never> {
  return { status: 401, body: { error, code } } as any;
}

function serverError(error: string, errorCode: string): ApiResponse<never> {
  return { status: 500, body: { error, code: errorCode } } as any;
}

function makeErrorCode(module: string): string {
  return `AMM-${module}-${Date.now()}`;
}

// ─── Circuit Breaker ──────────────────────────────────────────────────────────

interface CircuitBreakerState {
  failures: number;
  lastFailureTime: number;
  open: boolean;
}

const circuitBreakers = new Map<string, CircuitBreakerState>();
const CIRCUIT_THRESHOLD = 5;
const CIRCUIT_WINDOW_MS = 60_000;

function getCircuitBreaker(module: string): CircuitBreakerState {
  if (!circuitBreakers.has(module)) {
    circuitBreakers.set(module, { failures: 0, lastFailureTime: 0, open: false });
  }
  return circuitBreakers.get(module)!;
}

function recordFailure(module: string): void {
  const cb = getCircuitBreaker(module);
  const now = Date.now();
  if (now - cb.lastFailureTime > CIRCUIT_WINDOW_MS) {
    cb.failures = 0;
  }
  cb.failures++;
  cb.lastFailureTime = now;
  if (cb.failures >= CIRCUIT_THRESHOLD) {
    cb.open = true;
  }
}

function isCircuitOpen(module: string): boolean {
  const cb = getCircuitBreaker(module);
  if (!cb.open) return false;
  // Auto-reset after window
  if (Date.now() - cb.lastFailureTime > CIRCUIT_WINDOW_MS) {
    cb.open = false;
    cb.failures = 0;
    return false;
  }
  return true;
}

// ─── Profile Routes ───────────────────────────────────────────────────────────

export async function createProfile(data: Partial<CreateProfileInput>): Promise<ApiResponse<UserProfile>> {
  // Convert targetDate strings to Date objects
  if (data.goals) {
    data.goals = data.goals.map(g => ({
      ...g,
      targetDate: g.targetDate instanceof Date ? g.targetDate : new Date(g.targetDate as any),
    }));
  }
  const validation = validateProfileInput(data);
  if (!validation.valid) {
    return badRequest('Validation failed', validation.errors);
  }
  try {
    const profile = await profileService.createProfile(data as CreateProfileInput);
    return created(profile);
  } catch (err: any) {
    if (err.code === 'VALIDATION_ERROR') return badRequest(err.message, err.errors);
    return serverError(err.message, makeErrorCode('PROFILE'));
  }
}

export async function getProfile(userId: string): Promise<ApiResponse<UserProfile>> {
  try {
    const profile = await profileService.getProfile(userId);
    return ok(profile);
  } catch (err: any) {
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode('PROFILE'));
  }
}

export async function updateProfile(userId: string, fields: Partial<UserProfile>): Promise<ApiResponse<UserProfile>> {
  try {
    const profile = await profileService.updateProfile(userId, fields);
    return ok(profile);
  } catch (err: any) {
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode('PROFILE'));
  }
}

export async function deleteProfile(userId: string): Promise<ApiResponse<{ deleted: true }>> {
  try {
    await profileService.deleteProfile(userId);
    return ok({ deleted: true });
  } catch (err: any) {
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode('PROFILE'));
  }
}

// ─── Health Score Routes ──────────────────────────────────────────────────────

export async function getHealthScore(userId: string) {
  const MODULE = 'HEALTH_SCORE';
  if (isCircuitOpen(MODULE)) {
    return serverError('Health Score service is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    const profile = await profileService.getProfile(userId);
    const result = healthScoreService.computeScore(profile);
    return ok(result);
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}

// ─── FIRE Planner Routes ──────────────────────────────────────────────────────

export async function getFireRoadmap(userId: string) {
  const MODULE = 'FIRE_PLANNER';
  if (isCircuitOpen(MODULE)) {
    return serverError('FIRE Planner service is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    const profile = await profileService.getProfile(userId);
    const roadmap = firePlannerService.generateRoadmap(profile);
    return ok(roadmap);
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}

// ─── Life Event Routes ────────────────────────────────────────────────────────

export async function postLifeEvent(userId: string, event: LifeEvent) {
  const MODULE = 'LIFE_EVENT';
  if (isCircuitOpen(MODULE)) {
    return serverError('Life Event Advisor is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    const profile = await profileService.getProfile(userId);
    const plan = lifeEventAdvisorService.generatePlan(profile, event);
    return ok(plan);
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    if (err.code === 'INVALID_EVENT_TYPE') return badRequest(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}

// ─── Tax Wizard Routes ────────────────────────────────────────────────────────

export async function parseForm16Route(text: string) {
  try {
    const taxProfile = parseForm16(text);
    return ok(taxProfile);
  } catch (err: any) {
    if (err.name === 'Form16ParseError') {
      return unprocessable(`${err.message} Please enter data manually.`, err.section);
    }
    return serverError(err.message, makeErrorCode('TAX_WIZARD'));
  }
}

export async function postManualTax(input: ManualSalaryInput, riskProfile?: RiskProfile) {
  try {
    const taxProfile = constructTaxProfile(input);
    const analysis = analyzeTax(taxProfile, riskProfile);
    return ok({ taxProfile, analysis });
  } catch (err: any) {
    return serverError(err.message, makeErrorCode('TAX_WIZARD'));
  }
}

export async function getTaxAnalysis(userId: string) {
  const MODULE = 'TAX_WIZARD';
  if (isCircuitOpen(MODULE)) {
    return serverError('Tax Wizard is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    const profile = await profileService.getProfile(userId);
    // Build a minimal TaxProfile from the user's income data
    const taxProfile = constructTaxProfile({
      basicSalary: Math.round(profile.monthlyIncome * 0.4 * 12),
      hra: Math.round(profile.monthlyIncome * 0.2 * 12),
      specialAllowance: Math.round(profile.monthlyIncome * 0.3 * 12),
      otherAllowances: Math.round(profile.monthlyIncome * 0.1 * 12),
      financialYear: '2024-25',
    });
    const analysis = analyzeTax(taxProfile, profile.riskProfile);
    return ok(analysis);
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}

// ─── Couples Planner Routes ───────────────────────────────────────────────────

export function postCouplesSession() {
  const session = couplesPlannerService.createSession();
  return created(session);
}

export function joinCouplesSession(sessionCode: string, userId: string) {
  try {
    const session = couplesPlannerService.joinSession(sessionCode, userId);
    return ok(session);
  } catch (err: any) {
    if (err.code === 'SESSION_NOT_FOUND') return notFound(err.message);
    if (err.code === 'SESSION_FULL') return badRequest(err.message);
    return serverError(err.message, makeErrorCode('COUPLES_PLANNER'));
  }
}

export async function getCouplesPlan(sessionCode: string) {
  const MODULE = 'COUPLES_PLANNER';
  if (isCircuitOpen(MODULE)) {
    return serverError('Couples Planner is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    // Find session
    const session = couplesPlannerService.joinSession(sessionCode, ''); // will throw if not found
    const plan = await couplesPlannerService.computeJointPlan(session);
    return ok(plan);
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'SESSION_NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}

// ─── Portfolio Routes ─────────────────────────────────────────────────────────

export function postPortfolioParse(text: string, password?: string) {
  try {
    const { portfolio, skippedRecords } = parsePortfolioStatement(text, password);
    if (skippedRecords.length > 0) {
      return { status: 207, body: { portfolio, skippedRecords, warning: `${skippedRecords.length} record(s) could not be parsed and were skipped.` } };
    }
    return ok(portfolio);
  } catch (err: any) {
    if (err.code === 'PASSWORD_REQUIRED' || err.code === 'WRONG_PASSWORD') {
      return unauthorized(err.message, err.code);
    }
    return unprocessable(err.message);
  }
}

export async function getPortfolioAnalysis(userId: string) {
  const MODULE = 'PORTFOLIO_XRAY';
  if (isCircuitOpen(MODULE)) {
    return serverError('Portfolio X-Ray is temporarily unavailable.', makeErrorCode(MODULE));
  }
  try {
    const profile = await profileService.getProfile(userId);
    // In production, the portfolio would be stored per user; here we return a placeholder
    return serverError('No portfolio statement uploaded for this user.', makeErrorCode(MODULE));
  } catch (err: any) {
    recordFailure(MODULE);
    if (err.code === 'NOT_FOUND') return notFound(err.message);
    return serverError(err.message, makeErrorCode(MODULE));
  }
}
