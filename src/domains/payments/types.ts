export type PaymentProvider = "wompi" | "mercadopago" | "stripe" | "manual";

export interface CreateTransactionInput {
  amountInCents: number;
  email: string;
  reference: string;
  currency?: "COP" | "ARS" | "CLP" | "MXN" | "BRL";
  cardToken?: string;
  installments?: number;
  provider?: PaymentProvider;
  returnUrl?: string;
  customerData?: {
    full_name?: string;
    phone_number?: string;
    legal_id?: string;
    legal_id_type?: "CC" | "NIT" | "RUC" | "CPF" | "CNPJ";
  };
}

export interface TransactionResult {
  id: string;
  status: "APPROVED" | "PENDING" | "DECLINED" | "ERROR" | "PENDING_REVIEW";
  amountInCents: number;
  reference: string;
  paymentMethodType?: string;
  provider: PaymentProvider;
  qrCodeDataUrl?: string;
  url?: string; // URL de checkout/redirección (Mercado Pago, Wompi Web Checkout)
}

export interface WebhookEvent {
  id: string;
  type:
    | "payment.approved"
    | "payment.declined"
    | "payment.pending"
    | "payment.refunded";
  data: any;
  provider: PaymentProvider;
  timestamp: string;
}

export interface PaymentConfig {
  provider: PaymentProvider;
  environment: "sandbox" | "production";
  enabled: boolean;
}