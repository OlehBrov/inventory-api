import { z } from "zod";

const PASSWORD_MIN_CHARACTERS = 12;
const PASSWORD_MAX_CHARACTERS = 128;

const emailSchema = z.string().trim().toLowerCase().pipe(z.email());

const newPasswordSchema = z.string().refine((password) => {
  // Code points, not UTF-16 units: an emoji is one character.
  const { length } = [...password];
  return length >= PASSWORD_MIN_CHARACTERS && length <= PASSWORD_MAX_CHARACTERS;
}, `must have ${PASSWORD_MIN_CHARACTERS}-${PASSWORD_MAX_CHARACTERS} characters`);

/** Only the format is checked: length rules are for new passwords. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string(),
});

export const registrationSchema = z
  .object({ email: emailSchema, password: newPasswordSchema })
  .refine(({ email, password }) => password.trim().toLowerCase() !== email, {
    path: ["password"],
    error: "must not equal the email",
  });
