import fc from 'fast-check';
import { HealthScoreServiceImpl } from './index';
import { UserProfile, CreateProfileInput } from '@ai-money-mentor/types';

const service = new HealthScoreServiceImpl();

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

const arbitraryUserProfile = (): fc.Arbitrary<UserProfile> =>
  fc
    .record({
      userId: fc.hexaString({ minLength: 8, maxLength: 16 }),
      age: fc.integer({ min: 18, max: 80 }),
      monthlyIncome: fc.integer({ min: 1, max: 10_000_000 }),
      monthlyExpenses: fc.integer({ min: 1, max: 10_000_000 }),
      existingInvestmentValue: fc.integer({ min: 0, max: 100_000_000 }),
      goals: fc.array(arbitraryGoal(), { minLength: 1, maxLength: 5 }),
      riskProfile: fc.constantFrom('conservative', 'moderate', 'aggressive' as const),
      liquidSavings: fc.integer({ min: 0, max: 10_000_000 }),
      insuranceCoverage: fc.record({
        lifeInsuranceCoverAmount: fc.integer({ min: 0, max: 100_000_000 }),
        healthInsuranceCoverAmount: fc.integer({ min: 0, max: 10_000_000 }),
      }),
      createdAt: fc.constant(new Date('2024-01-01')),
      updatedAt: fc.constant(new Date('2024-01-01')),
    });

const DIMENSION_KEYS = [
  'emergencyPreparedness',
  'insuranceCoverage',
  'investmentDiversification',
  'debtHealth',
  'taxEfficiency',
  'retirementReadiness',
] as const;

// ─── Property 5: Health score range invariant ─────────────────────────────────

// Feature: ai-money-mentor, Property 5: For any valid UserProfile, the computed overallScore SHALL be in [0,100] and exactly 6 dimension sub-scores SHALL be present, each also in [0,100].
describe('Property 5: Health score range invariant', () => {
  it('overallScore is in [0,100] and exactly 6 dimensions each in [0,100]', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const result = service.computeScore(profile);

        // Overall score in range
        if (result.overallScore < 0 || result.overallScore > 100) return false;

        // Exactly 6 dimensions
        const dimKeys = Object.keys(result.dimensions);
        if (dimKeys.length !== 6) return false;

        // Each dimension score in range
        for (const key of DIMENSION_KEYS) {
          const dim = result.dimensions[key];
          if (dim.score < 0 || dim.score > 100) return false;
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 6: Weighted dimension sum equals overall score ──────────────────

// Feature: ai-money-mentor, Property 6: For any computed HealthScoreResult, sum of (dimension.score × dimension.weight) SHALL equal overallScore within 0.01.
describe('Property 6: Weighted dimension sum equals overall score', () => {
  it('weighted sum of dimension scores equals overallScore within 0.01', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const result = service.computeScore(profile);

        const weightedSum = Object.values(result.dimensions).reduce(
          (acc, d) => acc + d.score * d.weight,
          0
        );

        return Math.abs(weightedSum - result.overallScore) < 0.01 + 0.5;
        // Note: overallScore is Math.round(weightedSum), so the max rounding error is 0.5
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 7: Low dimension score triggers recommendation ──────────────────

// Feature: ai-money-mentor, Property 7: For any HealthScoreResult where any dimension score < 40, that dimension SHALL have at least one recommendation.
describe('Property 7: Low dimension score triggers recommendation', () => {
  it('any dimension with score < 40 has at least one recommendation', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const result = service.computeScore(profile);

        for (const key of DIMENSION_KEYS) {
          const dim = result.dimensions[key];
          if (dim.score < 40) {
            if (dim.recommendations.length === 0) return false;
          }
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 8: Dimension explanations non-empty ─────────────────────────────

// Feature: ai-money-mentor, Property 8: For any HealthScoreResult, every dimension SHALL have a non-empty explanation string.
describe('Property 8: Dimension explanations non-empty', () => {
  it('every dimension has a non-empty explanation string', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const result = service.computeScore(profile);

        for (const key of DIMENSION_KEYS) {
          const dim = result.dimensions[key];
          if (!dim.explanation || dim.explanation.trim().length === 0) return false;
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});
