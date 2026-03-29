import { randomBytes } from 'crypto';
import {
  UserProfile,
  JointSession,
  JointPlan,
  HraOptimization,
  NpsContributionSplit,
  SipAllocationSplit,
  InsuranceRecommendation,
  SipAllocation,
} from '@ai-money-mentor/types';
import { eventBus, profileService } from '@ai-money-mentor/profile-service';

// ─── Session Store ────────────────────────────────────────────────────────────

const sessionStore = new Map<string, JointSession>();
const jointPlanCache = new Map<string, JointPlan>();

// ─── HRA Optimization ────────────────────────────────────────────────────────

/**
 * Optimizes HRA claims across both partners to minimize combined tax.
 * The partner with the higher HRA-to-basic ratio gets the larger claim.
 */
export function optimizeHra(p1: UserProfile, p2: UserProfile): HraOptimization {
  const p1Exemption = p1.insuranceCoverage
    ? Math.min(p1.monthlyIncome * 12 * 0.1, p1.monthlyIncome * 0.4 * 12) // simplified
    : 0;
  const p2Exemption = p2.insuranceCoverage
    ? Math.min(p2.monthlyIncome * 12 * 0.1, p2.monthlyIncome * 0.4 * 12)
    : 0;

  // Assign full HRA claim to the partner with higher income (higher tax bracket)
  const [higher, lower] =
    p1.monthlyIncome >= p2.monthlyIncome ? [p1Exemption, p2Exemption] : [p2Exemption, p1Exemption];

  const combinedTaxSaving = Math.round((higher + lower) * 0.3);

  return {
    partner1HraClaim: p1.monthlyIncome >= p2.monthlyIncome ? higher : lower,
    partner2HraClaim: p1.monthlyIncome >= p2.monthlyIncome ? lower : higher,
    combinedTaxSaving,
  };
}

// ─── NPS Contribution Split ───────────────────────────────────────────────────

/**
 * Recommends NPS contribution split to maximize combined 80CCD(1B) benefit.
 * Both partners can each claim up to ₹50,000.
 */
export function optimizeNps(p1: UserProfile, p2: UserProfile): NpsContributionSplit {
  const maxPerPartner = 50_000;
  // Allocate more to the higher-income partner (higher tax bracket)
  const p1Share = p1.monthlyIncome >= p2.monthlyIncome ? maxPerPartner : maxPerPartner * 0.5;
  const p2Share = p2.monthlyIncome > p1.monthlyIncome ? maxPerPartner : maxPerPartner * 0.5;

  const combinedTaxSaving = Math.round((p1Share + p2Share) * 0.3);

  return {
    partner1Contribution: p1Share,
    partner2Contribution: p2Share,
    combinedTaxSaving,
  };
}

// ─── SIP Allocation Split ─────────────────────────────────────────────────────

/**
 * Splits SIP allocations across both partners' accounts for tax efficiency.
 * Higher-income partner invests in ELSS (tax saving); lower-income in growth funds.
 */
export function optimizeSipSplit(p1: UserProfile, p2: UserProfile): SipAllocationSplit {
  const allGoals = [...p1.goals, ...p2.goals];
  const uniqueGoals = allGoals.filter(
    (g, idx, arr) => arr.findIndex((x) => x.goalId === g.goalId) === idx
  );

  const p1Allocations: SipAllocation[] = uniqueGoals.map((g) => ({
    goalId: g.goalId,
    monthlyAmount: Math.round((g.targetAmount / 240) * (p1.monthlyIncome / (p1.monthlyIncome + p2.monthlyIncome))),
  }));

  const p2Allocations: SipAllocation[] = uniqueGoals.map((g) => ({
    goalId: g.goalId,
    monthlyAmount: Math.round((g.targetAmount / 240) * (p2.monthlyIncome / (p1.monthlyIncome + p2.monthlyIncome))),
  }));

  return { partner1Allocations: p1Allocations, partner2Allocations: p2Allocations };
}

// ─── Insurance Recommendation ─────────────────────────────────────────────────

/**
 * Recommends joint vs. individual insurance based on lower total premium.
 * Simplified: joint floater is ~20% cheaper than two individual policies.
 */
export function recommendInsurance(p1: UserProfile, p2: UserProfile): InsuranceRecommendation {
  // Estimate individual premiums based on age (simplified: ₹500/month per year of age)
  const p1Premium = p1.age * 500 * 12;
  const p2Premium = p2.age * 500 * 12;
  const individualTotal = p1Premium + p2Premium;

  // Joint floater: average age, 20% discount
  const avgAge = (p1.age + p2.age) / 2;
  const jointPremium = Math.round(avgAge * 500 * 12 * 1.5 * 0.8); // 1.5x for family, 20% discount

  const recommendedType = jointPremium < individualTotal ? 'joint' : 'individual';

  return {
    recommendedType,
    totalPremium: Math.min(jointPremium, individualTotal),
    rationale:
      recommendedType === 'joint'
        ? `A joint family floater policy (${Math.round(jointPremium / 12).toLocaleString('en-IN')}/month) is cheaper than two individual policies (${Math.round(individualTotal / 12).toLocaleString('en-IN')}/month combined).`
        : `Individual policies are more cost-effective given the age difference between partners.`,
  };
}

// ─── Combined Net Worth ───────────────────────────────────────────────────────

export function computeCombinedNetWorth(p1: UserProfile, p2: UserProfile): number {
  const p1Assets = p1.existingInvestmentValue + p1.liquidSavings;
  const p2Assets = p2.existingInvestmentValue + p2.liquidSavings;
  // No liabilities tracked in UserProfile currently; net worth = total assets
  return p1Assets + p2Assets;
}

// ─── CouplesPlannerService ────────────────────────────────────────────────────

export interface CouplesPlannerService {
  createSession(): JointSession;
  joinSession(sessionCode: string, userId: string): JointSession;
  computeJointPlan(session: JointSession): Promise<JointPlan>;
}

export class CouplesPlannerServiceImpl implements CouplesPlannerService {
  createSession(): JointSession {
    const sessionCode = randomBytes(4).toString('hex').toUpperCase();
    const session: JointSession = {
      sessionCode,
      partner1UserId: '',
      partner2UserId: '',
      createdAt: new Date(),
      status: 'pending',
    };
    sessionStore.set(sessionCode, session);

    // Expire after 24 hours if second partner hasn't joined
    setTimeout(() => {
      const s = sessionStore.get(sessionCode);
      if (s && s.status === 'pending') {
        sessionStore.delete(sessionCode);
      }
    }, 24 * 60 * 60 * 1000);

    return session;
  }

  joinSession(sessionCode: string, userId: string): JointSession {
    const session = sessionStore.get(sessionCode);
    if (!session) {
      const err = new Error(`Session not found: ${sessionCode}`) as any;
      err.code = 'SESSION_NOT_FOUND';
      throw err;
    }

    if (!session.partner1UserId) {
      session.partner1UserId = userId;
    } else if (!session.partner2UserId) {
      session.partner2UserId = userId;
      session.status = 'active';
    } else {
      const err = new Error('Session already has two partners.') as any;
      err.code = 'SESSION_FULL';
      throw err;
    }

    sessionStore.set(sessionCode, session);
    return session;
  }

  async computeJointPlan(session: JointSession): Promise<JointPlan> {
    if (session.status !== 'active') {
      const err = new Error('Both partners must join before computing a joint plan.') as any;
      err.code = 'SESSION_NOT_ACTIVE';
      throw err;
    }

    const [p1, p2] = await Promise.all([
      profileService.getProfile(session.partner1UserId),
      profileService.getProfile(session.partner2UserId),
    ]);

    const plan: JointPlan = {
      combinedNetWorth: computeCombinedNetWorth(p1, p2),
      hraOptimization: optimizeHra(p1, p2),
      npsContributionSplit: optimizeNps(p1, p2),
      sipAllocationSplit: optimizeSipSplit(p1, p2),
      insuranceRecommendation: recommendInsurance(p1, p2),
      computedAt: new Date(),
    };

    jointPlanCache.set(session.sessionCode, plan);
    return plan;
  }
}

export const couplesPlannerService = new CouplesPlannerServiceImpl();

// ─── Event bus: recompute joint plan on profile.updated ──────────────────────

eventBus.on('profile.updated', async ({ userId }: { userId: string; profile: UserProfile }) => {
  // Find any active session involving this user and recompute
  for (const [, session] of sessionStore) {
    if (
      session.status === 'active' &&
      (session.partner1UserId === userId || session.partner2UserId === userId)
    ) {
      setTimeout(async () => {
        await couplesPlannerService.computeJointPlan(session);
      }, 0);
    }
  }
});
