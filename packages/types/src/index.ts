// ─── User Profile ────────────────────────────────────────────────────────────

export type RiskProfile = 'conservative' | 'moderate' | 'aggressive';

export interface Goal {
  goalId: string;
  name: string;
  targetAmount: number;          // INR
  targetDate: Date;
  expectedAnnualReturn?: number; // decimal, e.g. 0.12 for 12%
}

export interface InsuranceCoverage {
  lifeInsuranceCoverAmount: number;   // INR
  healthInsuranceCoverAmount: number; // INR
}

export interface UserProfile {
  userId: string;
  age: number;                        // mandatory
  monthlyIncome: number;              // mandatory, INR
  monthlyExpenses: number;            // mandatory, INR
  existingInvestmentValue: number;    // mandatory, INR
  goals: Goal[];                      // mandatory, min 1
  riskProfile: RiskProfile;           // derived from onboarding quiz
  liquidSavings: number;              // INR
  insuranceCoverage: InsuranceCoverage;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateProfileInput {
  age: number;
  monthlyIncome: number;
  monthlyExpenses: number;
  existingInvestmentValue: number;
  goals: Goal[];
  liquidSavings?: number;
  insuranceCoverage?: InsuranceCoverage;
  riskAssessmentAnswers?: number[];
}

// ─── Health Score ─────────────────────────────────────────────────────────────

export interface Recommendation {
  dimensionId: string;
  text: string;
  priority: 'high' | 'medium' | 'low';
}

export interface DimensionScore {
  score: number;          // 0–100
  weight: number;         // fraction, all weights sum to 1
  explanation: string;    // plain-language English
  recommendations: Recommendation[];
}

export interface HealthScoreResult {
  overallScore: number;   // 0–100
  dimensions: {
    emergencyPreparedness: DimensionScore;
    insuranceCoverage: DimensionScore;
    investmentDiversification: DimensionScore;
    debtHealth: DimensionScore;
    taxEfficiency: DimensionScore;
    retirementReadiness: DimensionScore;
  };
  recommendations: Recommendation[];
  computedAt: Date;
}

// ─── FIRE Roadmap ─────────────────────────────────────────────────────────────

export interface SipAllocation {
  goalId: string;
  monthlyAmount: number;  // INR
}

export interface AssetAllocation {
  equityPercent: number;
  debtPercent: number;
}

export interface MonthlyStep {
  month: number;           // 1-indexed from today
  sipAllocations: SipAllocation[];
  assetAllocation: AssetAllocation;
}

export interface InsuranceGap {
  type: 'life' | 'health';
  currentCoverage: number;
  recommendedCoverage: number;
  gap: number;
}

export interface TaxSavingRecommendation {
  section: '80C' | '80D' | '80CCD';
  description: string;
  maxBenefit: number;  // INR
}

export interface FireRoadmap {
  months: MonthlyStep[];
  insuranceGaps: InsuranceGap[];
  taxSavingRecommendations: TaxSavingRecommendation[];
  emergencyFundTarget: number;   // INR
  emergencyFundGap: number;      // INR
}

// ─── Tax ──────────────────────────────────────────────────────────────────────

export interface Deduction {
  section: string;   // e.g. "80C", "80D"
  amount: number;    // INR
  description: string;
}

export interface ManualSalaryInput {
  basicSalary: number;
  hra: number;
  specialAllowance: number;
  otherAllowances: number;
  declaredDeductions?: Deduction[];
  financialYear: string;
}

export interface TaxProfile {
  basicSalary: number;
  hra: number;
  specialAllowance: number;
  otherAllowances: number;
  tdsDeducted: number;
  declaredDeductions: Deduction[];
  financialYear: string;  // e.g. "2024-25"
}

export interface RankedInvestment {
  name: string;
  rank: number;
  rationale: string;
}

export interface UnclaimedDeduction {
  section: string;
  maxEligible: number;
  currentlyClaimed: number;
  potentialSaving: number;
  recommendedInvestments: RankedInvestment[];
}

export interface TaxAnalysis {
  oldRegimeTax: number;
  newRegimeTax: number;
  recommendedRegime: 'old' | 'new';
  regimeSaving: number;           // INR difference
  unclaimedDeductions: UnclaimedDeduction[];
}

// ─── Portfolio ────────────────────────────────────────────────────────────────

export interface FundHolding {
  fundName: string;
  isin: string;
  unitsHeld: number;
  nav: number;          // INR per unit
  currentValue: number; // INR
  expenseRatio?: number; // decimal, e.g. 0.01 for 1%
}

export interface Transaction {
  fundName: string;
  isin: string;
  date: Date;
  type: 'purchase' | 'redemption' | 'dividend';
  units: number;
  nav: number;
  amount: number;  // INR
}

export interface Portfolio {
  statementType: 'CAMS' | 'KFintech';
  generatedAt: Date;
  holdings: FundHolding[];
  transactions: Transaction[];
}

export interface FundXirr {
  fundName: string;
  isin: string;
  xirr: number;
  benchmarkReturn: number;
  underperformancePercent: number;
}

export interface FundOverlap {
  fund1: string;
  fund2: string;
  overlapPercent: number;
}

export interface UnderperformingFund {
  fundName: string;
  isin: string;
  xirr: number;
  benchmarkReturn: number;
  underperformancePercent: number;
}

export interface RebalancingAction {
  fundName: string;
  isin: string;
  action: 'increase' | 'reduce' | 'exit';
  rationale: string;
}

export interface RebalancingPlan {
  actions: RebalancingAction[];
  generatedAt: Date;
}

export interface PortfolioAnalysis {
  overallXirr: number;
  fundXirrs: FundXirr[];
  overlaps: FundOverlap[];
  weightedExpenseRatio: number;
  annualCostDragINR: number;
  underperformers: UnderperformingFund[];
  rebalancingPlan: RebalancingPlan;
}

// ─── Couples Planner ──────────────────────────────────────────────────────────

export interface JointSession {
  sessionCode: string;
  partner1UserId: string;
  partner2UserId: string;
  createdAt: Date;
  status: 'pending' | 'active';
}

export interface HraOptimization {
  partner1HraClaim: number;
  partner2HraClaim: number;
  combinedTaxSaving: number;
}

export interface NpsContributionSplit {
  partner1Contribution: number;
  partner2Contribution: number;
  combinedTaxSaving: number;
}

export interface SipAllocationSplit {
  partner1Allocations: SipAllocation[];
  partner2Allocations: SipAllocation[];
}

export interface InsuranceRecommendation {
  recommendedType: 'joint' | 'individual';
  totalPremium: number;
  rationale: string;
}

export interface JointPlan {
  combinedNetWorth: number;
  hraOptimization: HraOptimization;
  npsContributionSplit: NpsContributionSplit;
  sipAllocationSplit: SipAllocationSplit;
  insuranceRecommendation: InsuranceRecommendation;
  computedAt: Date;
}

// ─── Life Event Advisor ───────────────────────────────────────────────────────

export type LifeEventType = 'bonus' | 'inheritance' | 'marriage' | 'new_baby';

export interface BonusDetails { bonusAmount: number; }
export interface InheritanceDetails { inheritanceValue: number; assetType: string; }
export interface MarriageDetails { partnerIncome: number; partnerAge: number; }
export interface NewBabyDetails { childBirthYear: number; }

export interface LifeEvent {
  type: LifeEventType;
  details: BonusDetails | InheritanceDetails | MarriageDetails | NewBabyDetails;
}

export interface PrioritizedAction {
  rank: number;
  category: string;
  description: string;
  estimatedImpact: string;
}

export interface ActionPlan {
  lifeEvent: LifeEventType;
  actions: PrioritizedAction[];
  generatedAt: Date;
}
