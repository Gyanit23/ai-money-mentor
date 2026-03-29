import { TaxProfile, Portfolio } from '@ai-money-mentor/types';

// ─── TaxProfile Pretty Printer ────────────────────────────────────────────────

/**
 * Formats a TaxProfile into the canonical line-based text format
 * that parseForm16() can round-trip back into an equivalent TaxProfile.
 */
export function printTaxProfile(profile: TaxProfile): string {
  const lines: string[] = [
    `basicSalary: ${profile.basicSalary}`,
    `hra: ${profile.hra}`,
    `specialAllowance: ${profile.specialAllowance}`,
    `otherAllowances: ${profile.otherAllowances}`,
    `tdsDeducted: ${profile.tdsDeducted}`,
    `financialYear: ${profile.financialYear}`,
  ];

  for (const d of profile.declaredDeductions) {
    lines.push(`deduction:${d.section}:${d.amount}:${d.description.trim()}`);
  }

  return lines.join('\n');
}

// ─── Portfolio Pretty Printer ─────────────────────────────────────────────────

/**
 * Formats a Portfolio into the canonical line-based text format
 * that parsePortfolioStatement() can round-trip back into an equivalent Portfolio.
 */
export function printPortfolio(portfolio: Portfolio): string {
  const lines: string[] = [
    `statementType: ${portfolio.statementType}`,
    `generatedAt: ${portfolio.generatedAt.toISOString().split('T')[0]}`,
  ];

  for (const h of portfolio.holdings) {
    lines.push(
      `holding:${h.fundName}:${h.isin}:${h.unitsHeld}:${h.nav}:${h.currentValue}`
    );
  }

  for (const t of portfolio.transactions) {
    const dateStr = t.date.toISOString().split('T')[0];
    lines.push(
      `transaction:${t.fundName}:${t.isin}:${dateStr}:${t.type}:${t.units}:${t.nav}:${t.amount}`
    );
  }

  return lines.join('\n');
}
