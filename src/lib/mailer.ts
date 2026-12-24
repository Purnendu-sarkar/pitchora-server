import nodemailer, { type Transporter } from "nodemailer";
import {
  env,
  isBrevoConfigured,
  isSmtpTransportConfigured,
} from "../config/env.js";

const BREVO_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const BREVO_TIMEOUT_MS = 10_000;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

let transporter: Transporter | null = null;

function getSmtpTransporter(): Transporter | null {
  if (!isSmtpTransportConfigured) {
    return null;
  }

  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 10000,
      auth: {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      },
    });
  }

  return transporter;
}

export function parseSenderIdentity(
  mailFrom?: string,
  fallbackEmail?: string,
): { name: string; email: string } | null {
  const candidates = [mailFrom, fallbackEmail];

  for (const raw of candidates) {
    if (!raw) continue;
    const cleaned = raw.trim().replace(/^["']|["']$/g, "").trim();
    if (!cleaned) continue;

    const angleMatch = /^(?:"?([^"<]+?)"?\s*)?<([^>\s]+@[^>\s]+)>$/.exec(
      cleaned,
    );
    if (angleMatch) {
      const email = angleMatch[2]!.trim();
      if (EMAIL_REGEX.test(email)) {
        return {
          name: angleMatch[1]?.trim() || "Pitchora",
          email,
        };
      }
    }

    if (EMAIL_REGEX.test(cleaned)) {
      return {
        name: "Pitchora",
        email: cleaned,
      };
    }
  }

  return null;
}

export interface SendMailOptions {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendMailResult {
  sent: boolean;
  skipped?: boolean;
  messageId?: string;
}

async function sendViaBrevo(options: SendMailOptions): Promise<SendMailResult> {
  const sender = parseSenderIdentity(env.MAIL_FROM, env.SMTP_USER);
  if (!sender) {
    console.error(
      "[mailer:brevo] Missing or invalid MAIL_FROM sender email; skipping send.",
    );
    return { sent: false };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), BREVO_TIMEOUT_MS);

  try {
    const response = await fetch(BREVO_ENDPOINT, {
      method: "POST",
      headers: {
        "api-key": env.BREVO_API_KEY!,
        "content-type": "application/json",
        accept: "application/json",
      },
      body: JSON.stringify({
        sender,
        to: [{ email: options.to }],
        subject: options.subject,
        htmlContent: options.html,
        textContent: options.text,
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      const errorBody = (await response.text().catch(() => "")).slice(0, 300);
      console.error(
        `[mailer:brevo] Failed to send email (${response.status}):`,
        errorBody,
      );
      return { sent: false };
    }

    const payload = (await response.json().catch(() => ({}))) as {
      messageId?: string;
    };
    const messageId = payload.messageId ?? undefined;
    console.log(
      `[mailer:brevo] Sent email "${options.subject}" to ${options.to} (messageId: ${messageId ?? "unknown"})`,
    );
    return { sent: true, messageId };
  } catch (error) {
    console.error("[mailer:brevo] Request error:", error);
    return { sent: false };
  } finally {
    clearTimeout(timer);
  }
}

export async function sendMail(
  options: SendMailOptions,
): Promise<SendMailResult> {
  if (isBrevoConfigured) {
    return sendViaBrevo(options);
  }

  const client = getSmtpTransporter();
  if (!client) {
    console.log(
      `[mailer] SMTP not configured; skipping email "${options.subject}" to ${options.to}`,
    );
    return { sent: false, skipped: true };
  }

  try {
    const info = await client.sendMail({
      from: env.MAIL_FROM,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
    console.log(
      `[mailer:smtp] Sent email "${options.subject}" to ${options.to} (messageId: ${info.messageId})`,
    );
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error("[mailer:smtp] Failed to send email:", error);
    return { sent: false };
  }
}
