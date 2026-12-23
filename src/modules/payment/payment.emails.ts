interface PaymentEmailContext {
  recipientName: string;
  counterpartName: string;
  turfName: string;
  area: string;
  bookingDate: string;
  slotLabel: string;
  amountTaka: number;
  transactionId: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function buildPlayerPaymentConfirmedEmail(ctx: PaymentEmailContext) {
  const subject = `Booking confirmed: ${ctx.turfName} (${ctx.bookingDate})`;
  const text = [
    `Hi ${ctx.recipientName},`,
    "",
    `Your payment of BDT ${ctx.amountTaka.toLocaleString("en-US")} has been verified and your booking is confirmed.`,
    `Turf: ${ctx.turfName} (${ctx.area})`,
    `Date & Slot: ${ctx.bookingDate} | ${ctx.slotLabel}`,
    `Transaction ID: ${ctx.transactionId}`,
    "",
    "See you on the pitch — Pitchora",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#0A0F0D;">
      <div style="background:#052E16;color:#FAFAF8;padding:18px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;font-size:18px;">Pitchora — Booking Confirmed</h2>
      </div>
      <div style="border:1px solid #E2E6E3;border-top:none;padding:24px;border-radius:0 0 8px 8px;">
        <p>Hi ${escapeHtml(ctx.recipientName)},</p>
        <p>Your payment has been verified and your turf slot is confirmed.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
          <tr><td style="padding:6px 0;color:#525B56;">Turf</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(ctx.turfName)} (${escapeHtml(ctx.area)})</td></tr>
          <tr><td style="padding:6px 0;color:#525B56;">Date &amp; Time</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(ctx.bookingDate)} · ${escapeHtml(ctx.slotLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#525B56;">Amount Paid</td><td style="padding:6px 0;font-weight:600;">BDT ${ctx.amountTaka.toLocaleString("en-US")}</td></tr>
          <tr><td style="padding:6px 0;color:#525B56;">Transaction ID</td><td style="padding:6px 0;font-family:monospace;">${escapeHtml(ctx.transactionId)}</td></tr>
        </table>
        <p style="color:#525B56;font-size:13px;">Find your turf. Book your hour. Play your game.</p>
      </div>
    </div>
  `;

  return { subject, text, html };
}

export function buildOwnerBookingConfirmedEmail(ctx: PaymentEmailContext) {
  const subject = `New confirmed booking: ${ctx.turfName} (${ctx.bookingDate})`;
  const text = [
    `Hi ${ctx.recipientName},`,
    "",
    `${ctx.counterpartName} completed payment for ${ctx.turfName}.`,
    `Date & Slot: ${ctx.bookingDate} | ${ctx.slotLabel}`,
    `Amount: BDT ${ctx.amountTaka.toLocaleString("en-US")}`,
    `Transaction ID: ${ctx.transactionId}`,
    "",
    "Pitchora",
  ].join("\n");

  const html = `
    <div style="font-family:sans-serif;max-width:560px;margin:0 auto;color:#0A0F0D;">
      <div style="background:#052E16;color:#FAFAF8;padding:18px 24px;border-radius:8px 8px 0 0;">
        <h2 style="margin:0;font-size:18px;">Pitchora — New Confirmed Booking</h2>
      </div>
      <div style="border:1px solid #E2E6E3;border-top:none;padding:24px;border-radius:0 0 8px 8px;">
        <p>Hi ${escapeHtml(ctx.recipientName)},</p>
        <p><strong>${escapeHtml(ctx.counterpartName)}</strong> completed payment for <strong>${escapeHtml(ctx.turfName)}</strong>.</p>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:14px;">
          <tr><td style="padding:6px 0;color:#525B56;">Date &amp; Time</td><td style="padding:6px 0;font-weight:600;">${escapeHtml(ctx.bookingDate)} · ${escapeHtml(ctx.slotLabel)}</td></tr>
          <tr><td style="padding:6px 0;color:#525B56;">Amount</td><td style="padding:6px 0;font-weight:600;">BDT ${ctx.amountTaka.toLocaleString("en-US")}</td></tr>
          <tr><td style="padding:6px 0;color:#525B56;">Transaction ID</td><td style="padding:6px 0;font-family:monospace;">${escapeHtml(ctx.transactionId)}</td></tr>
        </table>
      </div>
    </div>
  `;

  return { subject, text, html };
}
