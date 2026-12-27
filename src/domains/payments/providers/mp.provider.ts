/**
 * Proveedor de Mercado Pago para integración de pagos.
 * Docs: https://www.mercadopago.com.ar/developers/en/reference/preferences/_preferences/post
 * Webhook verification: https://www.mercadopago.com.ar/developers/en/reference/webhooks
 */

import type { CreateTransactionInput, TransactionResult } from "@/domains/payments/types";
import { getMercadoPagoConfig } from "@/config/mercadopago.config";

export type MPEnvironment = "sandbox" | "production";

export interface MPConfig {
  environment: MPEnvironment;
  accessToken: string;
  publicKey?: string;
  webhookSecret?: string;
  webhookUrl?: string;
}

async function getEffectiveMPConfig(tenantSlug?: string | null): Promise<MPConfig> {
  const cfg = getMercadoPagoConfig();
  let accessToken = cfg.accessToken;
  let publicKey = cfg.publicKey;
  let webhookSecret = cfg.webhookSecret;
  let webhookUrl = cfg.webhookUrl;
  let environment: MPEnvironment = cfg.env;

  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const supabase = createAdminClient();

    if (tenantSlug) {
      const { data: tenantRow } = await supabase
        .from("tenants")
        .select("id")
        .eq("slug", tenantSlug)
        .maybeSingle();

      if (tenantRow?.id) {
        const { data: tenantMethods } = await supabase
          .from("payment_methods")
          .select("id, verification_config, enabled")
          .eq("tenant_id", tenantRow.id);

        const mpMethod = (tenantMethods || []).find((m: any) => {
          const type = m?.verification_config?.type || "";
          return type === "mercadopago" || String(m.id).includes("mercadopago");
        });

        const tCfg = (mpMethod?.verification_config as any) || {};
        if (tCfg.accessToken) accessToken = tCfg.accessToken.trim();
        if (tCfg.publicKey) publicKey = tCfg.publicKey.trim();
        if (tCfg.webhookSecret) webhookSecret = tCfg.webhookSecret.trim();
        if (tCfg.webhookUrl) webhookUrl = tCfg.webhookUrl.trim();
        if (tCfg.env) environment = tCfg.env;

        return { environment, accessToken, publicKey, webhookSecret, webhookUrl };
      }
    }

    const { data } = await supabase
      .from("payment_methods")
      .select("verification_config")
      .eq("id", "mercadopago")
      .maybeSingle();
    const dbCfg = (data?.verification_config as any) || {};
    if (dbCfg.accessToken) accessToken = dbCfg.accessToken.trim();
    if (dbCfg.publicKey) publicKey = dbCfg.publicKey.trim();
    if (dbCfg.webhookSecret) webhookSecret = dbCfg.webhookSecret.trim();
    if (dbCfg.webhookUrl) webhookUrl = dbCfg.webhookUrl.trim();
    if (dbCfg.env) environment = dbCfg.env;
  } catch {
    // Fallback silencioso a env/archivo
  }

  return {
    environment,
    accessToken,
    publicKey,
    webhookSecret,
    webhookUrl,
  };
}

/**
 * Crear una preferencia de pago en Mercado Pago
 * Esto genera una URL a la que redirigir al usuario para completar el pago.
 */
export async function createTransaction(input: CreateTransactionInput): Promise<TransactionResult> {
  const config = await getEffectiveMPConfig();

  if (!config.accessToken) {
    throw new Error("MP: acceso denegado. Configura el Access Token en Admin > Payment Methods > Configuración de Mercado Pago.");
  }

  const baseUrl = "https://api.mercadopago.com/checkout"; // v1/preferences devuelve 404; /checkout/preferences sí existe

  const siteUrl =
    config.environment === "sandbox"
      ? (input.returnUrl || process.env.NEXT_PUBLIC_URL || "http://localhost:3001")
      : (process.env.NEXT_PUBLIC_URL || input.returnUrl || "http://localhost:3000");

  // Cuerpo de la petición para Mercado Pago
  // MP usa monto en float (ej. 15.50), no en cents como Wompi
  const preferenceBody = {
    items: [
      {
        title: input.reference || "Boleta de evento",
        quantity: 1,
        unit_price: input.amountInCents / 100, // MP espera monto en el mismo currency_id
        currency_id: input.currency || "COP",
      }
    ],
    payer: {
      email: input.email,
      // Opcional: datos adicionales del pagador
      ...(input.customerData?.full_name && { name: input.customerData.full_name }),
      ...(input.customerData?.phone_number && { phone: { number: input.customerData.phone_number } }),
      ...(input.customerData?.legal_id && { identification: {
        type: input.customerData.legal_id_type || "CC",
        number: input.customerData.legal_id
      }}),
    },
    back_urls: {
      success: `${siteUrl}/pago/${input.reference}`,
      failure: `${siteUrl}/pago/${input.reference}`,
      pending: `${siteUrl}/pago/${input.reference}`,
    },
    ...(siteUrl.startsWith("https://") && { auto_return: "approved" }), // MP solo permite auto_return con HTTPS público
    reference: input.reference || `ticket_${Date.now()}`,
    external_reference: input.reference || `ticket_${Date.now()}`,
    payment_methods: {
      excluded_payment_methods: [],
      excluded_payment_types: [],
      installments: Math.max(1, input.installments ?? 1),
    },
    // Configuración de notificaciones
    notification_url: `${siteUrl}/api/payments/mercadopago/webhook`,
  };

  const res = await fetch(`${baseUrl}/preferences`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.accessToken}`,
    },
    body: JSON.stringify(preferenceBody),
  });

  if (!res.ok) {
    const errorData = await res.json();
    throw new Error(`MP: error creando preferencia (${res.status}) ${JSON.stringify(errorData)}`);
  }

  const data = await res.json();

  // Retornar resultado unificado con URL de redirección
  const paymentUrl = getPaymentUrl(data);
  return {
    id: data.id,
    status: "PENDING", // La preferencia siempre inicia en PENDING hasta que el usuario paga
    amountInCents: input.amountInCents,
    reference: data.external_reference || input.reference,
    paymentMethodType: undefined,
    provider: "mercadopago" as const,
    url: paymentUrl,
  };
}

/**
 * Obtener estado de un PAGO (no preferencia) existente en Mercado Pago
 * NOTA: El ID que se consulta es el payment_id, no el preference_id
 * El payment_id viene en el webhook: data.id
 */
export async function getTransaction(paymentId: string, tenantSlug?: string | null): Promise<TransactionResult> {
  const config = await getEffectiveMPConfig(tenantSlug);

  // El endpoint de pagos es /v1/payments/{id}, no /preferences
  const baseUrl = "https://api.mercadopago.com/v1";

  const res = await fetch(`${baseUrl}/payments/${paymentId}`, {
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(`MP: error consultando pago (${res.status})`);
  }

  const data = await res.json();

  // Mapear estados de MP a nuestros estados unificados
  // Estados MP: approved, pending, in_process, rejected, cancelled, refunded, charged_back
  let status: TransactionResult["status"] = "PENDING";
  switch (data.status) {
    case "approved":
      status = "APPROVED";
      break;
    case "pending":
    case "in_process":
      status = "PENDING";
      break;
    case "rejected":
      status = "DECLINED";
      break;
    case "cancelled":
    case "refunded":
    case "charged_back":
      status = "ERROR";
      break;
  }

  return {
    id: data.id.toString(),
    status,
    amountInCents: Math.round((data.transaction_amount || 0) * 100),
    reference: data.external_reference || data.id.toString(),
    paymentMethodType: data.payment_method_id,
    provider: "mercadopago" as const,
  };
}

/**
 * Verificar firma del webhook de Mercado Pago
 *
 * Mercado Pago firma los webhooks con HMAC-SHA256.
 * El header `x-signature` contiene: ts=<timestamp>,v1=<hash>
 * El manifest a firmar es: id=<data.id>;request-id=<x-request-id>;ts=<ts>
 *
 * Referencia: https://www.mercadopago.com.ar/developers/en/reference/webhooks
 */
export async function verifyWebhookSignature(
  rawBody: string,
  signatureHeaders: Record<string, string>,
  tenantSlug?: string | null
): Promise<boolean> {
  const secret = (await getEffectiveMPConfig(tenantSlug)).webhookSecret || "";

  if (!secret) {
    console.error("[MP] Webhook secret no configurado en Admin > Payment Methods > Configuración de Mercado Pago");
    return false;
  }

  const signatureHeader = signatureHeaders["x-signature"] || signatureHeaders["x-signature-sha256"];

  if (!signatureHeader) {
    console.error("[MP] No se encontró header x-signature en webhook");
    return false;
  }

  // Parsear el header: "ts=1234567890,v1=abcdef123456"
  const parts = signatureHeader.split(",");
  let ts = "";
  let v1 = "";
  for (const part of parts) {
    const [key, value] = part.split("=");
    if (key === "ts") ts = value;
    if (key === "v1") v1 = value;
  }

  if (!ts || !v1) {
    console.error("[MP] Formato de x-signature inválido:", signatureHeader);
    return false;
  }

  // Obtener el request-id del header
  const requestId = signatureHeaders["x-request-id"] || "";

  // Parsear el body para obtener data.id
  let dataId = "";
  try {
    const body = JSON.parse(rawBody);
    dataId = body?.data?.id?.toString() || "";
  } catch {
    console.error("[MP] No se pudo parsear body del webhook");
    return false;
  }

  if (!dataId) {
    console.error("[MP] data.id no encontrado en webhook");
    return false;
  }

  // Construir el manifest según especificación de MP
  // manifest = `id=${dataId};request-id=${requestId};ts=${ts}`
  const manifest = `id=${dataId};request-id=${requestId};ts=${ts}`;

  // Calcular HMAC-SHA256 con el secret
  const { createHmac } = await import("crypto");
  const expectedSignature = createHmac("sha256", secret).update(manifest).digest("hex");

  // Comparar firmas (timing-safe comparison idealmente)
  const isValid = expectedSignature.toLowerCase() === v1.toLowerCase();

  if (!isValid) {
    console.error("[MP] Firma de webhook inválida", {
      manifest,
      expected: expectedSignature.substring(0, 10) + "...",
      received: v1.substring(0, 10) + "...",
    });
  }

  return isValid;
}

/**
 * Helper: Generar URL de redirección para pagar con MP
 * En el frontend, usarás esta URL en un <a href> o window.location
 */
export function getPaymentUrl(data: any): string {
  const env = getMercadoPagoConfig().env;

  if (env === "production") {
    return data.init_point || `https://www.mercadopago.com/checkout/preference/${data.id}`;
  }

  return data.sandbox_init_point || `https://sandbox.mercadopago.com/checkout/preference/${data.id}`;
}
