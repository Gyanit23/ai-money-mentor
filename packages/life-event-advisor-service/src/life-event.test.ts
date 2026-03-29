import { LifeEventAdvisorServiceImpl } from './index';
import { UserProfile, LifeEvent } from '@ai-money-mentor/types';

const service = new LifeEventAdvisorServiceImpl();

const baseProfile: UserProfile = {
  userId: 'test-user-1',
  age: 32,
  monthlyIncome: 100_000,
  monthlyExpenses: 50_000,
  existingInvestmentValue: 500_000,
  goals: [{ goalId: 'g1', name: 'Retirement', targetAmount: 10_000_000, targetDate: new Date('2050-01-01') }],
  riskProfile: 'moderate',
  liquidSavings: 150_000,
  insuranceCoverage: { lifeInsuranceCoverAmount: 5_000_000, healthInsuranceCoverAmount: 500_000 },
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe('Life Event Advisor — unit tests', () => {
  it('generates a bonus plan with 3 ranked actions', () => {
    const event: LifeEvent = { type: 'bonus', details: { bonusAmount: 200_000 } };
    const plan = service.generatePlan(baseProfile, event);
    expect(plan.lifeEvent).toBe('bonus');
    expect(plan.actions.length).toBeGreaterThanOrEqual(3);
    expect(plan.actions[0].rank).toBe(1);
  });

  it('generates an inheritance plan with tax implications as first action', () => {
    const event: LifeEvent = { type: 'inheritance', details: { inheritanceValue: 1_000_000, assetType: 'property' } };
    const plan = service.generatePlan(baseProfile, event);
    expect(plan.lifeEvent).toBe('inheritance');
    expect(plan.actions[0].category).toBe('Tax Implications');
  });

  it('generates a marriage plan including HRA optimization', () => {
    const event: LifeEvent = { type: 'marriage', details: { partnerIncome: 80_000, partnerAge: 30 } };
    const plan = service.generatePlan(baseProfile, event);
    expect(plan.lifeEvent).toBe('marriage');
    expect(plan.actions.some((a) => a.category === 'HRA Optimization')).toBe(true);
  });

  it('generates a new baby plan including education corpus and term insurance', () => {
    const event: LifeEvent = { type: 'new_baby', details: { childBirthYear: 2025 } };
    const plan = service.generatePlan(baseProfile, event);
    expect(plan.lifeEvent).toBe('new_baby');
    expect(plan.actions.some((a) => a.category === 'Education Corpus')).toBe(true);
    expect(plan.actions.some((a) => a.category === 'Term Insurance Increase')).toBe(true);
  });

  it('throws with code INVALID_EVENT_TYPE for unsupported event types', () => {
    const event = { type: 'lottery' as any, details: { bonusAmount: 0 } } as LifeEvent;
    expect(() => service.generatePlan(baseProfile, event)).toThrow();
    try {
      service.generatePlan(baseProfile, event);
    } catch (err: any) {
      expect(err.code).toBe('INVALID_EVENT_TYPE');
      expect(err.supportedTypes).toContain('bonus');
    }
  });

  it('bonus plan ranks differ by risk profile — aggressive puts SIP first', () => {
    const aggressiveProfile = { ...baseProfile, riskProfile: 'aggressive' as const };
    const event: LifeEvent = { type: 'bonus', details: { bonusAmount: 300_000 } };
    const plan = service.generatePlan(aggressiveProfile, event);
    expect(plan.actions[0].category).toBe('SIP Increase');
  });
});
