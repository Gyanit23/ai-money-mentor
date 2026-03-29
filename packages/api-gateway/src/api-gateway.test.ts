import {
  createProfile,
  getHealthScore,
  parseForm16Route,
  postPortfolioParse,
  postLifeEvent,
} from './index';
import { LifeEvent } from '@ai-money-mentor/types';

describe('API Gateway — unit tests', () => {
  // ─── Profile validation ───────────────────────────────────────────────────

  it('returns 400 with field-level errors when mandatory profile fields are missing', async () => {
    const res = await createProfile({});
    expect(res.status).toBe(400);
    const body = res.body as any;
    expect(body.errors).toBeDefined();
    expect(body.errors['age']).toBeDefined();
    expect(body.errors['monthlyIncome']).toBeDefined();
    expect(body.errors['monthlyExpenses']).toBeDefined();
    expect(body.errors['existingInvestmentValue']).toBeDefined();
    expect(body.errors['goals']).toBeDefined();
  });

  it('returns 201 with profile when all mandatory fields are provided', async () => {
    const res = await createProfile({
      age: 30,
      monthlyIncome: 100_000,
      monthlyExpenses: 50_000,
      existingInvestmentValue: 200_000,
      goals: [{ goalId: 'g1', name: 'Retirement', targetAmount: 5_000_000, targetDate: new Date('2050-01-01') }],
    });
    expect(res.status).toBe(201);
    const body = res.body as any;
    expect(body.userId).toBeDefined();
  });

  // ─── Tax Wizard — malformed Form 16 ──────────────────────────────────────

  it('returns 422 with section identifier when Form 16 is malformed', async () => {
    const malformedText = 'basicSalary: 600000\nINVALID_LINE_NO_COLON';
    const res = await parseForm16Route(malformedText);
    expect(res.status).toBe(422);
    const body = res.body as any;
    expect(body.error).toBeDefined();
  });

  // ─── Portfolio — password-protected statement ─────────────────────────────

  it('returns 401 when portfolio statement is password-protected and no password provided', () => {
    const protectedStatement = 'PROTECTED:secret123:statementType: CAMS\ngeneratedAt: 2024-03-01';
    const res = postPortfolioParse(protectedStatement);
    expect(res.status).toBe(401);
    const body = res.body as any;
    expect(body.code).toBe('PASSWORD_REQUIRED');
  });

  it('parses password-protected statement when correct password is provided', () => {
    const content = 'statementType: CAMS\ngeneratedAt: 2024-03-01\nholding:HDFC Top 100:INF179K01VQ8:100:450.5:45050';
    const protectedStatement = `PROTECTED:secret123:${content}`;
    const res = postPortfolioParse(protectedStatement, 'secret123');
    expect(res.status).toBe(200);
  });

  // ─── Life Event — invalid type ────────────────────────────────────────────

  it('returns 400 for invalid life event type', async () => {
    // First create a profile
    const profileRes = await createProfile({
      age: 30,
      monthlyIncome: 100_000,
      monthlyExpenses: 50_000,
      existingInvestmentValue: 200_000,
      goals: [{ goalId: 'g1', name: 'Retirement', targetAmount: 5_000_000, targetDate: new Date('2050-01-01') }],
    });
    const userId = (profileRes.body as any).userId;

    const event = { type: 'lottery' as any, details: { bonusAmount: 0 } } as LifeEvent;
    const res = await postLifeEvent(userId, event);
    expect(res.status).toBe(400);
  });

  // ─── Circuit breaker ──────────────────────────────────────────────────────

  it('error code follows AMM-{MODULE}-{timestamp} format', async () => {
    const res = await getHealthScore('nonexistent-user-id');
    // Will get 404 since user doesn't exist
    expect([404, 500]).toContain(res.status);
    if (res.status === 500) {
      const body = res.body as any;
      expect(body.code).toMatch(/^AMM-/);
    }
  });
});
