import { describe, expect, it } from "vitest";
import Decimal from "decimal.js";
import {
  assertBalancedJournal,
  calculateBalanceDelta,
} from "@/server/ledger/normal-balance";
import { UnbalancedJournalError, ValidationError } from "@/server/lib/errors";

describe("Double-Entry Normal Balance & Precision", () => {
  it("menghitung normal balance ASSET dan EXPENSE dengan benar (DEBIT +, CREDIT -)", () => {
    expect(calculateBalanceDelta("ASSET", "DEBIT", "50000").toFixed(2)).toBe(
      "50000.00"
    );
    expect(calculateBalanceDelta("ASSET", "CREDIT", "50000").toFixed(2)).toBe(
      "-50000.00"
    );
    expect(calculateBalanceDelta("EXPENSE", "DEBIT", "25000").toFixed(2)).toBe(
      "25000.00"
    );
  });

  it("menghitung normal balance LIABILITY, EQUITY, INCOME dengan benar (CREDIT +, DEBIT -)", () => {
    expect(
      calculateBalanceDelta("LIABILITY", "CREDIT", "100000").toFixed(2)
    ).toBe("100000.00");
    expect(
      calculateBalanceDelta("LIABILITY", "DEBIT", "100000").toFixed(2)
    ).toBe("-100000.00");
    expect(calculateBalanceDelta("INCOME", "CREDIT", "7500000").toFixed(2)).toBe(
      "7500000.00"
    );
    expect(calculateBalanceDelta("EQUITY", "CREDIT", "1000000").toFixed(2)).toBe(
      "1000000.00"
    );
  });

  it("bebas dari floating-point error (0.10 + 0.20 === 0.30)", () => {
    const result = assertBalancedJournal([
      { accountId: "exp-1", direction: "DEBIT", amount: "0.10" },
      { accountId: "exp-2", direction: "DEBIT", amount: "0.20" },
      { accountId: "wallet-1", direction: "CREDIT", amount: "0.30" },
    ]);

    expect(result.debitTotal.equals(new Decimal("0.30"))).toBe(true);
    expect(result.creditTotal.equals(new Decimal("0.30"))).toBe(true);
  });

  it("menolak jurnal yang tidak seimbang (debit != credit)", () => {
    expect(() =>
      assertBalancedJournal([
        { accountId: "exp-1", direction: "DEBIT", amount: "50000" },
        { accountId: "wallet-1", direction: "CREDIT", amount: "49000" },
      ])
    ).toThrow(UnbalancedJournalError);
  });

  it("menolak nominal nol atau negatif serta jurnal kurang dari 2 baris", () => {
    expect(() =>
      assertBalancedJournal([
        { accountId: "exp-1", direction: "DEBIT", amount: "50000" },
      ])
    ).toThrow(ValidationError);

    expect(() =>
      calculateBalanceDelta("ASSET", "DEBIT", "0")
    ).toThrow(ValidationError);

    expect(() =>
      calculateBalanceDelta("ASSET", "DEBIT", "-1000")
    ).toThrow(ValidationError);
  });
});
