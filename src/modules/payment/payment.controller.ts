import type { Request, Response } from "express";
import { env } from "../../config/env.js";
import { sendSuccess } from "../../utils/api-response.js";
import { createBookingInvoicePdf } from "./invoice.service.js";
import type {
  AdminListPaymentsQuery,
  InitiatePaymentInput,
  ListPaymentsQuery,
} from "./payment.schema.js";
import {
  initiatePayment,
  listAdminPayments,
  listOwnerPayments,
  listPlayerPayments,
  recordFailOrCancelCallback,
  validateAndConfirmPayment,
} from "./payment.service.js";

function readCallbackString(
  body: Record<string, unknown> | undefined,
  key: string,
): string | undefined {
  const val = body?.[key];
  return typeof val === "string" && val.trim() !== "" ? val.trim() : undefined;
}

export async function initiatePaymentHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { bookingId } = req.body as InitiatePaymentInput;
  const result = await initiatePayment(req.user!.id, bookingId);

  sendSuccess(res, {
    message: "Payment session initiated",
    data: result,
  });
}

export async function paymentSuccessCallbackHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const tranId = readCallbackString(body, "tran_id");
  const valId = readCallbackString(body, "val_id");

  const result = await validateAndConfirmPayment({
    tranId,
    valId,
    rawCallback: body,
  });

  const query = result.bookingId
    ? `?bookingId=${encodeURIComponent(result.bookingId)}`
    : "";

  if (result.confirmed) {
    res.redirect(303, `${env.CLIENT_URL}/payment/success${query}`);
    return;
  }

  res.redirect(303, `${env.CLIENT_URL}/payment/failed${query}`);
}

export async function paymentFailCallbackHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const tranId = readCallbackString(body, "tran_id");

  const { bookingId } = await recordFailOrCancelCallback({
    tranId,
    attemptStatus: "FAILED",
    rawCallback: body,
  });

  const query = bookingId
    ? `?bookingId=${encodeURIComponent(bookingId)}`
    : "";
  res.redirect(303, `${env.CLIENT_URL}/payment/failed${query}`);
}

export async function paymentCancelCallbackHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const tranId = readCallbackString(body, "tran_id");

  await recordFailOrCancelCallback({
    tranId,
    attemptStatus: "CANCELLED",
    rawCallback: body,
  });

  res.redirect(303, `${env.CLIENT_URL}/dashboard/player/bookings`);
}

export async function paymentIpnHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const body = (req.body ?? {}) as Record<string, unknown>;
  const tranId = readCallbackString(body, "tran_id");
  const valId = readCallbackString(body, "val_id");

  const result = await validateAndConfirmPayment({
    tranId,
    valId,
    rawCallback: body,
  });

  sendSuccess(res, {
    message: result.confirmed
      ? "IPN processed and payment confirmed"
      : "IPN received (payment not confirmed)",
    data: result,
  });
}

export async function getMyPaymentsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListPaymentsQuery;
  const { payments, meta } = await listPlayerPayments(req.user!.id, query);

  sendSuccess(res, {
    message: "Your payments retrieved successfully",
    data: payments,
    meta,
  });
}

export async function getOwnerPaymentsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as ListPaymentsQuery;
  const { payments, meta, summary } = await listOwnerPayments(
    req.user!.id,
    query,
  );

  sendSuccess(res, {
    message: "Owner payments retrieved successfully",
    data: { payments, summary },
    meta,
  });
}

export async function getAdminPaymentsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const query = req.validatedQuery as AdminListPaymentsQuery;
  const { payments, meta, summary } = await listAdminPayments(query);

  sendSuccess(res, {
    message: "Admin payments retrieved successfully",
    data: { payments, summary },
    meta,
  });
}

export async function downloadBookingInvoiceHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const { id } = req.validatedParams as { id: string };
  const { filename, doc } = await createBookingInvoicePdf(
    { id: req.user!.id, role: req.user!.role },
    id,
  );

  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  doc.pipe(res);
}
