import fc from 'fast-check';
import {
  validateProfileInput,
  classifyRiskProfile,
  ProfileServiceImpl,
} from './index';
import { CreateProfileInput, RiskProfile } from '@ai-money-mentor/types';

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const arbitraryGoal = () =>
  fc.record({
    goalId: fc.hexaString({ minLength: 8, maxLength: 16 }),
    name: fc.string({ minLength: 1, maxLength: 50 }),
    targetAmount: fc.integer({ min: 1, max: 10_000_000 }),
    targetDate: fc.date({ min: new Date('2025-01-01'), max: new Date('2060-01-01') }),
    expectedAnnualReturn: fc.option(
      fc.float({ min: Math.fround(0.01), max: Math.fround(0.30), noNaN: true }),
      { nil: undefined }
    ),
  });

const arbitraryValidProfile = (): fc.Arbitrary<CreateProfileInput> =>
  fc.record({
    age: fc.integer({ min: 18, max: 80 }),
    monthlyIncome: fc.integer({ min: 1, max: 10_000_000 }),
    monthlyExpenses: fc.integer({ min: 1, max: 10_000_000 }),
    existingInvestmentValue: fc.integer({ min: 0, max: 100_000_000 }),
    goals: fc.array(arbitraryGoal(), { minLength: 1, maxLength: 5 }),
    liquidSavings: fc.option(fc.integer({ min: 0, max: 10_000_000 }), { nil: undefined }),
    insuranceCoverage: fc.option(
      fc.record({
        lifeInsuranceCoverAmount: fc.integer({ min: 0, max: 100_000_000 }),
        healthInsuranceCoverAmount: fc.integer({ min: 0, max: 10_000_000 }),
      }),
      { nil: undefined }
    ),
  });

// Mandatory fields
const mandatoryFields = [
  'age',
  'monthlyIncome',
  'monthlyExpenses',
  'existingInvestmentValue',
  'goals',
] as const;

type MandatoryField = typeof mandatoryFields[number];

// ─── Property 1: Mandatory field rejection ────────────────────────────────────

// Feature: ai-money-mentor, Property 1: For any profile submission with one or more mandatory fields missing, the system SHALL reject the submission and the error response SHALL identify each missing field by name.
describe('Property 1: Mandatory field rejection', () => {
  it('rejects submissions with missing mandatory fields and identifies each missing field', () => {
    fc.assert(
      fc.property(
        arbitraryValidProfile(),
        // Pick a non-empty subset of mandatory fields to omit
        fc.subarray(mandatoryFields as unknown as MandatoryField[], { minLength: 1 }),
        (validProfile, fieldsToOmit) => {
          const partial: Partial<CreateProfileInput> = { ...validProfile };
          for (const field of fieldsToOmit) {
            if (field === 'goals') {
              partial.goals = [];
            } else {
              delete (partial as any)[field];
            }
          }

          const result = validateProfileInput(partial);

          // Must be invalid
          if (result.valid) return false;

          // Every omitted field must appear in the error map
          for (const field of fieldsToOmit) {
            if (!(field in result.errors)) return false;
          }

          return true;
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ─── Property 2: Profile persistence round-trip ───────────────────────────────

// Feature: ai-money-mentor, Property 2: For any successfully created user profile, reading the profile back SHALL return data equivalent to the submitted profile.
describe('Property 2: Profile persistence round-trip', () => {
  it('reading a created profile returns equivalent data to what was submitted', async () => {
    await fc.assert(
      fc.asyncProperty(arbitraryValidProfile(), async (input) => {
        const service = new ProfileServiceImpl();
        const created = await service.createProfile(input);
        const fetched = await service.getProfile(created.userId);

        // Core fields must match
        if (fetched.age !== created.age) return false;
        if (fetched.monthlyIncome !== created.monthlyIncome) return false;
        if (fetched.monthlyExpenses !== created.monthlyExpenses) return false;
        if (fetched.existingInvestmentValue !== created.existingInvestmentValue) return false;
        if (fetched.goals.length !== created.goals.length) return false;
        if (fetched.userId !== created.userId) return false;

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 4: Risk profile is always a valid classification ────────────────

const validRiskProfiles: RiskProfile[] = ['conservative', 'moderate', 'aggressive'];

// Feature: ai-money-mentor, Property 4: For any set of 5 or more risk-assessment question answers, the derived RiskProfile SHALL be exactly one of: conservative, moderate, or aggressive.
describe('Property 4: Risk profile is always a valid classification', () => {
  it('classifyRiskProfile always returns a valid RiskProfile for 5+ answers', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 5, maxLength: 20 }),
        (answers) => {
          const result = classifyRiskProfile(answers);
          return validRiskProfiles.includes(result);
        }
      ),
      { numRuns: 100 }
    );
  });

  it('throws when fewer than 5 answers are provided', () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 5 }), { minLength: 0, maxLength: 4 }),
        (answers) => {
          let threw = false;
          try {
            classifyRiskProfile(answers);
          } catch {
            threw = true;
          }
          return threw;
        }
      ),
      { numRuns: 100 }
    );
  });
});
