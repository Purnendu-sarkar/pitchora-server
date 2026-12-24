import { Role } from "@prisma/client";
import { env } from "../config/env.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function buildClientUrl(path: string): string {
  const base = env.CLIENT_URL.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}

interface BrandedEmailLayoutOptions {
  eyebrow: string;
  headline: string;
  recipientName: string;
  bodyHtml: string;
  ctaLabel: string;
  ctaPath: string;
  footerNote?: string;
}

export function renderBrandedEmailLayout(
  opts: BrandedEmailLayoutOptions,
): string {
  const ctaUrl = buildClientUrl(opts.ctaPath);
  const safeName = escapeHtml(opts.recipientName);
  const safeEyebrow = escapeHtml(opts.eyebrow);
  const safeHeadline = escapeHtml(opts.headline);
  const safeCta = escapeHtml(opts.ctaLabel);
  const safeFooterNote = opts.footerNote ? escapeHtml(opts.footerNote) : null;

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width,initial-scale=1" />
    <title>${safeHeadline}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#F4F6EF;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1C2B24;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#F4F6EF;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#FFFFFF;border:1px solid #E2E8D8;border-radius:16px;overflow:hidden;">
            <!-- Header wordmark (styled text fallback works without external images) -->
            <tr>
              <td style="background-color:#14362B;padding:24px 28px;">
                <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td style="background-color:#D7F651;color:#14362B;font-weight:800;font-size:16px;line-height:1;padding:7px 11px;border-radius:8px;letter-spacing:-0.02em;">
                      P
                    </td>
                    <td style="padding-left:10px;color:#FBF9F1;font-size:20px;font-weight:700;letter-spacing:-0.02em;">
                      pitchora
                    </td>
                  </tr>
                </table>
                <p style="margin:14px 0 4px 0;font-size:11px;font-weight:700;letter-spacing:0.14em;text-transform:uppercase;color:#D7F651;">
                  ${safeEyebrow}
                </p>
                <h1 style="margin:0;font-size:24px;line-height:1.25;font-weight:700;color:#FBF9F1;">
                  ${safeHeadline}
                </h1>
              </td>
            </tr>

            <!-- Main content -->
            <tr>
              <td style="padding:28px;font-size:15px;line-height:1.6;color:#1C2B24;">
                <p style="margin:0 0 14px 0;">Hi <strong>${safeName}</strong>,</p>
                ${opts.bodyHtml}
                <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 18px 0;">
                  <tr>
                    <td style="background-color:#D7F651;border-radius:10px;">
                      <a href="${escapeHtml(ctaUrl)}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#14362B;text-decoration:none;">
                        ${safeCta}
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0;font-size:12px;color:#526358;">
                  Or open this link in your browser:<br />
                  <a href="${escapeHtml(ctaUrl)}" style="color:#14362B;word-break:break-all;">${escapeHtml(ctaUrl)}</a>
                </p>
              </td>
            </tr>

            <!-- Footer -->
            <tr>
              <td style="background-color:#FBF9F1;border-top:1px solid #E2E8D8;padding:18px 28px;font-size:12px;line-height:1.5;color:#526358;">
                ${safeFooterNote ? `<p style="margin:0 0 6px 0;">${safeFooterNote}</p>` : ""}
                <p style="margin:0;font-weight:600;color:#14362B;">Find your turf. Book your hour. Play your game.</p>
                <p style="margin:4px 0 0 0;">Pitchora · Smart Turf Booking · Dhaka</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function buildWelcomeEmail(params: { name: string; role: Role }) {
  const isOwner = params.role === Role.TURF_OWNER;
  const ctaPath = isOwner ? "/dashboard/owner" : "/dashboard/player";
  const ctaUrl = buildClientUrl(ctaPath);
  const subject = "Welcome to Pitchora — your account is ready";

  const text = isOwner
    ? [
        `Hi ${params.name},`,
        "",
        "Welcome to Pitchora! Your Turf Owner account is active and ready.",
        "Next steps:",
        "- Add your first venue from your Owner Dashboard (new listings start in Pending status for admin approval).",
        "- Upload up to 8 venue photos, review hourly slot requests, and track verified payouts.",
        "",
        `Open your Owner Dashboard: ${ctaUrl}`,
        "",
        "Find your turf. Book your hour. Play your game.",
        "Pitchora",
      ].join("\n")
    : [
        `Hi ${params.name},`,
        "",
        "Welcome to Pitchora! Your Player account is active and ready.",
        "You can browse approved Dhaka turfs by area and sport, inspect live hourly slots in Asia/Dhaka time, and book with zero double-booking conflicts.",
        "",
        `Go to your Player Dashboard: ${ctaUrl}`,
        "",
        "Find your turf. Book your hour. Play your game.",
        "Pitchora",
      ].join("\n");

  const bodyHtml = isOwner
    ? `
      <p style="margin:0 0 12px 0;">Welcome to Pitchora! Your <strong>Turf Owner</strong> account is active and ready to manage venue listings.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FBF9F1;border:1px solid #E2E8D8;border-radius:12px;padding:14px 16px;margin:14px 0;">
        <tr>
          <td style="font-size:14px;line-height:1.6;color:#1C2B24;">
            <strong>What you can do next:</strong><br />
            • Add your first turf listing and upload venue photos.<br />
            • Note: New turfs enter <strong>Pending</strong> status until reviewed by an admin.<br />
            • Approve incoming booking requests and track verified payouts.
          </td>
        </tr>
      </table>
    `
    : `
      <p style="margin:0 0 12px 0;">Welcome to Pitchora! Your <strong>Player</strong> account is active and ready to kick off.</p>
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FBF9F1;border:1px solid #E2E8D8;border-radius:12px;padding:14px 16px;margin:14px 0;">
        <tr>
          <td style="font-size:14px;line-height:1.6;color:#1C2B24;">
            <strong>What you can do next:</strong><br />
            • Discover approved Dhaka turfs by area, sport type, and hourly rate.<br />
            • Check live hourly slots and request your match with slot-lock protection.<br />
            • Pay after owner approval and download PDF invoices anytime.
          </td>
        </tr>
      </table>
    `;

  const html = renderBrandedEmailLayout({
    eyebrow: isOwner ? "Venue Partner Onboarding" : "Welcome Aboard",
    headline: "Your Pitchora account is ready",
    recipientName: params.name,
    bodyHtml,
    ctaLabel: isOwner ? "Open Owner Dashboard" : "Open Player Dashboard",
    ctaPath,
    footerNote: "Your account is active right away — no separate verification step required.",
  });

  return { subject, text, html };
}

interface RoleChangeCopy {
  subject: string;
  headline: string;
  introText: string;
  introHtml: string;
  sectionTitle: string;
  bullets: string[];
  ctaLabel: string;
  ctaPath: string;
  footerNote: string;
}

const ROLE_CHANGE_COPY: Record<Role, RoleChangeCopy> = {
  [Role.ADMIN]: {
    subject: "You now have Pitchora Admin access",
    headline: "You are now a Pitchora Admin",
    introText: "Your Pitchora account role has been updated to Admin.",
    introHtml:
      "An administrator has updated your Pitchora account to <strong>Admin</strong>.",
    sectionTitle: "Your Admin Console permissions:",
    bullets: [
      "View user details, change roles, and block or restore accounts.",
      "Review and moderate pending turf listings (Approve / Reject / Suspend).",
      "Audit all platform bookings and SSLCommerz payment records.",
    ],
    ctaLabel: "Open Admin Console",
    ctaPath: "/dashboard/admin",
    footerNote:
      "If you weren't expecting this permission change, review account activity in the Admin Console.",
  },
  [Role.TURF_OWNER]: {
    subject: "Your Pitchora account is now a Turf Owner",
    headline: "You are now a Pitchora Turf Owner",
    introText: "Your Pitchora account role has been updated to Turf Owner.",
    introHtml:
      "An administrator has updated your Pitchora account to <strong>Turf Owner</strong>.",
    sectionTitle: "What you can do from your Owner Dashboard:",
    bullets: [
      "Add turf listings and upload gallery photos (new listings enter Pending until approved).",
      "Approve or reject incoming hourly booking requests.",
      "Track verified payouts and 7-day revenue analytics.",
    ],
    ctaLabel: "Open Owner Dashboard",
    ctaPath: "/dashboard/owner",
    footerNote:
      "If you weren't expecting this role change, please check your account settings.",
  },
  [Role.PLAYER]: {
    subject: "Your Pitchora account is now a Player",
    headline: "You are now a Pitchora Player",
    introText: "Your Pitchora account role has been updated to Player.",
    introHtml:
      "An administrator has updated your Pitchora account to <strong>Player</strong>.",
    sectionTitle: "What you can do from your Player Dashboard:",
    bullets: [
      "Browse and filter approved Dhaka turfs by area, sport, and hourly price.",
      "Request hourly slots with database slot-lock protection against double bookings.",
      "Pay online after owner approval and download verified PDF invoices.",
    ],
    ctaLabel: "Open Player Dashboard",
    ctaPath: "/dashboard/player",
    footerNote:
      "If you weren't expecting this role change, please check your account settings.",
  },
};

export function buildRoleChangedEmail(params: { name: string; role: Role }) {
  const copy = ROLE_CHANGE_COPY[params.role];
  const ctaUrl = buildClientUrl(copy.ctaPath);

  const text = [
    `Hi ${params.name},`,
    "",
    copy.introText,
    copy.sectionTitle,
    ...copy.bullets.map((line) => `- ${line}`),
    "",
    `${copy.ctaLabel}: ${ctaUrl}`,
    "",
    "Find your turf. Book your hour. Play your game.",
    "Pitchora",
  ].join("\n");

  const bulletsHtml = copy.bullets
    .map((line) => `• ${escapeHtml(line)}`)
    .join("<br />\n          ");

  const bodyHtml = `
    <p style="margin:0 0 12px 0;">${copy.introHtml}</p>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FBF9F1;border:1px solid #E2E8D8;border-radius:12px;padding:14px 16px;margin:14px 0;">
      <tr>
        <td style="font-size:14px;line-height:1.6;color:#1C2B24;">
          <strong>${escapeHtml(copy.sectionTitle)}</strong><br />
          ${bulletsHtml}
        </td>
      </tr>
    </table>
  `;

  const html = renderBrandedEmailLayout({
    eyebrow: "Role Updated",
    headline: copy.headline,
    recipientName: params.name,
    bodyHtml,
    ctaLabel: copy.ctaLabel,
    ctaPath: copy.ctaPath,
    footerNote: copy.footerNote,
  });

  return { subject: copy.subject, text, html };
}

export function buildAdminPromotionEmail(params: { name: string }) {
  return buildRoleChangedEmail({ name: params.name, role: Role.ADMIN });
}
