import { brusselsDate } from './onfact';
import { type ManualInvoice, type ManualLine, manualOnfactInvoice, rateOf } from './manual-invoices';

/**
 * Non-web credit notes (Admin > Invoices > "Non web credit note"): they cancel
 * a non-web invoice, in whole or in part, with the number from onFact. No
 * payment goes through the website; if money goes back, it goes back the way
 * it came (bank transfer, cash...). Several credit notes may correct one
 * invoice, as long as together they stay within its total.
 */

export interface ManualCreditNoteInput {
  /** A non-web invoice on the website, or empty with onfact_id. */
  invoice_id: string;
  /** An invoice made directly in onFact: the website reads it first (its id in onFact). */
  onfact_id?: number;
  /** With onfact_id: the language of the credit note. */
  locale?: 'en' | 'nl' | 'fr';
  issue_date?: string;
  /** true: the whole invoice (its lines are copied). false: one line for `amount`. */
  full: boolean;
  /** Part: the line on the credit note (empty: "Partial refund" in the invoice's language). */
  title?: string;
  /** Part: the amount, VAT included like the invoice's prices. */
  amount?: number;
  note?: string;
}

export interface ManualCreditNote {
  id: string;
  manual_invoice_id: string;
  credit_note_number: string | null;
  issue_date: string;
  full_credit: boolean;
  lines: ManualLine[];
  total: number;
  tax: number;
  note: string | null;
  onfact_creditnote_id: number | null;
  onfact_started_at: string | null;
  onfact_error: string | null;
  emailed_at: string | null;
  created_at: string;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** What is still left to credit on an invoice, after the credit notes already made. */
export const leftToCredit = (inv: Pick<ManualInvoice, 'total'>, notes: Pick<ManualCreditNote, 'total'>[]) =>
  round(Number(inv.total) - notes.reduce((s, n) => s + Number(n.total), 0));

/** What is wrong, in words for the admin, or null when the credit note can be made. */
export function checkManualCreditNote(
  input: ManualCreditNoteInput,
  inv: Pick<ManualInvoice, 'invoice_number' | 'total' | 'issue_date'> | null,
  earlier: Pick<ManualCreditNote, 'total'>[],
): string | null {
  if (!inv) return 'Choose the invoice to credit.';
  if (!inv.invoice_number) return 'This invoice has no number from onFact yet, so there is nothing to credit.';
  if (input.issue_date && !/^\d{4}-\d{2}-\d{2}$/.test(input.issue_date)) return 'The date is not valid.';
  if (input.issue_date && input.issue_date < inv.issue_date) return 'A credit note cannot be dated before its invoice.';
  const left = leftToCredit(inv, earlier);
  if (left <= 0) return `Invoice ${inv.invoice_number} is already fully credited.`;
  if (input.full) {
    if (earlier.length) return `Part of invoice ${inv.invoice_number} is already credited: credit the rest (${left.toFixed(2)}) as a part.`;
    return null;
  }
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return 'Fill in the amount to credit.';
  if (round(amount) > left) return `The credit note can be at most what is left on the invoice (${left.toFixed(2)}).`;
  return null;
}

/** The lines and totals of the credit note. */
export function creditLines(
  input: ManualCreditNoteInput,
  inv: Pick<ManualInvoice, 'lines' | 'total' | 'tax' | 'vat_scheme' | 'vat_rate'>,
  partialLabel: string,
): { lines: ManualLine[]; total: number; tax: number } {
  if (input.full) return { lines: inv.lines, total: round(Number(inv.total)), tax: round(Number(inv.tax)) };
  const total = round(Number(input.amount));
  const rate = rateOf(inv);
  const tax = rate > 0 ? round(total - total / (1 + rate / 100)) : 0;
  return { lines: [{ title: input.title?.trim() || partialLabel, quantity: 1, unit_price: total }], total, tax };
}

/** The credit note as onFact wants it: the invoice's client and VAT, the credit note's lines. */
export function manualOnfactCreditNote(
  cn: Pick<ManualCreditNote, 'id' | 'issue_date' | 'lines'>,
  inv: Pick<ManualInvoice, 'id' | 'issue_date' | 'locale' | 'name' | 'email' | 'address' | 'buyer_vat' | 'vat_scheme' | 'vat_rate' | 'lines' | 'invoice_number'>,
) {
  const { invoice_lines: _lines, nota: _nota, date: _date, vat_exception, ...head } = manualOnfactInvoice(inv) as ReturnType<typeof manualOnfactInvoice> & { vat_exception?: string };
  const vat = rateOf(inv);
  return {
    ...head,
    date: cn.issue_date || brusselsDate(new Date().toISOString()),
    // Credit notes take the plain boxes (47, not 47/EX), like the website's.
    ...(vat_exception ? { vat_exception: vat_exception === '47/EX' ? '47' : vat_exception } : {}),
    text: `Credit note for invoice ${inv.invoice_number}`,
    nota: `Non-web credit note from the website admin (${cn.id}) for invoice ${inv.invoice_number}`,
    creditnote_lines: cn.lines.map((l) => ({
      name: l.title,
      ...(l.detail ? { text: l.detail } : {}),
      quantity: Number(l.quantity),
      price: round(Number(l.unit_price)),
      vat,
    })),
  };
}
