import fc from 'fast-check';
import { computeCombinedNetWorth, optimizeHra, optimizeNps, recommendInsurance } from './index';
import { UserProfile } from '@ai-money-mentor/types';

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const arbitraryGoal = () =>
  fc.record({
    goalId: fc.hexaString({ minLength: 8, maxLength: 16 }),
    name: fc.string({ minLength: 1, maxLength: 30 }),
    targetAmount: fc.integer({ min: 100_000, max: 10_000_000 }),
    targetDate: fc.date({ min: new Date('2027-01-01'), max: new Date('2060-01-01') }),
    expectedAnnualReturn: fc.constant(undefined),
  });

const arbitraryProfile = (): fc.Arbitrary<UserProfile> =>
  fc.record({
    userId: fc.hexaString({ minLength: 8, maxLength: 16 }),
    age: fc.integer({ min: 22, max: 60 }),
    monthlyIncome: fc.integer({ min: 20_000, max: 500_000 }),
    monthlyExpenses: fc.integer({ min: 10_000, max: 200_000 }),
    existingInvestmentValue: fc.integer({ min: 0, max: 10_000_000 }),
    goals: fc.array(arbitraryGoal(), { minLength: 1, maxLength: 3 }),
    riskProfile: fc.constantFrom('conservative', 'moderate', 'aggressive' as const),
    liquidSavings: fc.integer({ min: 0, max: 2_000_000 }),
    insuranceCoverage: fc.record({
      lifeInsuranceCoverAmount: fc.integer({ min: 0, max: 50_000_000 }),
      healthInsuranceCoverAmount: fc.integer({ min: 0, max: 5_000_000 }),
    }),
    createdAt: fc.constant(new Date('2024-01-01')),
    updatedAt: fc.constant(new Date('2024-01-01')),
  });

// ─── Property 18: Combined net worth equals sum of partner assets ─────────────

// Feature: ai-money-mentor, Property 18: combinedNetWorth SHALL equal sum of both partners' total assets minus liabilities.
describe('Property 18: Combined net worth equals sum of partner assets minus liabilities', () => {
  it('combinedNetWorth equals p1 assets + p2 assets', () => {
    fc.assert(
      fc.property(arbitraryProfile(), arbitraryProfile(), (p1, p2) => {
        const netWorth = computeCombinedNetWorth(p1, p2);
        const expected =
          p1.existingInvestmentValue + p1.liquidSavings +
          p2.existingInvestmentValue + p2.liquidSavings;
        return netWorth === expected;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 19: Insurance recommendation matches lower-premium option ────────

// Feature: ai-money-mentor, Property 19: insuranceRecommendation.recommendedType SHALL be 'joint' if joint premium < individual total, 'individual' otherwise.
describe('Property 19: Insurance recommendation matches lower-premium option', () => {
  it('recommendedType is the lower-premium option', () => {
    fc.assert(
      fc.property(arbitraryProfile(), arbitraryProfile(), (p1, p2) => {
        const rec = recommendInsurance(p1, p2);

        const p1Premium = p1.age * 500 * 12;
        const p2Premium = p2.age * 500 * 12;
        const individualTotal = p1Premium + p2Premium;
        const avgAge = (p1.age + p2.age) / 2;
        const jointPremium = Math.round(avgAge * 500 * 12 * 1.5 * 0.8);

        const expectedType = jointPremium < individualTotal ? 'joint' : 'individual';
        return rec.recommendedType === expectedType;
      }),
      { numRuns: 100 }
    );
  });
});
