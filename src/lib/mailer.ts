import nodemailer, { type Transporter } from "nodemailer";
import { env, isSmtpConfigured } from "../config/env.js";

let transporter: Transporter | null = null;

function getTransporter(): Transporter | null {
  if (!isSmtpConfigured) {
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

export async function sendMail(
  options: SendMailOptions,
): Promise<SendMailResult> {
  const client = getTransporter();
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
      `[mailer] Sent email "${options.subject}" to ${options.to} (messageId: ${info.messageId})`,
    );
    return { sent: true, messageId: info.messageId };
  } catch (error) {
    console.error("[mailer] Failed to send email:", error);
    return { sent: false };
  }
}
