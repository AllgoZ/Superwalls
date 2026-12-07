import "server-only";

/**
 * Reads DTDC's replies. Their format is not documented, so this is deliberately strict: an order moves only on a
 * status word listed here, matched whole. Add words once real replies show them (they are stored on the shipment).
 */

export type CourierStage = "shipped" | "out_for_delivery" | "delivered";

export interface TrackingSummary {
  /** null: nothing recognised, so the order stays where it is. */
  stage: CourierStage | null;
  statusText: string | null;
  /** Return, failed attempt, cancellation: staff should look. */
  needsAttention: boolean;
  /** `YYYY-MM-DD` when DTDC states one. */
  expectedDelivery: string | null;
}

// "booked" and "softdata" words are left out on purpose: they can mean "data received", not "parcel handed over".
const STAGES: [CourierStage, string[]][] = [
  ["delivered", ["delivered", "dlv"]],
  ["out_for_delivery", ["outfordelivery", "ofd", "outdlv"]],
  ["shipped", ["pickedup", "pickupcompleted", "pickupdone", "intransit", "intransittohub", "bookedathub", "reachedathub", "inscanathub", "outscanathub", "dispatched", "ipmf"]],
];
const PROBLEMS = new Set(["undelivered", "notdelivered", "nondlv", "deliveryattempted", "attempted", "cancelled", "lost", "damaged"]);

const STATUS_KEYS = new Set([
  "status", "currentstatus", "strstatus", "statuscode", "shipmentstatus", "consignmentstatus",
  "type", "eventtype", "event", "eventcode", "strcode", "straction", "action", "code",
]);
const DATE_KEYS = new Set(["expecteddeliverydate", "expecteddelivery", "expecteddate", "estimateddeliverydate", "promiseddeliverydate", "edd", "strexpecteddeliverydate"]);

const plain = (value: string) => value.toLowerCase().replace(/[^a-z]/g, "");
const isReturn = (value: string) => /(^|[^a-z])rto([^a-z]|$)/i.test(value) || plain(value).startsWith("rto") || plain(value).includes("return");

function walk(node: unknown, visit: (key: string, value: unknown) => void, depth = 0): void {
  if (depth > 6 || node === null || typeof node !== "object") return;
  for (const [key, value] of Object.entries(node)) {
    visit(plain(key), value);
    walk(value, visit, depth + 1);
  }
}

function toDay(value: unknown): string | null {
  const iso = typeof value === "string" ? /^(\d{4}-\d{2}-\d{2})([T ]|$)/.exec(value.trim())?.[1] : undefined;
  if (iso) return Number.isNaN(Date.parse(iso)) ? null : iso;
  // Epoch milliseconds, shown as the Indian calendar day.
  if (typeof value === "number" && value > 1_500_000_000_000 && value < 4_000_000_000_000) {
    return new Date(value + 5.5 * 3_600_000).toISOString().slice(0, 10);
  }
  return null;
}

export function parseTracking(body: unknown): TrackingSummary {
  const statuses: string[] = [];
  let expectedDelivery: string | null = null;
  walk(body, (key, value) => {
    if (STATUS_KEYS.has(key) && typeof value === "string" && value.trim() && !["ok", "success", "true"].includes(plain(value))) {
      statuses.push(value.trim());
    }
    if (DATE_KEYS.has(key)) expectedDelivery ??= toDay(value);
  });

  // A parcel coming back must never be read as delivered to the customer.
  const returned = statuses.find(isReturn);
  if (returned) return { stage: null, statusText: returned.slice(0, 80), needsAttention: true, expectedDelivery };

  let stage: CourierStage | null = null;
  let matched: string | undefined;
  for (const [candidate, words] of STAGES) {
    matched = statuses.find((status) => words.includes(plain(status)));
    if (matched) {
      stage = candidate;
      break;
    }
  }
  const problem = statuses.find((status) => PROBLEMS.has(plain(status)));
  return {
    stage,
    statusText: (matched ?? problem ?? statuses[0])?.slice(0, 80) ?? null,
    needsAttention: Boolean(problem) && stage !== "delivered",
    expectedDelivery,
  };
}

const EVENT_LABELS: Record<string, string> = {
  softdataupload: "Shipment details received",
  pickupawaited: "Waiting for pickup",
  bookedathub: "Received at DTDC branch",
  intransit: "In transit",
  intransittohub: "In transit",
  outfordelivery: "Out for delivery",
  delivered: "Delivered",
};

export interface CourierEvent {
  label: string;
  location: string | null;
  at: string | null;
}

/**
 * The parcel's journey for the customer, newest first. Only the event name, hub and time are read: the reply also has
 * receiver, note, signature and picture fields that must never reach a public page.
 */
export function trackingEvents(body: unknown): CourierEvent[] {
  const events = (body as { events?: unknown } | null)?.events;
  if (!Array.isArray(events)) return [];
  const text = (value: unknown) => (typeof value === "string" ? value.trim().slice(0, 60) : "");
  return events
    .flatMap((event: { type?: unknown; customer_update?: unknown; hub_name?: unknown; event_time?: unknown } | null) => {
      const type = text(event?.type);
      const other = (text(event?.customer_update) || type).replace(/_/g, " ");
      const label = EVENT_LABELS[plain(type)] ?? other.charAt(0).toUpperCase() + other.slice(1);
      if (!label) return [];
      const time = typeof event?.event_time === "number" ? new Date(event.event_time) : null;
      return [{ label, location: text(event?.hub_name) || null, at: time && !Number.isNaN(time.getTime()) ? time.toISOString() : null }];
    })
    .sort((a, b) => (b.at ?? "").localeCompare(a.at ?? ""));
}

/** The most useful human-readable reason in a refusal, whatever shape it has. */
export function failureReason(body: unknown): string | null {
  let reason: string | null = null;
  walk(body, (key, value) => {
    if (["reason", "message", "errormessage", "error"].includes(key) && typeof value === "string" && value.trim()) {
      reason ??= value.trim().slice(0, 300);
    }
  });
  return reason;
}

/** The consignment number of a successful booking, or null. */
export function bookedNumber(body: unknown): string | null {
  const first = (body as { data?: { success?: unknown; reference_number?: unknown }[] } | null)?.data?.[0];
  if (!first || first.success === false) return null;
  const number = typeof first.reference_number === "string" || typeof first.reference_number === "number" ? String(first.reference_number).trim() : "";
  return number || null;
}

/** DTDC answered 2xx and nothing in the reply says it failed. */
export function accepted(body: unknown): boolean {
  if (!body || typeof body !== "object") return false;
  let refused = false;
  let confirmed = false;
  walk({ root: body }, (key, value) => {
    if (key === "success") {
      if (value === false) refused = true;
      if (value === true) confirmed = true;
    }
    if (key === "status" && typeof value === "string" && ["ok", "success"].includes(plain(value))) confirmed = true;
    if ((key === "failures" || key === "failedconsignments") && Array.isArray(value) && value.length > 0) refused = true;
  });
  return confirmed && !refused;
}
