import fc from 'fast-check';
import { analyzeTax, computeOldRegimeTax, computeNewRegimeTax, detectUnclaimedDeductions } from './index';
import { parseForm16 } from '@ai-money-mentor/parser-service';
import { printTaxProfile } from '@ai-money-mentor/pretty-printer-service';
import { TaxProfile, Deduction } from '@ai-money-mentor/types';

// ─── Arbitraries ──────────────────────────────────────────────────────────────

const arbitraryDeduction = (): fc.Arbitrary<Deduction> =>
  fc.record({
    section: fc.constantFrom('80C', '80D', '80CCD(1B)', 'LTA'),
    amount: fc.integer({ min: 1000, max: 150_000 }),
    description: fc.string({ minLength: 1, maxLength: 50 }).filter(s => !s.includes(':') && s.trim() === s),
  });

const arbitraryTaxProfile = (): fc.Arbitrary<TaxProfile> =>
  fc.record({
    basicSalary: fc.integer({ min: 100_000, max: 2_000_000 }),
    hra: fc.integer({ min: 0, max: 500_000 }),
    specialAllowance: fc.integer({ min: 0, max: 500_000 }),
    otherAllowances: fc.integer({ min: 0, max: 200_000 }),
    tdsDeducted: fc.integer({ min: 0, max: 500_000 }),
    declaredDeductions: fc.array(arbitraryDeduction(), { minLength: 0, maxLength: 4 }),
    financialYear: fc.constantFrom('2023-24', '2024-25'),
  });

// ─── Property 14: TaxProfile round-trip ──────────────────────────────────────

// Feature: ai-money-mentor, Property 14: For any valid TaxProfile, printing then parsing SHALL produce an equivalent TaxProfile.
describe('Property 14: TaxProfile round-trip', () => {
  it('parse(print(taxProfile)) produces equivalent TaxProfile', () => {
    fc.assert(
      fc.property(arbitraryTaxProfile(), (profile) => {
        const printed = printTaxProfile(profile);
        const reparsed = parseForm16(printed);

        if (reparsed.basicSalary !== profile.basicSalary) return false;
        if (reparsed.hra !== profile.hra) return false;
        if (reparsed.specialAllowance !== profile.specialAllowance) return false;
        if (reparsed.otherAllowances !== profile.otherAllowances) return false;
        if (reparsed.tdsDeducted !== profile.tdsDeducted) return false;
        if (reparsed.financialYear !== profile.financialYear) return false;
        if (reparsed.declaredDeductions.length !== profile.declaredDeductions.length) return false;

        for (let i = 0; i < profile.declaredDeductions.length; i++) {
          const orig = profile.declaredDeductions[i];
          const rep = reparsed.declaredDeductions[i];
          if (orig.section !== rep.section) return false;
          if (orig.amount !== rep.amount) return false;
          if (orig.description !== rep.description) return false;
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 15: Recommended regime is the lower-tax option ─────────────────

// Feature: ai-money-mentor, Property 15: recommendedRegime SHALL be 'old' if oldRegimeTax < newRegimeTax, 'new' otherwise. regimeSaving SHALL equal |old - new|.
describe('Property 15: Recommended tax regime is the lower-tax option', () => {
  it('recommendedRegime is the lower-tax option and regimeSaving is correct', () => {
    fc.assert(
      fc.property(arbitraryTaxProfile(), (profile) => {
        const analysis = analyzeTax(profile);

        const expectedRegime = analysis.oldRegimeTax <= analysis.newRegimeTax ? 'old' : 'new';
        if (analysis.recommendedRegime !== expectedRegime) return false;

        const expectedSaving = Math.abs(analysis.oldRegimeTax - analysis.newRegimeTax);
        if (Math.abs(analysis.regimeSaving - expectedSaving) > 0.01) return false;

        return true;
      }),
      { numRuns: 100 }
    );
  });
});

// ─── Property 16: Unclaimed deductions cover all applicable sections ──────────

// Feature: ai-money-mentor, Property 16: TaxAnalysis SHALL include UnclaimedDeduction for 80C, 80D, 80CCD(1B), HRA (if hra>0), LTA where not fully claimed. HRA excluded when hra=0.
describe('Property 16: Unclaimed deductions cover all applicable sections', () => {
  it('HRA is excluded from unclaimed deductions when hra is zero', () => {
    fc.assert(
      fc.property(
        arbitraryTaxProfile().map((p) => ({ ...p, hra: 0 })),
        (profile) => {
          const unclaimed = detectUnclaimedDeductions(profile);
          const hasHRA = unclaimed.some((d) => d.section === 'HRA');
          return !hasHRA;
        }
      ),
      { numRuns: 100 }
    );
  });

  it('HRA appears in unclaimed deductions when hra > 0 and not fully claimed', () => {
    fc.assert(
      fc.property(
        arbitraryTaxProfile()
          .map((p) => ({ ...p, hra: 120_000, declaredDeductions: p.declaredDeductions.filter(d => d.section !== 'HRA') })),
        (profile) => {
          const unclaimed = detectUnclaimedDeductions(profile);
          // HRA exemption = min(hra, basic*0.4) = min(120000, basic*0.4)
          const hraExemption = Math.min(profile.hra, profile.basicSalary * 0.4);
          if (hraExemption > 0) {
            return unclaimed.some((d) => d.section === 'HRA');
          }
          return true;
        }
      ),
      { numRuns: 100 }
    );
  });
});

// ─── Property 17: Deduction recommendations are ranked ───────────────────────

// Feature: ai-money-mentor, Property 17: Each UnclaimedDeduction's recommendedInvestments SHALL be non-empty with unique sequential rank values.
describe('Property 17: Deduction recommendations are ranked', () => {
  it('each unclaimed deduction has non-empty ranked investments', () => {
    fc.assert(
      fc.property(arbitraryTaxProfile(), (profile) => {
        const analysis = analyzeTax(profile);

        for (const ud of analysis.unclaimedDeductions) {
          if (ud.recommendedInvestments.length === 0) return false;

          const ranks = ud.recommendedInvestments.map((r) => r.rank);
          const sorted = [...ranks].sort((a, b) => a - b);
          // Ranks should be sequential starting from 1
          for (let i = 0; i < sorted.length; i++) {
            if (sorted[i] !== i + 1) return false;
          }
        }

        return true;
      }),
      { numRuns: 100 }
    );
  });
});
