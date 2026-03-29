import {
  UserProfile,
  LifeEvent,
  LifeEventType,
  ActionPlan,
  PrioritizedAction,
  BonusDetails,
  InheritanceDetails,
  MarriageDetails,
  NewBabyDetails,
  RiskProfile,
} from '@ai-money-mentor/types';

// ─── Helpers ──────────────────────────────────────────────────────────────────

function action(
  rank: number,
  category: string,
  description: string,
  estimatedImpact: string
): PrioritizedAction {
  return { rank, category, description, estimatedImpact };
}

function inr(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

// ─── Bonus Plan ───────────────────────────────────────────────────────────────

function generateBonusPlan(
  profile: UserProfile,
  details: BonusDetails
): PrioritizedAction[] {
  const { bonusAmount } = details;
  const emergencyGap = Math.max(0, profile.monthlyExpenses * 6 - profile.liquidSavings);
  const actions: PrioritizedAction[] = [];

  if (profile.riskProfile === 'conservative') {
    // Conservative: debt repayment first, then emergency fund, then SIP
    actions.push(action(1, 'Debt Repayment', `Allocate ${inr(Math.round(bonusAmount * 0.5))} toward high-interest debt repayment.`, 'Reduces interest burden immediately.'));
    actions.push(action(2, 'Emergency Fund', `Top up emergency fund with ${inr(Math.min(emergencyGap, Math.round(bonusAmount * 0.3)))}.`, `Closes emergency fund gap of ${inr(emergencyGap)}.`));
    actions.push(action(3, 'SIP Increase', `Invest remaining ${inr(Math.round(bonusAmount * 0.2))} as a lump sum in debt mutual funds.`, 'Builds corpus with low risk.'));
  } else if (profile.riskProfile === 'moderate') {
    actions.push(action(1, 'Emergency Fund', `Top up emergency fund with ${inr(Math.min(emergencyGap, Math.round(bonusAmount * 0.3)))}.`, `Closes emergency fund gap of ${inr(emergencyGap)}.`));
    actions.push(action(2, 'Debt Repayment', `Allocate ${inr(Math.round(bonusAmount * 0.3))} toward high-interest debt.`, 'Reduces interest burden.'));
    actions.push(action(3, 'SIP Increase', `Invest ${inr(Math.round(bonusAmount * 0.4))} in a balanced mix of equity and debt funds.`, 'Grows wealth with moderate risk.'));
  } else {
    // Aggressive: SIP first, then emergency fund, then debt
    actions.push(action(1, 'SIP Increase', `Invest ${inr(Math.round(bonusAmount * 0.6))} in equity mutual funds (ELSS/flexi-cap).`, 'Maximizes long-term wealth creation.'));
    actions.push(action(2, 'Emergency Fund', `Top up emergency fund with ${inr(Math.min(emergencyGap, Math.round(bonusAmount * 0.2)))}.`, `Closes emergency fund gap of ${inr(emergencyGap)}.`));
    actions.push(action(3, 'Debt Repayment', `Allocate ${inr(Math.round(bonusAmount * 0.2))} toward debt repayment.`, 'Reduces interest burden.'));
  }

  return actions;
}

// ─── Inheritance Plan ─────────────────────────────────────────────────────────

function generateInheritancePlan(
  profile: UserProfile,
  details: InheritanceDetails
): PrioritizedAction[] {
  const { inheritanceValue, assetType } = details;
  return [
    action(1, 'Tax Implications', `Inherited ${assetType} worth ${inr(inheritanceValue)}. In India, inheritance is not taxed, but any income generated from it (rent, interest, capital gains) will be taxable in your hands. Consult a CA for asset-specific advice.`, 'Avoids unexpected tax liability.'),
    action(2, 'Portfolio Rebalancing', `Integrate ${inr(inheritanceValue)} into your existing portfolio. Rebalance to maintain your target asset allocation aligned with your ${profile.riskProfile} risk profile.`, 'Maintains portfolio alignment with goals.'),
    action(3, 'Goal Acceleration', `Allocate a portion toward your highest-priority goal to accelerate its target date.`, `Can reduce SIP requirement for existing goals.`),
    action(4, 'Emergency Fund', `If your emergency fund is below 6 months of expenses (${inr(profile.monthlyExpenses * 6)}), top it up first.`, 'Ensures financial safety net.'),
  ];
}

// ─── Marriage Plan ────────────────────────────────────────────────────────────

function generateMarriagePlan(
  profile: UserProfile,
  details: MarriageDetails
): PrioritizedAction[] {
  const { partnerIncome, partnerAge } = details;
  const combinedIncome = profile.monthlyIncome + partnerIncome;
  return [
    action(1, 'HRA Optimization', `With combined monthly income of ${inr(combinedIncome)}, evaluate which partner should claim HRA exemption. The partner paying higher rent relative to their basic salary gets a larger exemption.`, 'Reduces combined tax liability.'),
    action(2, 'Insurance Review', `Evaluate joint vs. individual health insurance. A family floater plan is often more cost-effective. Also review life insurance — each partner should have cover of at least 10× their annual income.`, 'Ensures adequate coverage at optimal cost.'),
    action(3, 'Combined Net Worth Tracker', `Start tracking combined assets and liabilities. Current combined monthly income: ${inr(combinedIncome)}.`, 'Provides a unified view of financial health.'),
    action(4, 'Joint Goal Planning', `Set shared financial goals (home purchase, travel, retirement). Split SIP contributions across both accounts for tax efficiency.`, 'Optimizes tax efficiency across both incomes.'),
    action(5, 'NPS Matching', `Both partners contributing to NPS can each claim ₹50,000 under 80CCD(1B), doubling the household tax benefit.`, `Potential combined tax saving of ${inr(100_000)}.`),
  ];
}

// ─── New Baby Plan ────────────────────────────────────────────────────────────

function generateNewBabyPlan(
  profile: UserProfile,
  details: NewBabyDetails
): PrioritizedAction[] {
  const { childBirthYear } = details;
  const educationTargetYear = childBirthYear + 18;
  const currentYear = new Date().getFullYear();
  const yearsToEducation = Math.max(1, educationTargetYear - currentYear);
  // Estimated education corpus: ₹25 lakhs in today's money, inflated at 8%
  const educationCorpus = Math.round(2_500_000 * Math.pow(1.08, yearsToEducation));

  return [
    action(1, 'Education Corpus', `Start a dedicated SIP for your child's higher education. Target corpus by ${educationTargetYear}: ${inr(educationCorpus)} (assuming 8% education inflation). Invest in equity mutual funds for the long horizon.`, `${yearsToEducation} years to build the corpus.`),
    action(2, 'Term Insurance Increase', `Increase your term life insurance cover to account for the new dependent. Recommended additional cover: at least ${inr(profile.monthlyExpenses * 12 * 20)} (20 years of expenses).`, 'Protects child\'s financial future.'),
    action(3, 'Health Insurance', `Add the child to your family floater health insurance plan. Ensure the sum insured is at least ₹10,00,000.`, 'Covers medical expenses for the child.'),
    action(4, 'Emergency Fund Top-up', `With a new dependent, increase your emergency fund target to 9 months of expenses: ${inr(profile.monthlyExpenses * 9)}.`, 'Provides additional buffer for unexpected expenses.'),
  ];
}

// ─── LifeEventAdvisorService ──────────────────────────────────────────────────

export interface LifeEventAdvisorService {
  generatePlan(profile: UserProfile, event: LifeEvent): ActionPlan;
}

export class LifeEventAdvisorServiceImpl implements LifeEventAdvisorService {
  generatePlan(profile: UserProfile, event: LifeEvent): ActionPlan {
    let actions: PrioritizedAction[];

    switch (event.type) {
      case 'bonus':
        actions = generateBonusPlan(profile, event.details as BonusDetails);
        break;
      case 'inheritance':
        actions = generateInheritancePlan(profile, event.details as InheritanceDetails);
        break;
      case 'marriage':
        actions = generateMarriagePlan(profile, event.details as MarriageDetails);
        break;
      case 'new_baby':
        actions = generateNewBabyPlan(profile, event.details as NewBabyDetails);
        break;
      default: {
        const err = new Error(`Unsupported life event type: "${(event as any).type}". Supported types: bonus, inheritance, marriage, new_baby`) as any;
        err.code = 'INVALID_EVENT_TYPE';
        err.supportedTypes = ['bonus', 'inheritance', 'marriage', 'new_baby'];
        throw err;
      }
    }

    return {
      lifeEvent: event.type,
      actions,
      generatedAt: new Date(),
    };
  }
}

export const lifeEventAdvisorService = new LifeEventAdvisorServiceImpl();
