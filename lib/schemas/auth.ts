import { z } from "zod";

// Mirrors POST /api/auth/login in docs/API.md.
export const loginSchema = z.object({
  email: z.string().trim().min(1, "Enter your email").pipe(z.email("This does not look like an email")),
  password: z.string().min(1, "Enter your password"),
});

export type LoginInput = z.infer<typeof loginSchema>;

/** The same rule as register on the server: 8 to 72. bcrypt counts bytes, and a Hindi letter is 3 of them. */
const newPassword = z
  .string()
  .min(8, "At least 8 characters")
  .max(72, "At most 72 characters")
  .refine((p) => new TextEncoder().encode(p).length <= 72, "This password is too long");

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(72, "At most 72 characters"),
    newPassword,
    again: z.string().min(1, "Type the new password again"),
  })
  .refine((v) => !v.again || v.again === v.newPassword, { path: ["again"], message: "The two new passwords are not the same" });

export type ChangePasswordValues = z.infer<typeof changePasswordSchema>;
