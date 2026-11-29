import Decimal from "decimal.js";
import { UnbalancedJournalError, ValidationError } from "@/server/lib/errors";

export type LedgerAccountType =
  | "ASSET"
  | "LIABILITY"
  | "EQUITY"
  | "INCOME"
  | "EXPENSE";

export type LedgerLineDirection = "DEBIT" | "CREDIT";

export interface JournalLineInput {
  accountId: string;
  direction: LedgerLineDirection;
  amount: Decimal.Value;
  memo?: string;
}

/**
 * Menghitung perubahan saldo sesuai aturan Normal Balance akuntansi double-entry:
 * - ASSET & EXPENSE: DEBIT menambah (+), CREDIT mengurangi (-)
 * - LIABILITY, EQUITY, INCOME: CREDIT menambah (+), DEBIT mengurangi (-)
 */
export function calculateBalanceDelta(
  accountType: LedgerAccountType,
  direction: LedgerLineDirection,
  amount: Decimal.Value
): Decimal {
  const value = new Decimal(amount);
  if (!value.isFinite() || value.lte(0)) {
    throw new ValidationError("Nominal baris jurnal harus lebih besar dari 0");
  }

  const isDebitNormal = accountType === "ASSET" || accountType === "EXPENSE";
  if (isDebitNormal) {
    return direction === "DEBIT" ? value : value.negated();
  }
  return direction === "CREDIT" ? value : value.negated();
}

/**
 * Memastikan seluruh baris jurnal valid (>= 2 baris, nominal positif)
 * dan seimbang persis: SUM(DEBIT) === SUM(CREDIT).
 */
export function assertBalancedJournal(lines: JournalLineInput[]): {
  debitTotal: Decimal;
  creditTotal: Decimal;
} {
  if (lines.length < 2) {
    throw new ValidationError("Jurnal double-entry minimal memiliki 2 baris");
  }

  let debitTotal = new Decimal(0);
  let creditTotal = new Decimal(0);

  for (const line of lines) {
    const amount = new Decimal(line.amount);
    if (!amount.isFinite() || amount.lte(0)) {
      throw new ValidationError("Nominal setiap baris jurnal harus > 0");
    }

    if (line.direction === "DEBIT") {
      debitTotal = debitTotal.plus(amount);
    } else {
      creditTotal = creditTotal.plus(amount);
    }
  }

  if (!debitTotal.equals(creditTotal)) {
    throw new UnbalancedJournalError(
      debitTotal.toFixed(2),
      creditTotal.toFixed(2)
    );
  }

  return { debitTotal, creditTotal };
}
