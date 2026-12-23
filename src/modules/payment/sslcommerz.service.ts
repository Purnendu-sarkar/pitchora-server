import { env, isSslcommerzConfigured } from "../../config/env.js";
import { ApiError } from "../../utils/api-error.js";

function getSslcommerzBaseUrl(): string {
  return env.SSLCOMMERZ_IS_SANDBOX
    ? "https://sandbox.sslcommerz.com"
    : "https://securepay.sslcommerz.com";
}

export function ensureSslcommerzConfigured(): void {
  if (!isSslcommerzConfigured) {
    throw new ApiError(503, "Payment is not configured");
  }
}

export interface SslcommerzSessionInput {
  transactionId: string;
  amount: number;
  productName: string;
  customerName: string;
  customerEmail: string;
  customerAddress: string;
  customerCity: string;
  customerPhone: string;
}

export interface SslcommerzInitResponse {
  status?: string;
  failedreason?: string;
  GatewayPageURL?: string;
  sessionkey?: string;
  [key: string]: unknown;
}

export interface SslcommerzValidationResponse {
  status?: string;
  tran_id?: string;
  val_id?: string;
  amount?: string;
  currency_amount?: string;
  currency_type?: string;
  currency?: string;
  bank_tran_id?: string;
  card_type?: string;
  [key: string]: unknown;
}

export async function initiateSslcommerzSession(
  input: SslcommerzSessionInput,
): Promise<{ gatewayUrl: string; raw: SslcommerzInitResponse }> {
  ensureSslcommerzConfigured();

  const baseUrl = getSslcommerzBaseUrl();
  const callbackBase = `${env.SERVER_PUBLIC_URL}/api/v1/payments`;

  // Official SSLCommerz v4 hosted checkout fields
  const form = new URLSearchParams({
    store_id: env.SSLCOMMERZ_STORE_ID!,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD!,
    total_amount: String(input.amount),
    currency: "BDT",
    tran_id: input.transactionId,
    success_url: `${callbackBase}/success`,
    fail_url: `${callbackBase}/fail`,
    cancel_url: `${callbackBase}/cancel`,
    ipn_url: `${callbackBase}/ipn`,
    shipping_method: "NO",
    product_name: input.productName,
    product_category: "Sports Turf Booking",
    product_profile: "general",
    cus_name: input.customerName,
    cus_email: input.customerEmail,
    cus_add1: input.customerAddress,
    cus_city: input.customerCity,
    cus_postcode: "1200",
    cus_country: "Bangladesh",
    cus_phone: input.customerPhone,
  });

  const response = await fetch(`${baseUrl}/gwprocess/v4/api.php`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form.toString(),
  });

  if (!response.ok) {
    throw new Error(`SSLCommerz session API responded with ${response.status}`);
  }

  const data = (await response.json()) as SslcommerzInitResponse;
  if (data.status !== "SUCCESS" || !data.GatewayPageURL) {
    throw new Error(
      data.failedreason || "SSLCommerz failed to create a checkout session",
    );
  }

  return {
    gatewayUrl: data.GatewayPageURL,
    raw: data,
  };
}

export async function validateSslcommerzTransaction(
  valId: string,
): Promise<SslcommerzValidationResponse> {
  ensureSslcommerzConfigured();

  const baseUrl = getSslcommerzBaseUrl();
  const params = new URLSearchParams({
    val_id: valId,
    store_id: env.SSLCOMMERZ_STORE_ID!,
    store_passwd: env.SSLCOMMERZ_STORE_PASSWORD!,
    v: "1",
    format: "json",
  });

  const response = await fetch(
    `${baseUrl}/validator/api/validationserverAPI.php?${params.toString()}`,
    { method: "GET" },
  );

  if (!response.ok) {
    throw new Error(
      `SSLCommerz validation API responded with ${response.status}`,
    );
  }

  return (await response.json()) as SslcommerzValidationResponse;
}
