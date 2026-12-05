import "server-only";
import type { TemplateParameter, TemplateSpec, TemplateValue } from "./templates";

/** The Meta WhatsApp Cloud API. The access token is server-only and never logged. */
export interface WhatsAppConfig {
  token: string;
  phoneNumberId: string;
  apiVersion: string;
}

export function whatsappConfig(): WhatsAppConfig | null {
  const token = process.env.WHATSAPP_ACCESS_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  const apiVersion = process.env.WHATSAPP_API_VERSION?.trim();
  return token && phoneNumberId && apiVersion ? { token, phoneNumberId, apiVersion } : null;
}

/** Digits with the Indian country code exactly once, or null when it isn't an Indian mobile number. */
export function toWhatsAppNumber(raw: string): string | null {
  let digits = raw.replace(/\D/g, "").replace(/^00/, "").replace(/^0/, "");
  if (digits.length === 10) digits = `91${digits}`;
  return /^91[6-9]\d{9}$/.test(digits) ? digits : null;
}

/** For logs: enough to recognise a number, not enough to use it. */
export function maskNumber(number: string): string {
  return `…${number.slice(-3)}`;
}

export type TemplateValues = Record<TemplateValue, string | null>;

/** Meta rejects new lines, tabs and long runs of spaces inside a variable. */
function clean(value: string | null): string | null {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, 900) : null;
}

export class MissingValueError extends Error {
  constructor(value: TemplateValue) {
    super(`No value for the template variable "${value}"`);
    this.name = "MissingValueError";
  }
}

export function buildTemplateMessage(to: string, spec: TemplateSpec, values: TemplateValues) {
  const text = (value: TemplateValue) => {
    const result = clean(values[value]);
    if (!result) throw new MissingValueError(value);
    return result;
  };
  const parameter = (p: TemplateParameter) =>
    typeof p === "string" ? { type: "text", text: text(p) } : { type: "text", parameter_name: p.name, text: text(p.value) };

  const components: Record<string, unknown>[] = [];
  if (spec.header?.length) components.push({ type: "header", parameters: spec.header.map(parameter) });
  if (spec.body.length) components.push({ type: "body", parameters: spec.body.map(parameter) });
  for (const button of spec.urlButtons ?? []) {
    components.push({ type: "button", sub_type: "url", index: String(button.index), parameters: [{ type: "text", text: text(button.value) }] });
  }

  return {
    messaging_product: "whatsapp",
    to,
    type: "template",
    template: { name: spec.name, language: { code: spec.language }, ...(components.length ? { components } : {}) },
  };
}

export type SendResult = { ok: true; messageId: string } | { ok: false; retry: boolean; code: string; message: string };

/** Meta codes for rate limits and temporary trouble. Everything else (templates, permissions, token) is permanent. */
const TRANSIENT_CODES = new Set([1, 2, 4, 17, 341, 80007, 130429, 131000, 131016, 131048, 131056, 133004, 133016]);
/** Failures that happen before the request leaves, so sending again cannot create a duplicate. */
const NEVER_SENT = new Set(["UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH"]);

export async function sendMessage(config: WhatsAppConfig, message: unknown): Promise<SendResult> {
  let response: Response;
  try {
    response = await fetch(`https://graph.facebook.com/${config.apiVersion}/${config.phoneNumberId}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${config.token}`, "Content-Type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(15_000),
      cache: "no-store",
    });
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code ?? "";
    return NEVER_SENT.has(code)
      ? { ok: false, retry: true, code, message: "Could not reach WhatsApp." }
      : { ok: false, retry: false, code: "UNKNOWN_OUTCOME", message: "No answer from WhatsApp. It may have been sent: check before retrying." };
  }

  const body = (await response.json().catch(() => null)) as {
    messages?: { id?: string }[];
    error?: { code?: number; message?: string; error_data?: { details?: string }; is_transient?: boolean };
  } | null;
  const messageId = body?.messages?.[0]?.id;
  if (response.ok && messageId) return { ok: true, messageId };
  if (response.ok) {
    return { ok: false, retry: false, code: "UNKNOWN_OUTCOME", message: "WhatsApp's answer had no message id. Check before retrying." };
  }

  const error = body?.error;
  return {
    ok: false,
    retry: response.status === 429 || response.status >= 500 || error?.is_transient === true || TRANSIENT_CODES.has(error?.code ?? -1),
    code: String(error?.code ?? response.status),
    message: (error?.error_data?.details || error?.message || `HTTP ${response.status}`).slice(0, 300),
  };
}
