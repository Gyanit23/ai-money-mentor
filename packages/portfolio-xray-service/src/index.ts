import {
  Portfolio,
  PortfolioAnalysis,
  FundXirr,
  FundOverlap,
  UnderperformingFund,
  RebalancingPlan,
  RebalancingAction,
  UserProfile,
  Transaction,
} from '@ai-money-mentor/types';

// ─── XIRR Calculation ─────────────────────────────────────────────────────────

/**
 * Computes XIRR for a series of cash flows using Newton-Raphson method.
 * cashFlows: array of { date: Date, amount: number }
 *   - Purchases are negative (money out)
 *   - Redemptions/current value are positive (money in)
 */
export function computeXirr(
  cashFlows: { date: Date; amount: number }[]
): number {
  if (cashFlows.length < 2) return 0;

  const dates = cashFlows.map((cf) => cf.date.getTime());
  const amounts = cashFlows.map((cf) => cf.amount);
  const t0 = dates[0];

  function npv(rate: number): number {
    return amounts.reduce((sum, amount, i) => {
      const years = (dates[i] - t0) / (365.25 * 24 * 60 * 60 * 1000);
      return sum + amount / Math.pow(1 + rate, years);
    }, 0);
  }

  function dnpv(rate: number): number {
    return amounts.reduce((sum, amount, i) => {
      const years = (dates[i] - t0) / (365.25 * 24 * 60 * 60 * 1000);
      return sum - years * amount / Math.pow(1 + rate, years + 1);
    }, 0);
  }

  let rate = 0.1;
  for (let i = 0; i < 100; i++) {
    const f = npv(rate);
    const df = dnpv(rate);
    if (Math.abs(df) < 1e-10) break;
    const newRate = rate - f / df;
    if (Math.abs(newRate - rate) < 1e-8) {
      rate = newRate;
      break;
    }
    rate = newRate;
    if (rate < -0.999) rate = -0.999;
  }

  return Math.round(rate * 10000) / 10000; // 4 decimal places
}

// ─── Fund XIRR ────────────────────────────────────────────────────────────────

export function computeFundXirrs(portfolio: Portfolio): FundXirr[] {
  const fundMap = new Map<string, Transaction[]>();

  for (const tx of portfolio.transactions) {
    if (!fundMap.has(tx.isin)) fundMap.set(tx.isin, []);
    fundMap.get(tx.isin)!.push(tx);
  }

  return portfolio.holdings.map((holding) => {
    const txs = fundMap.get(holding.isin) ?? [];
    const cashFlows: { date: Date; amount: number }[] = txs.map((tx) => ({
      date: tx.date,
      amount: tx.type === 'purchase' ? -tx.amount : tx.amount,
    }));

    // Add current value as final positive cash flow
    cashFlows.push({ date: new Date(), amount: holding.currentValue });

    const xirr = cashFlows.length >= 2 ? computeXirr(cashFlows) : 0;

    // Benchmark return: simplified — use category average (12% for equity, 7% for debt)
    const benchmarkReturn = 0.12;
    const underperformancePercent = Math.round((benchmarkReturn - xirr) * 10000) / 10000;

    return {
      fundName: holding.fundName,
      isin: holding.isin,
      xirr,
      benchmarkReturn,
      underperformancePercent,
    };
  });
}

// ─── Fund Overlap ─────────────────────────────────────────────────────────────

/**
 * Identifies fund pairs with overlap > 40%.
 * In this implementation, overlap is simulated based on fund name similarity
 * (in production, this would use actual top-10 holdings data).
 */
export function computeFundOverlaps(portfolio: Portfolio): FundOverlap[] {
  const overlaps: FundOverlap[] = [];
  const holdings = portfolio.holdings;

  for (let i = 0; i < holdings.length; i++) {
    for (let j = i + 1; j < holdings.length; j++) {
      // Simulate overlap: same fund category (simplified by ISIN prefix)
      const isinPrefix1 = holdings[i].isin.slice(0, 4);
      const isinPrefix2 = holdings[j].isin.slice(0, 4);
      const overlapPercent = isinPrefix1 === isinPrefix2 ? 65 : 20;

      if (overlapPercent > 40) {
        overlaps.push({
          fund1: holdings[i].fundName,
          fund2: holdings[j].fundName,
          overlapPercent,
        });
      }
    }
  }

  return overlaps;
}

// ─── Expense Ratio ────────────────────────────────────────────────────────────

export function computeExpenseRatio(portfolio: Portfolio): {
  weightedExpenseRatio: number;
  annualCostDragINR: number;
} {
  const totalValue = portfolio.holdings.reduce((sum, h) => sum + h.currentValue, 0);
  if (totalValue === 0) return { weightedExpenseRatio: 0, annualCostDragINR: 0 };

  const weightedExpenseRatio = portfolio.holdings.reduce((sum, h) => {
    const er = h.expenseRatio ?? 0.01; // default 1% if not provided
    return sum + (er * h.currentValue) / totalValue;
  }, 0);

  const annualCostDragINR = Math.round(weightedExpenseRatio * totalValue);

  return { weightedExpenseRatio, annualCostDragINR };
}

// ─── Rebalancing Plan ─────────────────────────────────────────────────────────

export function generateRebalancingPlan(
  portfolio: Portfolio,
  fundXirrs: FundXirr[],
  riskProfile: 'conservative' | 'moderate' | 'aggressive' = 'moderate'
): RebalancingPlan {
  const actions: RebalancingAction[] = [];

  for (const fx of fundXirrs) {
    const underperformance = fx.benchmarkReturn - fx.xirr;
    if (underperformance > 0.02) {
      actions.push({
        fundName: fx.fundName,
        isin: fx.isin,
        action: underperformance > 0.05 ? 'exit' : 'reduce',
        rationale: `Fund has underperformed its benchmark by ${(underperformance * 100).toFixed(1)}% annualized. Consider switching to a better-performing fund in the same category.`,
      });
    } else if (fx.xirr > fx.benchmarkReturn + 0.02) {
      actions.push({
        fundName: fx.fundName,
        isin: fx.isin,
        action: 'increase',
        rationale: `Fund has outperformed its benchmark by ${((fx.xirr - fx.benchmarkReturn) * 100).toFixed(1)}% annualized. Consider increasing allocation.`,
      });
    }
  }

  return { actions, generatedAt: new Date() };
}

// ─── PortfolioXRayService ─────────────────────────────────────────────────────

export interface PortfolioXRayService {
  analyzePortfolio(portfolio: Portfolio, riskProfile?: 'conservative' | 'moderate' | 'aggressive'): PortfolioAnalysis;
}

export class PortfolioXRayServiceImpl implements PortfolioXRayService {
  analyzePortfolio(
    portfolio: Portfolio,
    riskProfile: 'conservative' | 'moderate' | 'aggressive' = 'moderate'
  ): PortfolioAnalysis {
    const fundXirrs = computeFundXirrs(portfolio);

    // Overall XIRR: weighted by current value
    const totalValue = portfolio.holdings.reduce((sum, h) => sum + h.currentValue, 0);
    const overallXirr =
      totalValue > 0
        ? fundXirrs.reduce((sum, fx) => {
            const holding = portfolio.holdings.find((h) => h.isin === fx.isin);
            const weight = holding ? holding.currentValue / totalValue : 0;
            return sum + fx.xirr * weight;
          }, 0)
        : 0;

    const overlaps = computeFundOverlaps(portfolio);
    const { weightedExpenseRatio, annualCostDragINR } = computeExpenseRatio(portfolio);

    const underperformers: UnderperformingFund[] = fundXirrs
      .filter((fx) => fx.benchmarkReturn - fx.xirr > 0.02)
      .map((fx) => ({
        fundName: fx.fundName,
        isin: fx.isin,
        xirr: fx.xirr,
        benchmarkReturn: fx.benchmarkReturn,
        underperformancePercent: fx.underperformancePercent,
      }));

    const rebalancingPlan = generateRebalancingPlan(portfolio, fundXirrs, riskProfile);

    return {
      overallXirr: Math.round(overallXirr * 10000) / 10000,
      fundXirrs,
      overlaps,
      weightedExpenseRatio,
      annualCostDragINR,
      underperformers,
      rebalancingPlan,
    };
  }
}

export const portfolioXRayService = new PortfolioXRayServiceImpl();
