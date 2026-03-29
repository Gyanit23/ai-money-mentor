import {
  UserProfile,
  FireRoadmap,
  MonthlyStep,
  SipAllocation,
  AssetAllocation,
  InsuranceGap,
  TaxSavingRecommendation,
} from '@ai-money-mentor/types';
import { eventBus } from '@ai-money-mentor/profile-service';

// ─── In-memory cache ──────────────────────────────────────────────────────────

const roadmapCache = new Map<string, FireRoadmap>();

// ─── SIP Calculation ──────────────────────────────────────────────────────────

/**
 * Calculates the monthly SIP amount needed to reach a target corpus.
 * Uses the future value of an annuity formula:
 *   FV = SIP × [((1 + r)^n - 1) / r] × (1 + r)
 * Solving for SIP:
 *   SIP = FV × r / [((1 + r)^n - 1) × (1 + r)]
 */
export function calculateMonthlySip(
  targetAmount: number,
  existingCorpus: number,
  monthsRemaining: number,
  annualReturn: number
): number {
  if (monthsRemaining <= 0) return 0;

  const r = annualReturn / 12; // monthly rate
  const n = monthsRemaining;

  // Future value of existing corpus
  const fvExisting = existingCorpus * Math.pow(1 + r, n);
  const remaining = targetAmount - fvExisting;

  if (remaining <= 0) return 0;
  if (r === 0) return remaining / n;

  const sip = (remaining * r) / ((Math.pow(1 + r, n) - 1) * (1 + r));
  return Math.max(0, Math.ceil(sip));
}

// ─── Glide Path ───────────────────────────────────────────────────────────────

/**
 * Returns equity allocation for a given month based on months remaining to goal.
 * Starts at maxEquity and linearly reduces to minEquity as goal approaches.
 */
export function glidePathEquity(
  monthsRemaining: number,
  totalMonths: number,
  maxEquity = 80,
  minEquity = 20
): number {
  if (totalMonths <= 0) return minEquity;
  const progress = 1 - monthsRemaining / totalMonths;
  const equity = maxEquity - progress * (maxEquity - minEquity);
  return Math.round(Math.max(minEquity, Math.min(maxEquity, equity)));
}

// ─── Insurance Gap Detection ──────────────────────────────────────────────────

export function detectInsuranceGaps(profile: UserProfile): InsuranceGap[] {
  const gaps: InsuranceGap[] = [];
  const annualIncome = profile.monthlyIncome * 12;
  const lifeTarget = annualIncome * 10;
  const healthTarget = 500_000;

  if (profile.insuranceCoverage.lifeInsuranceCoverAmount < lifeTarget) {
    gaps.push({
      type: 'life',
      currentCoverage: profile.insuranceCoverage.lifeInsuranceCoverAmount,
      recommendedCoverage: lifeTarget,
      gap: lifeTarget - profile.insuranceCoverage.lifeInsuranceCoverAmount,
    });
  }

  if (profile.insuranceCoverage.healthInsuranceCoverAmount < healthTarget) {
    gaps.push({
      type: 'health',
      currentCoverage: profile.insuranceCoverage.healthInsuranceCoverAmount,
      recommendedCoverage: healthTarget,
      gap: healthTarget - profile.insuranceCoverage.healthInsuranceCoverAmount,
    });
  }

  return gaps;
}

// ─── Tax Saving Recommendations ───────────────────────────────────────────────

export function buildTaxSavingRecommendations(
  profile: UserProfile
): TaxSavingRecommendation[] {
  const annualIncome = profile.monthlyIncome * 12;
  const recs: TaxSavingRecommendation[] = [];

  if (annualIncome > 250_000) {
    recs.push({
      section: '80C',
      description:
        'Invest in ELSS mutual funds, PPF, or NSC to claim deduction up to ₹1,50,000 under Section 80C.',
      maxBenefit: 150_000,
    });
    recs.push({
      section: '80D',
      description:
        'Pay health insurance premiums to claim deduction up to ₹25,000 (₹50,000 for senior citizens) under Section 80D.',
      maxBenefit: 25_000,
    });
    recs.push({
      section: '80CCD',
      description:
        'Contribute to NPS to claim an additional deduction of up to ₹50,000 under Section 80CCD(1B).',
      maxBenefit: 50_000,
    });
  }

  return recs;
}

// ─── FirePlannerService ───────────────────────────────────────────────────────

export interface FirePlannerService {
  generateRoadmap(profile: UserProfile): FireRoadmap;
}

export class FirePlannerServiceImpl implements FirePlannerService {
  generateRoadmap(profile: UserProfile): FireRoadmap {
    const now = new Date();
    const insuranceGaps = detectInsuranceGaps(profile);
    const taxSavingRecommendations = buildTaxSavingRecommendations(profile);

    // Emergency fund
    const emergencyFundTarget = profile.monthlyExpenses * 6;
    const emergencyFundGap = Math.max(0, emergencyFundTarget - profile.liquidSavings);

    // Determine roadmap horizon: max months to any goal, minimum 12 months
    const goalMonths = profile.goals.map((g) => {
      const ms = g.targetDate.getTime() - now.getTime();
      return Math.max(1, Math.ceil(ms / (1000 * 60 * 60 * 24 * 30.44)));
    });
    const horizonMonths = Math.max(12, ...goalMonths);

    // Per-goal SIP amounts
    const DEFAULT_ANNUAL_RETURN = 0.12;
    const goalSips: { goalId: string; monthlyAmount: number }[] = profile.goals.map((goal) => {
      const annualReturn = goal.expectedAnnualReturn ?? DEFAULT_ANNUAL_RETURN;
      const months = Math.max(
        1,
        Math.ceil((goal.targetDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24 * 30.44))
      );
      // Distribute existing investment value equally across goals as a proxy
      const existingPerGoal = profile.existingInvestmentValue / profile.goals.length;
      const sip = calculateMonthlySip(goal.targetAmount, existingPerGoal, months, annualReturn);
      return { goalId: goal.goalId, monthlyAmount: sip };
    });

    // Build month-by-month steps
    const months: MonthlyStep[] = [];
    for (let m = 1; m <= horizonMonths; m++) {
      // Glide path: use the nearest goal's remaining months for asset allocation
      const nearestGoalMonths = Math.min(...goalMonths.map((gm) => Math.max(1, gm - m + 1)));
      const equityPercent = glidePathEquity(nearestGoalMonths, Math.max(...goalMonths));
      const assetAllocation: AssetAllocation = {
        equityPercent,
        debtPercent: 100 - equityPercent,
      };

      const sipAllocations: SipAllocation[] = goalSips.map((gs) => ({
        goalId: gs.goalId,
        monthlyAmount: gs.monthlyAmount,
      }));

      months.push({ month: m, sipAllocations, assetAllocation });
    }

    const roadmap: FireRoadmap = {
      months,
      insuranceGaps,
      taxSavingRecommendations,
      emergencyFundTarget,
      emergencyFundGap,
    };

    roadmapCache.set(profile.userId, roadmap);
    return roadmap;
  }
}

export const firePlannerService = new FirePlannerServiceImpl();

// ─── Event bus subscription ───────────────────────────────────────────────────

eventBus.on('profile.updated', ({ profile }: { userId: string; profile: UserProfile }) => {
  setTimeout(() => {
    firePlannerService.generateRoadmap(profile);
  }, 0);
});
