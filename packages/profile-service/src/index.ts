import { EventEmitter } from 'events';
import { randomBytes } from 'crypto';
import {
  UserProfile,
  CreateProfileInput,
  RiskProfile,
  Goal,
  InsuranceCoverage,
} from '@ai-money-mentor/types';

// ─── Validation ───────────────────────────────────────────────────────────────

export interface ValidationError {
  field: string;
  message: string;
}

export interface ProfileValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

export function validateProfileInput(
  data: Partial<CreateProfileInput>
): ProfileValidationResult {
  const errors: Record<string, string> = {};

  if (data.age === undefined || data.age === null) {
    errors['age'] = 'age is required';
  }
  if (data.monthlyIncome === undefined || data.monthlyIncome === null) {
    errors['monthlyIncome'] = 'monthlyIncome is required';
  }
  if (data.monthlyExpenses === undefined || data.monthlyExpenses === null) {
    errors['monthlyExpenses'] = 'monthlyExpenses is required';
  }
  if (
    data.existingInvestmentValue === undefined ||
    data.existingInvestmentValue === null
  ) {
    errors['existingInvestmentValue'] = 'existingInvestmentValue is required';
  }
  if (!data.goals || data.goals.length === 0) {
    errors['goals'] = 'at least one goal is required';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

// ─── Risk Profile Classification ──────────────────────────────────────────────

/**
 * Derives a RiskProfile from onboarding quiz answers.
 * Each answer is expected to be a numeric score (e.g. 1–5).
 * Average score determines classification:
 *   < 2.5  → conservative
 *   < 3.75 → moderate
 *   ≥ 3.75 → aggressive
 *
 * Requires a minimum of 5 answers.
 */
export function classifyRiskProfile(answers: number[]): RiskProfile {
  if (answers.length < 5) {
    throw new Error('At least 5 risk-assessment answers are required');
  }
  const avg = answers.reduce((sum, a) => sum + a, 0) / answers.length;
  if (avg < 2.5) return 'conservative';
  if (avg < 3.75) return 'moderate';
  return 'aggressive';
}

// ─── In-Memory Storage ────────────────────────────────────────────────────────

// Simulates PostgreSQL persistence
const profileStore = new Map<string, UserProfile>();

// Simulates Redis cache
const profileCache = new Map<string, UserProfile>();

// Internal event bus
export const eventBus = new EventEmitter();

// ─── ProfileService ───────────────────────────────────────────────────────────

export interface ProfileService {
  createProfile(data: CreateProfileInput): Promise<UserProfile>;
  updateProfile(
    userId: string,
    fields: Partial<UserProfile>
  ): Promise<UserProfile>;
  getProfile(userId: string): Promise<UserProfile>;
  deleteProfile(userId: string): Promise<void>;
}

export class ProfileServiceImpl implements ProfileService {
  async createProfile(data: CreateProfileInput): Promise<UserProfile> {
    const validation = validateProfileInput(data);
    if (!validation.valid) {
      const err = new Error('Validation failed') as any;
      err.code = 'VALIDATION_ERROR';
      err.errors = validation.errors;
      throw err;
    }

    const now = new Date();
    const riskProfile: RiskProfile =
      data.riskAssessmentAnswers && data.riskAssessmentAnswers.length >= 5
        ? classifyRiskProfile(data.riskAssessmentAnswers)
        : 'moderate';

    const profile: UserProfile = {
      userId: randomBytes(16).toString('hex'),
      age: data.age,
      monthlyIncome: data.monthlyIncome,
      monthlyExpenses: data.monthlyExpenses,
      existingInvestmentValue: data.existingInvestmentValue,
      goals: data.goals,
      riskProfile,
      liquidSavings: data.liquidSavings ?? 0,
      insuranceCoverage: data.insuranceCoverage ?? {
        lifeInsuranceCoverAmount: 0,
        healthInsuranceCoverAmount: 0,
      },
      createdAt: now,
      updatedAt: now,
    };

    // Persist (PostgreSQL simulation)
    profileStore.set(profile.userId, profile);
    // Cache (Redis simulation)
    profileCache.set(profile.userId, profile);

    // Publish event
    eventBus.emit('profile.updated', { userId: profile.userId, profile });

    return profile;
  }

  async updateProfile(
    userId: string,
    fields: Partial<UserProfile>
  ): Promise<UserProfile> {
    const existing = profileStore.get(userId);
    if (!existing) {
      const err = new Error(`Profile not found: ${userId}`) as any;
      err.code = 'NOT_FOUND';
      throw err;
    }

    const updated: UserProfile = {
      ...existing,
      ...fields,
      userId, // prevent userId override
      updatedAt: new Date(),
    };

    // Persist
    profileStore.set(userId, updated);
    // Cache
    profileCache.set(userId, updated);

    // Publish event
    eventBus.emit('profile.updated', { userId, profile: updated });

    return updated;
  }

  async getProfile(userId: string): Promise<UserProfile> {
    // Check cache first
    const cached = profileCache.get(userId);
    if (cached) return cached;

    const stored = profileStore.get(userId);
    if (!stored) {
      const err = new Error(`Profile not found: ${userId}`) as any;
      err.code = 'NOT_FOUND';
      throw err;
    }

    // Repopulate cache
    profileCache.set(userId, stored);
    return stored;
  }

  async deleteProfile(userId: string): Promise<void> {
    if (!profileStore.has(userId)) {
      const err = new Error(`Profile not found: ${userId}`) as any;
      err.code = 'NOT_FOUND';
      throw err;
    }
    profileStore.delete(userId);
    profileCache.delete(userId);
  }
}

export const profileService = new ProfileServiceImpl();
