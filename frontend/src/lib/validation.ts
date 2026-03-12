import { z } from "zod";

export const authSchema = z.object({
  mode: z.union([z.literal("login"), z.literal("register")]),
  name: z
    .string()
    .trim()
    .min(2, "Name must be at least 2 characters.")
    .max(80, "Name is too long.")
    .optional(),
  email: z.string().email("Enter a valid email address."),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters.")
    .max(128, "Password is too long."),
  role: z.union([z.literal("buyer"), z.literal("seller")]).default("buyer"),
});

export type AuthFormValues = z.output<typeof authSchema>;
export type AuthFormInput = z.input<typeof authSchema>;
