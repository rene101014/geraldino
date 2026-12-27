"use client";

import { useState } from "react";
import { payExpense } from "@/app/finanzas/actions";
import { PaymentFields, applyWithholding, emptyPayment, paymentDraft } from "@/components/finanzas/payment-fields";
import { SaveForm } from "@/components/finanzas/save-form";

export function PayExpenseForm({ id, currency, rate, today, bill, person }: {
  id: string;
  currency: string;
  rate: number;
  today: string;
  bill: { net: number; tax: number; due: number };
  person: boolean;
}) {
  const [p, setP] = useState(() => {
    const empty = emptyPayment(today, currency, currency === "USD" ? String(rate) : "", person);
    return person ? empty : applyWithholding(empty, "no", bill);
  });
  return (
    <SaveForm action={() => payExpense(id, paymentDraft(p))} submit="Registrar pago">
      <PaymentFields value={p} onChange={setP} currency={currency} today={today} bill={bill} person={person} />
    </SaveForm>
  );
}
