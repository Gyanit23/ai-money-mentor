import { EventEmitter } from 'events';
import {
  UserProfile,
  HealthScoreResult,
  DimensionScore,
  Recommendation,
} from '@ai-money-mentor/types';

// Re-export eventBus from profile-service so other packages can subscribe
export { eventBus } from '@ai-money-mentor/profile-service';

// ─── In-memory cache (Redis simulation) ──────────────────────────────────────

const scoreCache = new Map<string, HealthScoreResult>();

// ─── Dimension weights (must sum to 1.0) ─────────────────────────────────────

const WEIGHTS = {
  emergencyPreparedness: 0.20,
  insuranceCoverage: 0.15,
  investmentDiversification: 0.20,
  debtHealth: 0.15,
  taxEfficiency: 0.15,
  retirementReadiness: 0.15,
} as const;

// ─── Scoring helpers ──────────────────────────────────────────────────────────

function clamp(value: number, min = 0, max = 100): number {
  return Math.max(min, Math.min(max, value));
}

function rec(
  dimensionId: string,
  text: string,
  priority: 'high' | 'medium' | 'low' = 'medium'
): Recommendation {
  return { dimensionId, text, priority };
}

// ─── Emergency Preparedness ───────────────────────────────────────────────────
// Score based on months of expenses covered by liquid savings.
// 6+ months → 100, 3–6 months → 40–100, 0–3 months → 0–40

function scoreEmergencyPreparedness(profile: UserProfile): DimensionScore {
  const monthsCovered =
    profile.monthlyExpenses > 0
      ? profile.liquidSavings / profile.monthlyExpenses
      : 0;

  let score: number;
  if (monthsCovered >= 6) {
    score = 100;
  } else if (monthsCovered >= 3) {
    score = 40 + ((monthsCovered - 3) / 3) * 60;
  } else {
    score = (monthsCovered / 3) * 40;
  }
  score = clamp(Math.round(score));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    recommendations.push(
      rec(
        'emergencyPreparedness',
        `Build an emergency fund covering at least 3 months of expenses (₹${(profile.monthlyExpenses * 3).toLocaleString('en-IN')}). Start by setting aside 10% of your monthly income.`,
        'high'
      )
    );
  }

  const explanation =
    monthsCovered >= 6
      ? `Your liquid savings cover ${monthsCovered.toFixed(1)} months of expenses — excellent emergency preparedness.`
      : monthsCovered >= 3
      ? `Your liquid savings cover ${monthsCovered.toFixed(1)} months of expenses. Aim for 6 months for full security.`
      : `Your liquid savings cover only ${monthsCovered.toFixed(1)} months of expenses. Building an emergency fund is a top priority.`;

  return { score, weight: WEIGHTS.emergencyPreparedness, explanation, recommendations };
}

// ─── Insurance Coverage ───────────────────────────────────────────────────────
// Life insurance: target = 10× annual income. Health insurance: target = ₹5,00,000.
// Score = average of life and health coverage ratios, capped at 100.

function scoreInsuranceCoverage(profile: UserProfile): DimensionScore {
  const annualIncome = profile.monthlyIncome * 12;
  const lifeTarget = annualIncome * 10;
  const healthTarget = 500_000;

  const lifeRatio =
    lifeTarget > 0
      ? profile.insuranceCoverage.lifeInsuranceCoverAmount / lifeTarget
      : 1;
  const healthRatio =
    healthTarget > 0
      ? profile.insuranceCoverage.healthInsuranceCoverAmount / healthTarget
      : 1;

  const score = clamp(Math.round(((lifeRatio + healthRatio) / 2) * 100));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    const lifeGap = Math.max(0, lifeTarget - profile.insuranceCoverage.lifeInsuranceCoverAmount);
    const healthGap = Math.max(0, healthTarget - profile.insuranceCoverage.healthInsuranceCoverAmount);
    if (lifeGap > 0) {
      recommendations.push(
        rec(
          'insuranceCoverage',
          `Increase your life insurance cover by ₹${lifeGap.toLocaleString('en-IN')} to reach the recommended 10× annual income (₹${lifeTarget.toLocaleString('en-IN')}).`,
          'high'
        )
      );
    }
    if (healthGap > 0) {
      recommendations.push(
        rec(
          'insuranceCoverage',
          `Increase your health insurance cover to at least ₹5,00,000. Current gap: ₹${healthGap.toLocaleString('en-IN')}.`,
          'high'
        )
      );
    }
    if (recommendations.length === 0) {
      recommendations.push(
        rec('insuranceCoverage', 'Review your insurance coverage to ensure adequate protection.', 'medium')
      );
    }
  }

  const explanation =
    score >= 80
      ? 'Your insurance coverage is strong — both life and health policies are well-funded.'
      : score >= 40
      ? 'Your insurance coverage is partial. Consider increasing your life or health cover to close the gap.'
      : 'Your insurance coverage is significantly below recommended levels. Prioritize getting adequate life and health insurance.';

  return { score, weight: WEIGHTS.insuranceCoverage, explanation, recommendations };
}

// ─── Investment Diversification ───────────────────────────────────────────────
// Proxy: ratio of existingInvestmentValue to annual income.
// ≥ 3× annual income → 100, 1–3× → 40–100, 0–1× → 0–40.

function scoreInvestmentDiversification(profile: UserProfile): DimensionScore {
  const annualIncome = profile.monthlyIncome * 12;
  const ratio = annualIncome > 0 ? profile.existingInvestmentValue / annualIncome : 0;

  let score: number;
  if (ratio >= 3) {
    score = 100;
  } else if (ratio >= 1) {
    score = 40 + ((ratio - 1) / 2) * 60;
  } else {
    score = ratio * 40;
  }
  score = clamp(Math.round(score));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    recommendations.push(
      rec(
        'investmentDiversification',
        'Start a diversified SIP across equity mutual funds, debt funds, and gold to build a balanced portfolio. Aim to invest at least 20% of your monthly income.',
        'high'
      )
    );
  }

  const explanation =
    score >= 80
      ? `Your investment portfolio (₹${profile.existingInvestmentValue.toLocaleString('en-IN')}) is well-diversified relative to your income.`
      : score >= 40
      ? `Your investments are growing but there is room to diversify further. Consider adding more asset classes.`
      : `Your investment portfolio is small relative to your income. Starting or increasing SIPs will improve long-term wealth creation.`;

  return { score, weight: WEIGHTS.investmentDiversification, explanation, recommendations };
}

// ─── Debt Health ──────────────────────────────────────────────────────────────
// Proxy: expenses-to-income ratio as a debt burden indicator.
// expenses/income ≤ 0.4 → 100, 0.4–0.7 → 40–100, > 0.7 → 0–40.

function scoreDebtHealth(profile: UserProfile): DimensionScore {
  const ratio =
    profile.monthlyIncome > 0
      ? profile.monthlyExpenses / profile.monthlyIncome
      : 1;

  let score: number;
  if (ratio <= 0.4) {
    score = 100;
  } else if (ratio <= 0.7) {
    score = 100 - ((ratio - 0.4) / 0.3) * 60;
  } else {
    score = Math.max(0, 40 - ((ratio - 0.7) / 0.3) * 40);
  }
  score = clamp(Math.round(score));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    recommendations.push(
      rec(
        'debtHealth',
        'Your expenses are high relative to your income. Focus on reducing discretionary spending and paying down high-interest debt first (avalanche method).',
        'high'
      )
    );
  }

  const explanation =
    score >= 80
      ? `Your expense-to-income ratio is healthy at ${(ratio * 100).toFixed(0)}%, leaving good room for savings and investments.`
      : score >= 40
      ? `Your expense-to-income ratio is ${(ratio * 100).toFixed(0)}%. Reducing expenses or increasing income will improve your debt health.`
      : `Your expense-to-income ratio is ${(ratio * 100).toFixed(0)}%, which is high. Addressing this is critical to financial stability.`;

  return { score, weight: WEIGHTS.debtHealth, explanation, recommendations };
}

// ─── Tax Efficiency ───────────────────────────────────────────────────────────
// Proxy: savings rate (income − expenses) / income.
// ≥ 30% savings rate → 100, 10–30% → 40–100, < 10% → 0–40.

function scoreTaxEfficiency(profile: UserProfile): DimensionScore {
  const savingsRate =
    profile.monthlyIncome > 0
      ? Math.max(0, (profile.monthlyIncome - profile.monthlyExpenses) / profile.monthlyIncome)
      : 0;

  let score: number;
  if (savingsRate >= 0.3) {
    score = 100;
  } else if (savingsRate >= 0.1) {
    score = 40 + ((savingsRate - 0.1) / 0.2) * 60;
  } else {
    score = (savingsRate / 0.1) * 40;
  }
  score = clamp(Math.round(score));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    recommendations.push(
      rec(
        'taxEfficiency',
        'Maximize tax-saving investments under Section 80C (up to ₹1,50,000), 80D (health insurance), and NPS 80CCD(1B) to reduce your tax liability and increase effective savings.',
        'high'
      )
    );
  }

  const explanation =
    score >= 80
      ? `Your savings rate of ${(savingsRate * 100).toFixed(0)}% is excellent, giving you strong capacity for tax-efficient investments.`
      : score >= 40
      ? `Your savings rate is ${(savingsRate * 100).toFixed(0)}%. Utilizing available tax deductions (80C, 80D, NPS) can improve your take-home savings.`
      : `Your savings rate is ${(savingsRate * 100).toFixed(0)}%, which limits tax-saving opportunities. Focus on increasing income or reducing expenses.`;

  return { score, weight: WEIGHTS.taxEfficiency, explanation, recommendations };
}

// ─── Retirement Readiness ─────────────────────────────────────────────────────
// Proxy: existingInvestmentValue vs. target corpus (25× annual expenses, the FIRE number).
// ≥ 100% of target → 100, 25–100% → 40–100, < 25% → 0–40.

function scoreRetirementReadiness(profile: UserProfile): DimensionScore {
  const annualExpenses = profile.monthlyExpenses * 12;
  const fireTarget = annualExpenses * 25; // 4% withdrawal rule
  const ratio = fireTarget > 0 ? profile.existingInvestmentValue / fireTarget : 0;

  let score: number;
  if (ratio >= 1) {
    score = 100;
  } else if (ratio >= 0.25) {
    score = 40 + ((ratio - 0.25) / 0.75) * 60;
  } else {
    score = (ratio / 0.25) * 40;
  }
  score = clamp(Math.round(score));

  const recommendations: Recommendation[] = [];
  if (score < 40) {
    recommendations.push(
      rec(
        'retirementReadiness',
        `Your retirement corpus target is ₹${fireTarget.toLocaleString('en-IN')} (25× annual expenses). Start or increase SIP contributions toward retirement-focused funds like NPS or ELSS.`,
        'high'
      )
    );
  }

  const explanation =
    score >= 80
      ? `You have accumulated ${(ratio * 100).toFixed(0)}% of your retirement target — you are on a strong path to financial independence.`
      : score >= 40
      ? `You have accumulated ${(ratio * 100).toFixed(0)}% of your retirement target (₹${fireTarget.toLocaleString('en-IN')}). Consistent SIP contributions will close the gap.`
      : `Your retirement savings cover only ${(ratio * 100).toFixed(0)}% of the recommended target. Starting early and investing regularly is key.`;

  return { score, weight: WEIGHTS.retirementReadiness, explanation, recommendations };
}

// ─── HealthScoreService ───────────────────────────────────────────────────────

export interface HealthScoreService {
  computeScore(profile: UserProfile): HealthScoreResult;
}

export class HealthScoreServiceImpl implements HealthScoreService {
  computeScore(profile: UserProfile): HealthScoreResult {
    const emergencyPreparedness = scoreEmergencyPreparedness(profile);
    const insuranceCoverage = scoreInsuranceCoverage(profile);
    const investmentDiversification = scoreInvestmentDiversification(profile);
    const debtHealth = scoreDebtHealth(profile);
    const taxEfficiency = scoreTaxEfficiency(profile);
    const retirementReadiness = scoreRetirementReadiness(profile);

    const dimensions = {
      emergencyPreparedness,
      insuranceCoverage,
      investmentDiversification,
      debtHealth,
      taxEfficiency,
      retirementReadiness,
    };

    // Weighted sum → overall score
    const weightedSum = Object.values(dimensions).reduce(
      (acc, d) => acc + d.score * d.weight,
      0
    );
    const overallScore = clamp(Math.round(weightedSum));

    // Aggregate all dimension recommendations into top-level list
    const recommendations: Recommendation[] = Object.values(dimensions).flatMap(
      (d) => d.recommendations
    );

    const result: HealthScoreResult = {
      overallScore,
      dimensions,
      recommendations,
      computedAt: new Date(),
    };

    // Cache result
    scoreCache.set(profile.userId, result);

    return result;
  }
}

export const healthScoreService = new HealthScoreServiceImpl();

// ─── Event bus subscription — recompute on profile.updated ───────────────────

import { eventBus as profileEventBus } from '@ai-money-mentor/profile-service';

profileEventBus.on(
  'profile.updated',
  ({ profile }: { userId: string; profile: UserProfile }) => {
    // Recompute within 5 seconds (immediate in this in-memory implementation)
    setTimeout(() => {
      healthScoreService.computeScore(profile);
    }, 0);
  }
);
