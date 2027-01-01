import { z } from "zod";

/** The same rules as the backend, so most mistakes are caught before sending. */

const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`);

// Digits plus the usual separators, optional leading "+", 7 or more digits.
const PHONE = /^\+?[0-9 ()\-.]{7,20}$/;

export const clientSchema = z.object({
  first_name: name("First name"),
  last_name: name("Last name"),
  email: z
    .string()
    .trim()
    .min(1, "Email is required")
    .max(320, "Email is too long")
    .pipe(z.email("Enter a valid email address")),
  phone: z
    .string()
    .trim()
    .min(1, "Phone number is required")
    .max(25, "Phone number is too long")
    .refine(
      (value) =>
        PHONE.test(value) && [...value].filter((c) => /\d/.test(c)).length >= 7,
      "Enter a phone number with 7 to 20 digits; spaces, dashes and brackets are fine",
    ),
});

export type ClientValues = z.input<typeof clientSchema>;
