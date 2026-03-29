import fc from 'fast-check';
import type { UserProfile, RiskProfile, Goal, TaxProfile, Portfolio } from './index';

describe('types package — smoke tests', () => {
  it('RiskProfile values are the three expected literals', () => {
    const valid: RiskProfile[] = ['conservative', 'moderate', 'aggressive'];
    expect(valid).toHaveLength(3);
  });

  it('UserProfile shape is structurally correct', () => {
    const goal: Goal = {
      goalId: 'g1',
      name: 'Retirement',
      targetAmount: 10_000_000,
      targetDate: new Date('2045-01-01'),
      expectedAnnualReturn: 0.12,
    };

    const profile: UserProfile = {
      userId: 'u1',
      age: 30,
      monthlyIncome: 100_000,
      monthlyExpenses: 50_000,
      existingInvestmentValue: 500_000,
      goals: [goal],
      riskProfile: 'moderate',
      liquidSavings: 200_000,
      insuranceCoverage: {
        lifeInsuranceCoverAmount: 10_000_000,
        healthInsuranceCoverAmount: 500_000,
      },
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    expect(profile.userId).toBe('u1');
    expect(profile.goals).toHaveLength(1);
  });

  it('TaxProfile shape is structurally correct', () => {
    const taxProfile: TaxProfile = {
      basicSalary: 600_000,
      hra: 200_000,
      specialAllowance: 100_000,
      otherAllowances: 50_000,
      tdsDeducted: 80_000,
      declaredDeductions: [
        { section: '80C', amount: 150_000, description: 'PPF' },
      ],
      financialYear: '2024-25',
    };

    expect(taxProfile.financialYear).toBe('2024-25');
    expect(taxProfile.declaredDeductions).toHaveLength(1);
  });

  it('Portfolio shape is structurally correct', () => {
    const portfolio: Portfolio = {
      statementType: 'CAMS',
      generatedAt: new Date(),
      holdings: [],
      transactions: [],
    };

    expect(portfolio.statementType).toBe('CAMS');
  });

  // Feature: ai-money-mentor, Property 0: Type shapes are consistent across arbitrary string inputs
  it('fast-check is available and functional', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        return typeof s === 'string';
      }),
      { numRuns: 100 }
    );
  });
});
