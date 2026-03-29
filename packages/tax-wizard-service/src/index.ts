import {
  TaxProfile,
  TaxAnalysis,
  UnclaimedDeduction,
  RankedInvestment,
  ManualSalaryInput,
  RiskProfile,
} from '@ai-money-mentor/types';

// ─── constructTaxProfile ──────────────────────────────────────────────────────

export function constructTaxProfile(input: ManualSalaryInput): TaxProfile {
  return {
    basicSalary: input.basicSalary,
    hra: input.hra,
    specialAllowance: input.specialAllowance,
    otherAllowances: input.otherAllowances,
    tdsDeducted: 0,
    declaredDeductions: input.declaredDeductions ?? [],
    financialYear: input.financialYear,
  };
}

// ─── Tax Regime Computation ───────────────────────────────────────────────────

/**
 * Computes income tax under the old regime (FY 2024-25 slabs).
 * Applies standard deduction of ₹50,000 and declared deductions.
 */
export function computeOldRegimeTax(profile: TaxProfile): number {
  const grossSalary =
    profile.basicSalary +
    profile.hra +
    profile.specialAllowance +
    profile.otherAllowances;

  // Standard deduction
  let taxableIncome = Math.max(0, grossSalary - 50_000);

  // Apply declared deductions
  const deductionCaps: Record<string, number> = {
    '80C': 150_000,
    '80D': 50_000,
    '80CCD': 50_000,
    '80CCD(1B)': 50_000,
    LTA: 50_000,
  };

  for (const d of profile.declaredDeductions) {
    const cap = deductionCaps[d.section] ?? d.amount;
    taxableIncome = Math.max(0, taxableIncome - Math.min(d.amount, cap));
  }

  // HRA exemption (simplified: 40% of basic for non-metro)
  if (profile.hra > 0) {
    const hraExemption = Math.min(profile.hra, profile.basicSalary * 0.4);
    taxableIncome = Math.max(0, taxableIncome - hraExemption);
  }

  return applyOldSlabs(taxableIncome);
}

function applyOldSlabs(income: number): number {
  if (income <= 250_000) return 0;
  if (income <= 500_000) return (income - 250_000) * 0.05;
  if (income <= 1_000_000) return 12_500 + (income - 500_000) * 0.2;
  return 112_500 + (income - 1_000_000) * 0.3;
}

/**
 * Computes income tax under the new regime (FY 2024-25 slabs).
 * Standard deduction of ₹75,000; no other deductions.
 */
export function computeNewRegimeTax(profile: TaxProfile): number {
  const grossSalary =
    profile.basicSalary +
    profile.hra +
    profile.specialAllowance +
    profile.otherAllowances;

  const taxableIncome = Math.max(0, grossSalary - 75_000);
  return applyNewSlabs(taxableIncome);
}

function applyNewSlabs(income: number): number {
  if (income <= 300_000) return 0;
  if (income <= 700_000) return (income - 300_000) * 0.05;
  if (income <= 1_000_000) return 20_000 + (income - 700_000) * 0.1;
  if (income <= 1_200_000) return 50_000 + (income - 1_000_000) * 0.15;
  if (income <= 1_500_000) return 80_000 + (income - 1_200_000) * 0.2;
  return 140_000 + (income - 1_500_000) * 0.3;
}

// ─── Unclaimed Deduction Detection ───────────────────────────────────────────

function claimedAmount(profile: TaxProfile, section: string): number {
  return profile.declaredDeductions
    .filter((d) => d.section === section)
    .reduce((sum, d) => sum + d.amount, 0);
}

function rankedInvestments(
  section: string,
  riskProfile: RiskProfile
): RankedInvestment[] {
  const options: Record<string, RankedInvestment[]> = {
    '80C': [
      { name: 'ELSS Mutual Fund', rank: riskProfile === 'aggressive' ? 1 : riskProfile === 'moderate' ? 1 : 3, rationale: 'Highest returns among 80C options; 3-year lock-in.' },
      { name: 'PPF', rank: riskProfile === 'conservative' ? 1 : 2, rationale: 'Government-backed, tax-free returns; 15-year lock-in.' },
      { name: 'NSC', rank: 3, rationale: 'Fixed returns, 5-year lock-in, suitable for conservative investors.' },
    ],
    '80D': [
      { name: 'Health Insurance Premium', rank: 1, rationale: 'Mandatory for coverage; premium qualifies for 80D deduction.' },
    ],
    '80CCD(1B)': [
      { name: 'NPS Tier-1 Contribution', rank: 1, rationale: 'Additional ₹50,000 deduction over 80C limit; market-linked returns.' },
    ],
    HRA: [
      { name: 'Rent Receipts', rank: 1, rationale: 'Submit rent receipts to HR to claim HRA exemption.' },
    ],
    LTA: [
      { name: 'Leave Travel Allowance', rank: 1, rationale: 'Submit travel bills for domestic travel to claim LTA exemption.' },
    ],
  };

  const investments = (options[section] ?? []).sort((a, b) => a.rank - b.rank);
  return investments.map((inv, idx) => ({ ...inv, rank: idx + 1 }));
}

export function detectUnclaimedDeductions(
  profile: TaxProfile,
  riskProfile: RiskProfile = 'moderate'
): UnclaimedDeduction[] {
  const unclaimed: UnclaimedDeduction[] = [];

  const grossSalary =
    profile.basicSalary + profile.hra + profile.specialAllowance + profile.otherAllowances;

  // 80C
  const claimed80C = claimedAmount(profile, '80C');
  if (claimed80C < 150_000 && grossSalary > 250_000) {
    const potentialSaving = Math.min(150_000 - claimed80C, 150_000) * 0.3; // approx 30% bracket
    unclaimed.push({
      section: '80C',
      maxEligible: 150_000,
      currentlyClaimed: claimed80C,
      potentialSaving,
      recommendedInvestments: rankedInvestments('80C', riskProfile),
    });
  }

  // 80D
  const claimed80D = claimedAmount(profile, '80D');
  if (claimed80D < 25_000 && grossSalary > 250_000) {
    unclaimed.push({
      section: '80D',
      maxEligible: 25_000,
      currentlyClaimed: claimed80D,
      potentialSaving: (25_000 - claimed80D) * 0.3,
      recommendedInvestments: rankedInvestments('80D', riskProfile),
    });
  }

  // 80CCD(1B)
  const claimed80CCD = claimedAmount(profile, '80CCD(1B)');
  if (claimed80CCD < 50_000 && grossSalary > 250_000) {
    unclaimed.push({
      section: '80CCD(1B)',
      maxEligible: 50_000,
      currentlyClaimed: claimed80CCD,
      potentialSaving: (50_000 - claimed80CCD) * 0.3,
      recommendedInvestments: rankedInvestments('80CCD(1B)', riskProfile),
    });
  }

  // HRA — only if hra > 0
  if (profile.hra > 0) {
    const claimedHRA = claimedAmount(profile, 'HRA');
    const hraExemption = Math.min(profile.hra, profile.basicSalary * 0.4);
    if (claimedHRA < hraExemption) {
      unclaimed.push({
        section: 'HRA',
        maxEligible: hraExemption,
        currentlyClaimed: claimedHRA,
        potentialSaving: (hraExemption - claimedHRA) * 0.3,
        recommendedInvestments: rankedInvestments('HRA', riskProfile),
      });
    }
  }

  // LTA
  const claimedLTA = claimedAmount(profile, 'LTA');
  if (claimedLTA === 0 && grossSalary > 250_000) {
    unclaimed.push({
      section: 'LTA',
      maxEligible: 50_000,
      currentlyClaimed: 0,
      potentialSaving: 50_000 * 0.3,
      recommendedInvestments: rankedInvestments('LTA', riskProfile),
    });
  }

  return unclaimed;
}

// ─── analyzeTax ───────────────────────────────────────────────────────────────

export function analyzeTax(
  profile: TaxProfile,
  riskProfile: RiskProfile = 'moderate'
): TaxAnalysis {
  const oldRegimeTax = computeOldRegimeTax(profile);
  const newRegimeTax = computeNewRegimeTax(profile);
  const recommendedRegime = oldRegimeTax <= newRegimeTax ? 'old' : 'new';
  const regimeSaving = Math.abs(oldRegimeTax - newRegimeTax);
  const unclaimedDeductions = detectUnclaimedDeductions(profile, riskProfile);

  return {
    oldRegimeTax,
    newRegimeTax,
    recommendedRegime,
    regimeSaving,
    unclaimedDeductions,
  };
}
