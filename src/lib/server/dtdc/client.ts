import "server-only";

/** HTTP calls to DTDC. `DTDC_API` and `DTDC_LOGIN_ID` are server-only and are never logged or stored. */

const BASE = "https://pxapi.dtdc.in";

export interface DtdcConfig {
  key: string;
  customerCode: string;
  base: string;
}

const isLiveSite = () => process.env.VERCEL_ENV === "production";

export function dtdcConfig(): DtdcConfig | null {
  const key = process.env.DTDC_API?.trim();
  const customerCode = process.env.DTDC_LOGIN_ID?.trim();
  if (!key || !customerCode) return null;
  // The override is for tests against a stand-in server; the live site always talks to DTDC.
  return { key, customerCode, base: (!isLiveSite() && process.env.DTDC_API_BASE?.trim()) || BASE };
}

/**
 * Bookings are real and the database is shared with local development, so only the live site calls DTDC unless the
 * owner says otherwise.
 */
export function dtdcCallsAllowed(): boolean {
  return isLiveSite() || process.env.DTDC_ALLOW_NON_PRODUCTION === "true";
}

export interface DtdcReply {
  /** 0 when no reply arrived (network error or timeout): the outcome is unknown. */
  status: number;
  body: unknown;
  /** Safe to store: truncated, with the key removed. */
  raw: string;
}

async function call(config: DtdcConfig, path: string, body?: unknown): Promise<DtdcReply> {
  try {
    const response = await fetch(`${config.base}${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "api-key": config.key, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(20_000),
    });
    const text = await response.text();
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      // Not JSON: the raw text is still kept.
    }
    return { status: response.status, body: parsed, raw: text.replaceAll(config.key, "<key>").slice(0, 8000) };
  } catch (error) {
    return { status: 0, body: null, raw: error instanceof Error ? error.name : "network error" };
  }
}

export const bookConsignment = (config: DtdcConfig, body: unknown) => call(config, "/api/customer/integration/consignment/softdata", body);

export const trackConsignment = (config: DtdcConfig, number: string) =>
  call(config, `/api/customer/integration/consignment/track?reference_number=${encodeURIComponent(number)}`);

export const cancelConsignment = (config: DtdcConfig, number: string) =>
  call(config, "/api/customer/integration/consignment/cancel", { AWBNo: [number], customerCode: config.customerCode });
