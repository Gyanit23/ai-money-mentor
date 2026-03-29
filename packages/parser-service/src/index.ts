import { TaxProfile, Deduction, Portfolio, FundHolding, Transaction } from '@ai-money-mentor/types';

// ─── Form 16 Parser ───────────────────────────────────────────────────────────

export class Form16ParseError extends Error {
  constructor(public section: string, message: string) {
    super(message);
    this.name = 'Form16ParseError';
  }
}

/**
 * Parses a Form 16 text representation into a TaxProfile.
 * Expected format (line-based key:value):
 *   basicSalary: 600000
 *   hra: 120000
 *   specialAllowance: 60000
 *   otherAllowances: 24000
 *   tdsDeducted: 45000
 *   financialYear: 2024-25
 *   deduction:80C:150000:ELSS investment
 *   deduction:80D:25000:Health insurance premium
 */
export function parseForm16(text: string): TaxProfile {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  const fields: Record<string, string> = {};
  const deductions: Deduction[] = [];

  for (const line of lines) {
    if (line.startsWith('deduction:')) {
      const parts = line.split(':');
      if (parts.length < 4) {
        throw new Form16ParseError('deduction', `Unrecognized deduction line: "${line}". Expected format: deduction:<section>:<amount>:<description>`);
      }
      const [, section, amountStr, ...descParts] = parts;
      const amount = parseFloat(amountStr);
      if (isNaN(amount)) {
        throw new Form16ParseError('deduction', `Invalid amount in deduction line: "${line}"`);
      }
      deductions.push({ section, amount, description: descParts.join(':') });
    } else {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) {
        throw new Form16ParseError('unknown', `Unrecognized line format: "${line}". Expected "key: value".`);
      }
      const key = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).trim();
      fields[key] = value;
    }
  }

  const requiredNumeric = ['basicSalary', 'hra', 'specialAllowance', 'otherAllowances', 'tdsDeducted'];
  for (const field of requiredNumeric) {
    if (fields[field] === undefined) {
      throw new Form16ParseError(field, `Missing required field "${field}" in Form 16.`);
    }
    if (isNaN(parseFloat(fields[field]))) {
      throw new Form16ParseError(field, `Field "${field}" has non-numeric value: "${fields[field]}".`);
    }
  }

  if (!fields['financialYear']) {
    throw new Form16ParseError('financialYear', 'Missing required field "financialYear" in Form 16.');
  }

  return {
    basicSalary: parseFloat(fields['basicSalary']),
    hra: parseFloat(fields['hra']),
    specialAllowance: parseFloat(fields['specialAllowance']),
    otherAllowances: parseFloat(fields['otherAllowances']),
    tdsDeducted: parseFloat(fields['tdsDeducted']),
    declaredDeductions: deductions,
    financialYear: fields['financialYear'],
  };
}

// ─── Portfolio Statement Parser ───────────────────────────────────────────────

export class PortfolioParseError extends Error {
  constructor(public reason: string) {
    super(reason);
    this.name = 'PortfolioParseError';
  }
}

export interface ParsePortfolioResult {
  portfolio: Portfolio;
  skippedRecords: string[];
}

/**
 * Parses a CAMS/KFintech statement text into a Portfolio object.
 * Expected format:
 *   statementType: CAMS
 *   generatedAt: 2024-03-01
 *   holding:<fundName>:<isin>:<units>:<nav>:<currentValue>
 *   transaction:<fundName>:<isin>:<date>:<type>:<units>:<nav>:<amount>
 */
export function parsePortfolioStatement(
  text: string,
  password?: string
): ParsePortfolioResult {
  if (text.startsWith('PROTECTED:')) {
    if (!password) {
      const err = new PortfolioParseError('Statement is password-protected. Please provide the password.');
      (err as any).code = 'PASSWORD_REQUIRED';
      throw err;
    }
    const [, pwd, ...rest] = text.split(':');
    if (pwd !== password) {
      const err = new PortfolioParseError('Incorrect password for statement.');
      (err as any).code = 'WRONG_PASSWORD';
      throw err;
    }
    text = rest.join(':');
  }

  // Normalize: if text has no newlines, split on known prefixes (handles single-line paste)
  if (!text.includes('\n')) {
    text = text
      .replace(/statementType:/g, '\nstatementType:')
      .replace(/generatedAt:/g, '\ngeneratedAt:')
      .replace(/holding:\s*/g, '\nholding:')
      .replace(/transaction:\s*/g, '\ntransaction:')
      .trim();
  }

  // Normalize spaces after prefix colons: "holding: HDFC" → "holding:HDFC"
  const lines = text.split('\n')
    .map((l) => l.trim())
    .map((l) => {
      if (l.startsWith('holding: ')) return 'holding:' + l.slice('holding: '.length);
      if (l.startsWith('transaction: ')) return 'transaction:' + l.slice('transaction: '.length);
      return l;
    })
    .filter(Boolean);
  const fields: Record<string, string> = {};
  const holdings: FundHolding[] = [];
  const transactions: Transaction[] = [];
  const skippedRecords: string[] = [];

  for (const line of lines) {
    if (line.startsWith('holding:')) {
      const rest = line.slice('holding:'.length);
      // Format: fundName:isin:units:nav:currentValue (isin is always 12 chars, no colons)
      // Split on first colon to get fundName, then parse remaining fixed fields
      const firstColon = rest.indexOf(':');
      if (firstColon === -1) { skippedRecords.push(line); continue; }
      const fundName = rest.slice(0, firstColon);
      const remaining = rest.slice(firstColon + 1).split(':');
      if (remaining.length < 4) { skippedRecords.push(line); continue; }
      const [isin, unitsStr, navStr, currentValueStr] = remaining;
      const units = parseFloat(unitsStr);
      const nav = parseFloat(navStr);
      const currentValue = parseFloat(currentValueStr);
      if (isNaN(units) || isNaN(nav) || isNaN(currentValue)) {
        skippedRecords.push(line);
        continue;
      }
      holdings.push({ fundName, isin, unitsHeld: units, nav, currentValue });
    } else if (line.startsWith('transaction:')) {
      const rest = line.slice('transaction:'.length);
      const firstColon = rest.indexOf(':');
      if (firstColon === -1) { skippedRecords.push(line); continue; }
      const fundName = rest.slice(0, firstColon);
      const remaining = rest.slice(firstColon + 1).split(':');
      if (remaining.length < 6) { skippedRecords.push(line); continue; }
      const [isin, dateStr, type, unitsStr, navStr, amountStr] = remaining;
      const date = new Date(dateStr);
      const units = parseFloat(unitsStr);
      const nav = parseFloat(navStr);
      const amount = parseFloat(amountStr);
      if (isNaN(date.getTime()) || isNaN(units) || isNaN(nav) || isNaN(amount)) {
        skippedRecords.push(line);
        continue;
      }
      if (!['purchase', 'redemption', 'dividend'].includes(type)) {
        skippedRecords.push(line);
        continue;
      }
      transactions.push({
        fundName,
        isin,
        date,
        type: type as 'purchase' | 'redemption' | 'dividend',
        units,
        nav,
        amount,
      });
    } else {
      const colonIdx = line.indexOf(':');
      if (colonIdx === -1) {
        skippedRecords.push(line);
        continue;
      }
      const key = line.slice(0, colonIdx).trim();
      const value = line.slice(colonIdx + 1).trim();
      fields[key] = value;
    }
  }

  const statementType = fields['statementType'];
  if (statementType !== 'CAMS' && statementType !== 'KFintech') {
    throw new PortfolioParseError(`Unrecognized statementType: "${statementType}". Expected "CAMS" or "KFintech".`);
  }

  const generatedAt = fields['generatedAt'] ? new Date(fields['generatedAt']) : new Date();

  return {
    portfolio: { statementType, generatedAt, holdings, transactions },
    skippedRecords,
  };
}
