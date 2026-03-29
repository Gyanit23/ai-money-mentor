import fc from 'fast-check';
import { PortfolioXRayServiceImpl, computeExpenseRatio, computeFundOverlaps } from './index';
import { parsePortfolioStatement } from '@ai-money-mentor/parser-service';
import { printPortfolio } from '@ai-money-mentor/pretty-printer-service';
import { Portfolio, FundHolding, Transaction } from '@ai-money-mentor/types';

const service = new PortfolioXRayServiceImpl();

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const arbitraryHolding = (): fc.Arbitrary<FundHolding> =>
  fc.record({
    fundName: fc.stringOf(
      fc.constantFrom('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','a','b','c','d','e','f','g','h','i','j','k','l','m','n','o','p','q','r','s','t','u','v','w','x','y','z',' '),
      { minLength: 3, maxLength: 20 }
    ).filter(s => s.trim() === s && s.trim().length > 0),
    isin: fc.stringOf(fc.constantFrom('A','B','C','D','E','F','G','H','I','J','K','L','M','N','O','P','Q','R','S','T','U','V','W','X','Y','Z','0','1','2','3','4','5','6','7','8','9'), { minLength: 12, maxLength: 12 }),
    unitsHeld: fc.float({ min: Math.fround(0.001), max: Math.fround(10000), noNaN: true }),
    nav: fc.float({ min: Math.fround(1), max: Math.fround(5000), noNaN: true }),
    currentValue: fc.integer({ min: 1000, max: 10_000_000 }),
    expenseRatio: fc.float({ min: Math.fround(0.001), max: Math.fround(0.03), noNaN: true }),
  });

const arbitraryTransaction = (isin: string, fundName: string): fc.Arbitrary<Transaction> =>
  fc.record({
    fundName: fc.constant(fundName),
    isin: fc.constant(isin),
    date: fc.date({ min: new Date('2020-01-01'), max: new Date('2024-01-01') }),
    type: fc.constantFrom('purchase' as const, 'redemption' as const),
    units: fc.float({ min: Math.fround(0.001), max: Math.fround(1000), noNaN: true }),
    nav: fc.float({ min: Math.fround(1), max: Math.fround(5000), noNaN: true }),
    amount: fc.integer({ min: 1000, max: 1_000_000 }),
  });

const arbitraryPortfolio = (): fc.Arbitrary<Portfolio> =>
  fc.array(arbitraryHolding(), { minLength: 1, maxLength: 4 }).chain((holdings) => {
    const txArbs = holdings.flatMap((h) =>
      Array.from({ length: 2 }, () => arbitraryTransaction(h.isin, h.fundName))
    );
    return fc.tuple(...txArbs as [fc.Arbitrary<Transaction>, ...fc.Arbitrary<Transaction>[]]).map((txs) => ({
      statementType: 'CAMS' as const,
      generatedAt: new Date('2024-03-01'),
      holdings,
      transactions: txs,
    }));
  });

// ─── Property 20: Portfolio round-trip ───────────────────────────────────────

// Feature: ai-money-mentor, Property 20: For any valid Portfolio, parse(print(portfolio)) SHALL produce an equivalent Portfolio.
describe('Property 20: Portfolio round-trip (CAMS/KFintech)', () => {
  it('parse(print(portfolio)) produces equivalent Portfolio', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (portfolio) => {
        const printed = printPortfolio(portfolio);
        const { portfolio: reparsed } = parsePortfolioStatement(printed);

        if (reparsed.statementType !== portfolio.statementType) return false;
        if (reparsed.holdings.length !== portfolio.holdings.length) return false;

        for (let i = 0; i < portfolio.holdings.length; i++) {
          const orig = portfolio.holdings[i];
          const rep = reparsed.holdings[i];
          if (orig.fundName !== rep.fundName) return false;
          if (orig.isin !== rep.isin) return false;
          if (Math.abs(orig.unitsHeld - rep.unitsHeld) > 0.001) return false;
          if (Math.abs(orig.nav - rep.nav) > 0.001) return false;
          if (orig.currentValue !== rep.currentValue) return false;
        }

        if (reparsed.transactions.length !== portfolio.transactions.length) return false;

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 21: Unrecognizable records are skipped, not silently dropped ────

// Feature: ai-money-mentor, Property 21: Statement with mix of recognizable and unrecognizable records SHALL parse all recognizable records and list skipped ones.
describe('Property 21: Unrecognizable records are skipped, not silently dropped', () => {
  it('skipped records are listed in the warning, recognizable records are parsed', () => {
    const validStatement = [
      'statementType: CAMS',
      'generatedAt: 2024-03-01',
      'holding:HDFC Top 100:INF179K01VQ8:100:450.5:45050',
      'INVALID_LINE_WITHOUT_COLON',
      'holding:ICICI Pru Bluechip:INF109K01Z13:50:200:10000',
      'holding:incomplete_no_fields',
    ].join('\n');

    const { portfolio, skippedRecords } = parsePortfolioStatement(validStatement);

    expect(portfolio.holdings.length).toBe(2);
    expect(skippedRecords.length).toBeGreaterThan(0);
  });
});

// ─── Property 22: Fund overlap threshold filter ───────────────────────────────

// Feature: ai-money-mentor, Property 22: overlaps list SHALL contain only pairs with overlapPercent > 40. No pair with overlapPercent <= 40 SHALL appear.
describe('Property 22: Fund overlap threshold filter', () => {
  it('all overlaps in the result have overlapPercent > 40', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (portfolio) => {
        const analysis = service.analyzePortfolio(portfolio);
        return analysis.overlaps.every((o) => o.overlapPercent > 40);
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 23: Expense ratio math invariant ───────────────────────────────

// Feature: ai-money-mentor, Property 23: weightedExpenseRatio = Σ(fund.er × fund.value) / total; annualCostDragINR = weightedExpenseRatio × total.
describe('Property 23: Expense ratio and cost drag math invariant', () => {
  it('weightedExpenseRatio and annualCostDragINR satisfy the math invariant', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (portfolio) => {
        const { weightedExpenseRatio, annualCostDragINR } = computeExpenseRatio(portfolio);
        const totalValue = portfolio.holdings.reduce((sum, h) => sum + h.currentValue, 0);

        if (totalValue === 0) return true;

        const expectedWER = portfolio.holdings.reduce((sum, h) => {
          const er = h.expenseRatio ?? 0.01;
          return sum + (er * h.currentValue) / totalValue;
        }, 0);

        const expectedDrag = Math.round(expectedWER * totalValue);

        if (Math.abs(weightedExpenseRatio - expectedWER) > 1e-9) return false;
        if (annualCostDragINR !== expectedDrag) return false;

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 24: Underperformer threshold filter ────────────────────────────

// Feature: ai-money-mentor, Property 24: underperformers list SHALL contain only funds where (benchmarkReturn - xirr) > 0.02.
describe('Property 24: Underperformer threshold filter', () => {
  it('all underperformers have underperformance > 2% annualized', () => {
    fc.assert(
      fc.property(arbitraryPortfolio(), (portfolio) => {
        const analysis = service.analyzePortfolio(portfolio);
        return analysis.underperformers.every(
          (u) => u.benchmarkReturn - u.xirr > 0.02
        );
      }),
      { numRuns: 100 }
    );
  });
});
