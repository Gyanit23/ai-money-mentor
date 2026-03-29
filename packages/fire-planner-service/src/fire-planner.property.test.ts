import fc from 'fast-check';
import { FirePlannerServiceImpl, calculateMonthlySip, glidePathEquity } from './index';
import { UserProfile } from '@ai-money-mentor/types';

const service = new FirePlannerServiceImpl();

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const arbitraryGoal = () =>
  fc.record({
    goalId: fc.hexaString({ minLength: 8, maxLength: 16 }),
    name: fc.string({ minLength: 1, maxLength: 50 }),
    targetAmount: fc.integer({ min: 100_000, max: 50_000_000 }),
    targetDate: fc.date({ min: new Date('2027-01-01'), max: new Date('2060-01-01') }),
    expectedAnnualReturn: fc.option(
      fc.float({ min: Math.fround(0.04), max: Math.fround(0.20), noNaN: true }),
      { nil: undefined }
    ),
  });

const arbitraryUserProfile = (): fc.Arbitrary<UserProfile> =>
  fc.record({
    userId: fc.hexaString({ minLength: 8, maxLength: 16 }),
    age: fc.integer({ min: 18, max: 60 }),
    monthlyIncome: fc.integer({ min: 10_000, max: 1_000_000 }),
    monthlyExpenses: fc.integer({ min: 5_000, max: 500_000 }),
    existingInvestmentValue: fc.integer({ min: 0, max: 10_000_000 }),
    goals: fc.array(arbitraryGoal(), { minLength: 1, maxLength: 3 }),
    riskProfile: fc.constantFrom('conservative', 'moderate', 'aggressive' as const),
    liquidSavings: fc.integer({ min: 0, max: 5_000_000 }),
    insuranceCoverage: fc.record({
      lifeInsuranceCoverAmount: fc.integer({ min: 0, max: 50_000_000 }),
      healthInsuranceCoverAmount: fc.integer({ min: 0, max: 5_000_000 }),
    }),
    createdAt: fc.constant(new Date('2024-01-01')),
    updatedAt: fc.constant(new Date('2024-01-01')),
  });

// ─── Property 9: SIP amount achieves goal corpus ──────────────────────────────

// Feature: ai-money-mentor, Property 9: For any Goal, the recommended monthly SIP amount SHALL be such that the future value of the SIP stream at the target date is >= the goal's target amount.
describe('Property 9: SIP amount achieves goal corpus', () => {
  it('future value of SIP stream meets or exceeds goal target amount', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100_000, max: 10_000_000 }),  // targetAmount
        fc.integer({ min: 0, max: 1_000_000 }),          // existingCorpus
        fc.integer({ min: 12, max: 360 }),               // months
        fc.float({ min: Math.fround(0.04), max: Math.fround(0.20), noNaN: true }), // annualReturn
        (targetAmount, existingCorpus, months, annualReturn) => {
          const sip = calculateMonthlySip(targetAmount, existingCorpus, months, annualReturn);
          const r = annualReturn / 12;
          const n = months;

          // Future value of existing corpus
          const fvExisting = existingCorpus * Math.pow(1 + r, n);
          // Future value of SIP stream
          const fvSip = r === 0
            ? sip * n
            : sip * ((Math.pow(1 + r, n) - 1) / r) * (1 + r);

          const totalFV = fvExisting + fvSip;
          // Allow 1 rupee rounding tolerance
          return totalFV >= targetAmount - 1;
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ─── Property 10: Glide path equity allocation is non-increasing ──────────────

// Feature: ai-money-mentor, Property 10: As month index increases toward goal target date, equity allocation SHALL be non-increasing.
describe('Property 10: Glide path equity allocation is non-increasing', () => {
  it('equity allocation is non-increasing over time for any roadmap', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const roadmap = service.generateRoadmap(profile);
        const equityValues = roadmap.months.map((m) => m.assetAllocation.equityPercent);

        // Check non-increasing: each value <= previous
        for (let i = 1; i < equityValues.length; i++) {
          if (equityValues[i] > equityValues[i - 1]) return false;
        }
        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 11: Insurance gap flagged when below threshold ──────────────────

// Feature: ai-money-mentor, Property 11: For any UserProfile where life < 10x annual income OR health < 500000, roadmap SHALL contain at least one InsuranceGap entry.
describe('Property 11: Insurance gap flagged when below threshold', () => {
  it('insurance gaps are flagged when coverage is below thresholds', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const roadmap = service.generateRoadmap(profile);
        const annualIncome = profile.monthlyIncome * 12;
        const lifeTarget = annualIncome * 10;
        const healthTarget = 500_000;

        const needsLifeGap = profile.insuranceCoverage.lifeInsuranceCoverAmount < lifeTarget;
        const needsHealthGap = profile.insuranceCoverage.healthInsuranceCoverAmount < healthTarget;

        if (needsLifeGap) {
          const hasLifeGap = roadmap.insuranceGaps.some((g) => g.type === 'life');
          if (!hasLifeGap) return false;
        }
        if (needsHealthGap) {
          const hasHealthGap = roadmap.insuranceGaps.some((g) => g.type === 'health');
          if (!hasHealthGap) return false;
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 12: Emergency fund target equals 6 months of expenses ───────────

// Feature: ai-money-mentor, Property 12: For any UserProfile, emergencyFundTarget SHALL equal exactly 6 × monthlyExpenses.
describe('Property 12: Emergency fund target equals 6 months of expenses', () => {
  it('emergencyFundTarget equals 6 × monthlyExpenses', () => {
    fc.assert(
      fc.property(arbitraryUserProfile(), (profile) => {
        const roadmap = service.generateRoadmap(profile);
        return roadmap.emergencyFundTarget === profile.monthlyExpenses * 6;
      }),
      { numRuns: 100 }
    );
  });
});
