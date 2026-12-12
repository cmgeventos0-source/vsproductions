/**
 * Orchestrator que rote entre diferentes proveedores de pago.
 * Permite usar Wompi, Mercado Pago u otros de forma unificada.
 */

import { type CreateTransactionInput, type TransactionResult } from "@/domains/payments/types";
import { createTransaction as createWompiTx, getTransaction as getWompiTx } from "@/domains/payments/providers/wompi.service";
import { createTransaction as createMPTx, getTransaction as getMPTx } from "@/domains/payments/providers/mp.provider";

export type PaymentProvider = "wompi" | "mercadopago" | "stripe" | "manual";

export async function createTransaction(input: CreateTransactionInput): Promise<TransactionResult> {
  const provider = input.provider || (
    process.env.DEFAULT_PAYMENT_PROVIDER as PaymentProvider || "wompi"
  );

  switch (provider) {
    case "mercadopago":
      return await createMPTx(input);
    case "wompi":
    default:
      return await createWompiTx(input);
  }
}

export async function getTransaction(id: string, provider?: PaymentProvider): Promise<TransactionResult> {
  const p = provider || (
    process.env.DEFAULT_PAYMENT_PROVIDER as PaymentProvider || "wompi"
  );

  // Simplified - en producción harías un routing más robusto
  switch (p) {
    case "mercadopago":
      return await getMPTx(id);
    case "wompi":
    default:
      return await getWompiTx(id);
  }
}

export function getProviderName(provider: PaymentProvider): string {
  switch (provider) {
    case "mercadopago": return "Mercado Pago";
    case "wompi": return "Wompi";
    default: return "Proveedor desconocido";
  }
}