import type { Language, OrderRecord } from '../types.js';

export interface EmailEnv {
  RESEND_API_KEY?: string;
  EMAIL_FROM?: string;
}

function readEmailEnv(key: keyof EmailEnv, env?: EmailEnv): string {
  if (env && typeof env[key] === 'string') {
    return String(env[key]).trim();
  }
  if (typeof process !== 'undefined' && process.env && typeof process.env[key] === 'string') {
    return String(process.env[key]).trim();
  }
  return '';
}

export type EmailEventType =
  | 'registration'
  | 'order_confirmation'
  | 'payment_confirmation'
  | 'shipping_confirmation'
  | 'tracking_update'
  | 'password_reset';

export function isEmailConfigured(env?: EmailEnv): boolean {
  return Boolean(readEmailEnv('RESEND_API_KEY', env) && readEmailEnv('EMAIL_FROM', env));
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapLayout(title: string, bodyHtml: string, lang: Language): string {
  const footerNote = lang === 'fr'
    ? 'KILNIE Atelier — « Wear your little dream. » · Fabriqué à la demande avec soin.'
    : 'KILNIE Atelier — "Wear your little dream." · Sustainably crafted on demand.';

  return `
    <div style="background-color:#FFFCF7;padding:32px 16px;font-family:'DM Sans',Arial,sans-serif;color:#34313A;">
      <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #F2C6D8;border-radius:24px;overflow:hidden;">
        <div style="background:#F7DDE8;padding:24px 32px;text-align:center;">
          <div style="font-family:'Playfair Display',Georgia,serif;font-size:28px;letter-spacing:0.08em;color:#34313A;">KILNIE</div>
          <div style="font-size:11px;letter-spacing:0.18em;text-transform:uppercase;color:#85808A;margin-top:4px;">Wear your little dream.</div>
        </div>
        <div style="padding:32px;">
          <h1 style="font-family:'Playfair Display',Georgia,serif;font-size:22px;font-weight:500;margin:0 0 16px;color:#34313A;">${escapeHtml(title)}</h1>
          <div style="font-size:14px;line-height:1.6;color:#34313A;">
            ${bodyHtml}
          </div>
        </div>
        <div style="background:#FFFCF7;border-top:1px solid #F2C6D8;padding:18px 32px;text-align:center;font-size:11px;color:#85808A;">
          ${escapeHtml(footerNote)}
        </div>
      </div>
    </div>
  `;
}

function sanitizeSafeHttpUrl(raw?: string | null): string {
  if (!raw) return '';
  try {
    const parsed = new URL(String(raw).trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function buildTransactionalEmail(
  type: EmailEventType,
  lang: Language,
  data: {
    firstName?: string;
    order?: OrderRecord;
    resetUrl?: string;
  }
): { subject: string; html: string; text: string } {
  const name = escapeHtml(data.firstName || (lang === 'fr' ? 'Chère cliente' : 'Dear guest'));
  const orderId = escapeHtml(data.order?.orderId || 'ORD-SAMPLE');
  const tracking = escapeHtml(data.order?.trackingNumber || '');
  const safeTrackingUrl = sanitizeSafeHttpUrl(data.order?.trackingUrl);
  const trackingUrl = escapeHtml(safeTrackingUrl);
  const safeResetUrl = sanitizeSafeHttpUrl(data.resetUrl);

  if (type === 'registration') {
    const subject = lang === 'fr' ? 'Bienvenue chez KILNIE — Votre compte est prêt' : 'Welcome to KILNIE — Your Account Is Ready';
    const html = wrapLayout(
      subject,
      lang === 'fr'
        ? `<p>Bonjour ${name},</p><p>Merci d'avoir rejoint l'univers KILNIE. Chaque pièce de notre boutique est confectionnée à la demande avec douceur et précision.</p>`
        : `<p>Hello ${name},</p><p>Thank you for joining KILNIE. Every garment in our boutique is crafted on demand with care and timeless pastel elegance.</p>`,
      lang
    );
    const text = lang === 'fr'
      ? `Bonjour ${data.firstName || ''}, bienvenue chez KILNIE.`
      : `Hello ${data.firstName || ''}, welcome to KILNIE.`;
    return { subject, html, text };
  }

  if (type === 'order_confirmation') {
    const subject = lang === 'fr' ? `Confirmation de commande KILNIE (${orderId})` : `KILNIE Order Confirmation (${orderId})`;
    const totalLine = data.order ? `${data.order.totalUSD.toFixed(2)} USD (${data.order.currency})` : '';
    const html = wrapLayout(
      subject,
      lang === 'fr'
        ? `<p>Merci pour votre commande <strong>${orderId}</strong>.</p><p>Total : <strong>${escapeHtml(totalLine)}</strong></p><p>Votre commande entrera en production dès validation du paiement.</p>`
        : `<p>Thank you for your order <strong>${orderId}</strong>.</p><p>Total: <strong>${escapeHtml(totalLine)}</strong></p><p>Production begins automatically as soon as payment is verified.</p>`,
      lang
    );
    const text = lang === 'fr'
      ? `Commande KILNIE ${orderId} enregistrée.`
      : `KILNIE order ${orderId} received.`;
    return { subject, html, text };
  }

  if (type === 'payment_confirmation') {
    const subject = lang === 'fr' ? `Paiement confirmé — Commande ${orderId}` : `Payment Verified — Order ${orderId}`;
    const html = wrapLayout(
      subject,
      lang === 'fr'
        ? `<p>Votre paiement pour la commande <strong>${orderId}</strong> a été confirmé.</p><p>Votre pièce KILNIE est maintenant transmise à notre atelier d'impression Printful.</p>`
        : `<p>Your payment for order <strong>${orderId}</strong> has been verified.</p><p>Your KILNIE piece is now queued for made-to-order fulfillment via Printful.</p>`,
      lang
    );
    const text = lang === 'fr'
      ? `Paiement confirmé pour ${orderId}.`
      : `Payment verified for ${orderId}.`;
    return { subject, html, text };
  }

  if (type === 'shipping_confirmation') {
    const subject = lang === 'fr' ? `Votre commande KILNIE ${orderId} est expédiée` : `Your KILNIE Order ${orderId} Has Shipped`;
    const html = wrapLayout(
      subject,
      lang === 'fr'
        ? `<p>Bonne nouvelle ! Votre commande <strong>${orderId}</strong> vient d'être expédiée.</p>${tracking ? `<p>Numéro de suivi : <strong>${tracking}</strong></p>` : ''}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Suivre mon colis</a></p>` : ''}`
        : `<p>Wonderful news! Your order <strong>${orderId}</strong> is on its way to you.</p>${tracking ? `<p>Tracking number: <strong>${tracking}</strong></p>` : ''}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Track your shipment</a></p>` : ''}`,
      lang
    );
    const text = lang === 'fr'
      ? `Commande ${orderId} expédiée. Suivi : ${data.order?.trackingNumber || 'N/A'}`
      : `Order ${orderId} shipped. Tracking: ${data.order?.trackingNumber || 'N/A'}`;
    return { subject, html, text };
  }

  if (type === 'tracking_update') {
    const subject = lang === 'fr' ? `Mise à jour de suivi — Commande ${orderId}` : `Tracking Update — Order ${orderId}`;
    const html = wrapLayout(
      subject,
      lang === 'fr'
        ? `<p>Le suivi de votre commande <strong>${orderId}</strong> a été mis à jour.</p>${tracking ? `<p>Numéro de suivi : <strong>${tracking}</strong></p>` : ''}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Suivre mon colis</a></p>` : ''}`
        : `<p>Your order <strong>${orderId}</strong> has a new tracking update.</p>${tracking ? `<p>Tracking number: <strong>${tracking}</strong></p>` : ''}${trackingUrl ? `<p><a href="${trackingUrl}" style="color:#34313A;">Track your shipment</a></p>` : ''}`,
      lang
    );
    const text = lang === 'fr'
      ? `Mise à jour de suivi pour ${orderId} : ${data.order?.trackingNumber || ''}`
      : `Tracking update for ${orderId}: ${data.order?.trackingNumber || ''}`;
    return { subject, html, text };
  }

  const subject = lang === 'fr' ? 'Réinitialisation de votre mot de passe KILNIE' : 'Reset Your KILNIE Password';
  const html = wrapLayout(
    subject,
    lang === 'fr'
      ? `<p>Vous avez demandé à réinitialiser votre mot de passe KILNIE.</p>${safeResetUrl ? `<p><a href="${escapeHtml(safeResetUrl)}" style="color:#34313A;">Choisir un nouveau mot de passe</a></p>` : ''}`
      : `<p>You requested a password reset for your KILNIE account.</p>${safeResetUrl ? `<p><a href="${escapeHtml(safeResetUrl)}" style="color:#34313A;">Choose a new password</a></p>` : ''}`,
    lang
  );
  const text = lang === 'fr'
    ? 'Réinitialisez votre mot de passe KILNIE.'
    : 'Reset your KILNIE password.';
  return { subject, html, text };
}

export async function sendTransactionalEmail(
  params: {
    to: string;
    type: EmailEventType;
    language?: Language;
    firstName?: string;
    order?: OrderRecord;
    resetUrl?: string;
  },
  env?: EmailEnv
): Promise<{ sent: boolean; reason?: string }> {
  const apiKey = readEmailEnv('RESEND_API_KEY', env);
  const from = readEmailEnv('EMAIL_FROM', env);

  if (!apiKey || !from) {
    return { sent: false, reason: 'RESEND_API_KEY or EMAIL_FROM not configured.' };
  }

  const lang: Language = params.language === 'fr' ? 'fr' : 'en';
  const { subject, html, text } = buildTransactionalEmail(params.type, lang, {
    firstName: params.firstName,
    order: params.order,
    resetUrl: params.resetUrl
  });

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject,
        html,
        text
      })
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return { sent: false, reason: errData?.message || `Email provider returned ${res.status}` };
    }
    return { sent: true };
  } catch (err: any) {
    return { sent: false, reason: err?.message || 'Failed to send email' };
  }
}
