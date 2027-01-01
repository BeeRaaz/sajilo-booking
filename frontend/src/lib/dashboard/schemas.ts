import { z } from "zod";

import { isTimeZone } from "./timezones";

/** The same rules as the backend, so most mistakes are caught before sending. */

const requiredName = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`);

export const businessSchema = z.object({
  name: requiredName("Business name"),
  timezone: z
    .string()
    .trim()
    .min(1, "Time zone is required")
    .refine(isTimeZone, "Unknown time zone. Use a name like Asia/Kathmandu"),
});

export const MAX_DURATION_MINUTES = 24 * 60;

/**
 * Form values for a service, all text as typed into the fields. The schema
 * turns the duration into a number; the price stays text on purpose, so
 * "10.50" is never squeezed through a floating point number on its way to the
 * API, which stores it exactly.
 */
export const serviceSchema = z.object({
  name: requiredName("Service name"),
  description: z
    .string()
    .trim()
    .max(500, "Description must be at most 500 characters"),
  duration: z
    .string()
    .trim()
    .regex(/^\d+$/, "Enter the length in whole minutes")
    .transform(Number)
    .pipe(
      z
        .number()
        .min(1, "The service must last at least 1 minute")
        .max(
          MAX_DURATION_MINUTES,
          "A service can last at most 24 hours (1440 minutes)",
        ),
    ),
  price: z
    .string()
    .trim()
    .regex(/^\d{1,8}(\.\d{1,2})?$/, "Enter a price like 10 or 10.50"),
});

export const serviceEditSchema = serviceSchema.extend({
  is_active: z.boolean(),
});

export type BusinessValues = z.input<typeof businessSchema>;
export type ServiceValues = z.input<typeof serviceSchema>;
export type ServiceEditValues = z.input<typeof serviceEditSchema>;
export type ServiceEditParsed = z.output<typeof serviceEditSchema>;
