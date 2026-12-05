import { z } from "zod";

/** Shared by the DTDC settings form, the operation that saves it, and the code that reads it back. */
const text = (max: number) => z.string().trim().max(max);
const size = z.number().positive("Weight and size must be more than zero.").max(1000).nullable();

export const dtdcSettingsSchema = z.object({
  /** Book a consignment as soon as a payment is verified. */
  autoBook: z.boolean(),
  /** Let the scheduled check move orders (and so send WhatsApp messages). */
  autoStatus: z.boolean(),
  serviceType: text(60),
  loadType: text(40),
  commodityId: text(20),
  goodsDescription: text(100),
  pickup: z.object({
    name: text(80),
    phone: z.union([z.literal(""), z.string().trim().regex(/^\d{10,12}$/, "Pickup phone is 10 to 12 digits.")]),
    line1: text(200),
    line2: text(200),
    city: text(60),
    state: text(60),
    pincode: z.union([z.literal(""), z.string().trim().regex(/^[1-9]\d{5}$/, "PIN codes are 6 digits.")]),
  }),
  parcel: z.object({ weightKg: size, lengthCm: size, widthCm: size, heightCm: size }),
  /** The owner's own words, used in the "shipped" message when there is no date, for example "3-5 business days". */
  deliveryEstimate: text(60),
});
export type DtdcSettings = z.infer<typeof dtdcSettingsSchema>;

export const DEFAULT_DTDC: DtdcSettings = {
  autoBook: false,
  autoStatus: false,
  serviceType: "B2C PRIORITY",
  loadType: "NON-DOCUMENT",
  commodityId: "",
  goodsDescription: "",
  pickup: { name: "", phone: "", line1: "", line2: "", city: "", state: "", pincode: "" },
  parcel: { weightKg: null, lengthCm: null, widthCm: null, heightCm: null },
  deliveryEstimate: "",
};

export const trackingNumberSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{6,30}$/, "A consignment number is 6 to 30 letters and digits.");
