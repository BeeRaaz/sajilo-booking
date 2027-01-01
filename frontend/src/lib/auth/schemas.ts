import { z } from "zod";

/** The same rules as the backend, so most mistakes are caught before sending. */

const name = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required`)
    .max(100, `${label} must be at most 100 characters`);

const email = z
  .string()
  .trim()
  .min(1, "Email is required")
  .max(320, "Email is too long")
  .pipe(z.email("Enter a valid email address"));

export const loginSchema = z.object({
  email,
  // Length rules are for choosing a password, not for using one: an old
  // account may have a shorter one, and the error must not reveal the rules.
  password: z
    .string()
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters"),
});

export const signupSchema = z.object({
  first_name: name("First name"),
  last_name: name("Last name"),
  email,
  password: z
    .string()
    .min(12, "Password must be at least 12 characters")
    .max(128, "Password must be at most 128 characters"),
});

export type LoginValues = z.infer<typeof loginSchema>;
export type SignupValues = z.infer<typeof signupSchema>;

/** What a form action reports back when it did not redirect. */
export type FormResult = {
  ok: false;
  message?: string;
  fieldErrors?: Partial<Record<string, string>>;
};
