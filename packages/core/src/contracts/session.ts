import { z } from "zod";

export const signInSchema = z.strictObject({
  password: z.string().min(1, "Enter the password.").max(1000, "That password is not right."),
});
export type SignIn = z.infer<typeof signInSchema>;

export interface SessionView {
  needsSignIn: boolean;
  signedIn: boolean;
}
