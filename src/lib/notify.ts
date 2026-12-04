import nodemailer from "nodemailer";
import tls from "node:tls";
import type { NotificationStatus } from "./signups";

function getSmtpTlsOptions() {
  const getCa = (tls as unknown as {
    getCACertificates?: (type: "default" | "system") => string[];
  }).getCACertificates;

  if (typeof getCa === "function") {
    return { ca: [...getCa("default"), ...getCa("system")] };
  }
  return undefined;
}

export const DEFAULT_NOTIFY_EMAIL = "workflowafrica100@gmail.com";

export interface MailConfigState {
  configured: boolean;
  provider: "gmail_smtp" | "custom_smtp" | "resend" | "none";
  targetEmail: string;
}

export function getMailConfigState(): MailConfigState {
  const targetEmail =
    process.env.FLOW_NOTIFY_EMAIL?.trim() || DEFAULT_NOTIFY_EMAIL;

  if (process.env.GMAIL_APP_PASSWORD?.trim()) {
    return { configured: true, provider: "gmail_smtp", targetEmail };
  }
  if (
    process.env.SMTP_HOST?.trim() &&
    process.env.SMTP_USER?.trim() &&
    process.env.SMTP_PASS?.trim()
  ) {
    return { configured: true, provider: "custom_smtp", targetEmail };
  }
  if (process.env.RESEND_API_KEY?.trim()) {
    return { configured: true, provider: "resend", targetEmail };
  }
  return { configured: false, provider: "none", targetEmail };
}

export async function sendJoinNotification(params: {
  memberEmail: string;
  joinedAt: string;
  totalSignups: number;
  isTest?: boolean;
}): Promise<{ status: NotificationStatus; detail: string }> {
  const config = getMailConfigState();
  const target = config.targetEmail;

  const subject = params.isTest
    ? "FLOW Community: Notification connection test"
    : `New Flow signup: ${params.memberEmail}`;

  const textBody = params.isTest
    ? [
        "This test confirms Flow Community signup notifications are connected to your Gmail inbox.",
        "",
        `Recipient: ${target}`,
        `Timestamp: ${params.joinedAt}`,
        `Total recorded signups: ${params.totalSignups}`,
      ].join("\n")
    : [
        "A new builder just joined Flow Community.",
        "",
        `Member email: ${params.memberEmail}`,
        `Joined at: ${params.joinedAt}`,
        `Total recorded signups: ${params.totalSignups}`,
        "",
        "Open /admin on your Flow site to view the full member email list.",
      ].join("\n");

  const htmlBody = `
    <div style="font-family: Arial, sans-serif; background:#000000; color:#ffffff; padding:32px;">
      <div style="max-width:520px; margin:0 auto; border:1px solid #313131; background:#181818; border-radius:16px; padding:28px;">
        <p style="margin:0 0 12px; font-size:12px; letter-spacing:0.08em; text-transform:uppercase; color:#c7c7c7;">FLOW Community</p>
        <h1 style="margin:0 0 16px; font-size:24px; color:#ffffff;">${
          params.isTest ? "Notification test delivered" : "New builder joined Flow"
        }</h1>
        <p style="margin:0 0 16px; font-size:16px; color:#c7c7c7; line-height:1.5;">
          ${
            params.isTest
              ? "Your Gmail notification pipeline is active."
              : `Email submitted: <strong style="color:#ffffff;">${params.memberEmail}</strong>`
          }
        </p>
        <p style="margin:0; font-size:14px; color:#c7c7c7;">
          Recorded at: ${params.joinedAt}<br/>
          Total members in queue: ${params.totalSignups}
        </p>
      </div>
    </div>
  `;

  if (config.provider === "gmail_smtp") {
    try {
      const gmailUser =
        process.env.GMAIL_USER?.trim() || DEFAULT_NOTIFY_EMAIL;
      const appPassword = process.env.GMAIL_APP_PASSWORD!.trim().replace(/\s+/g, "");

      const smtpTls = getSmtpTlsOptions();
      const transporter = nodemailer.createTransport({
        host: "smtp.gmail.com",
        port: 465,
        secure: true,
        ...(smtpTls ? { tls: smtpTls } : {}),
        auth: {
          user: gmailUser,
          pass: appPassword,
        },
      });

      await transporter.sendMail({
        from: `FLOW Community <${gmailUser}>`,
        to: target,
        replyTo: params.isTest ? target : params.memberEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });

      return {
        status: "sent",
        detail: `Delivered via Gmail SMTP to ${target}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Gmail SMTP error";
      return {
        status: "failed",
        detail: `Gmail SMTP delivery failed: ${msg}`,
      };
    }
  }

  if (config.provider === "custom_smtp") {
    try {
      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST!.trim(),
        port,
        secure: port === 465,
        auth: {
          user: process.env.SMTP_USER!.trim(),
          pass: process.env.SMTP_PASS!.trim(),
        },
      });

      await transporter.sendMail({
        from: process.env.SMTP_FROM?.trim() || process.env.SMTP_USER!.trim(),
        to: target,
        replyTo: params.isTest ? target : params.memberEmail,
        subject,
        text: textBody,
        html: htmlBody,
      });

      return {
        status: "sent",
        detail: `Delivered via SMTP to ${target}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "SMTP error";
      return {
        status: "failed",
        detail: `SMTP delivery failed: ${msg}`,
      };
    }
  }

  if (config.provider === "resend") {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY!.trim()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from:
            process.env.RESEND_FROM_EMAIL?.trim() ||
            "Flow Community <onboarding@resend.dev>",
          to: [target],
          reply_to: params.isTest ? target : params.memberEmail,
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });

      if (!res.ok) {
        const errBody = await res.text();
        return {
          status: "failed",
          detail: `Resend API error (${res.status}): ${errBody.slice(0, 140)}`,
        };
      }

      return {
        status: "sent",
        detail: `Delivered via Resend to ${target}`,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resend request failed";
      return {
        status: "failed",
        detail: `Resend request failed: ${msg}`,
      };
    }
  }

  return {
    status: "pending_smtp_config",
    detail: `Saved to /admin. Add GMAIL_APP_PASSWORD in .env.local to trigger live Gmail alerts to ${target}.`,
  };
}
