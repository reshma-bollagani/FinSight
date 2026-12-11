import { z } from 'zod';

// A real name: starts with a letter, then letters, marks, spaces, dots, apostrophes or hyphens. Works for Indian and other scripts.
export const NAME_RE = /^\p{L}[\p{L}\p{M} .'-]*$/u;
export const nameSchema = z.string({ required_error: 'Please enter your name', invalid_type_error: 'Please enter your name' })
  .trim()
  .min(2, 'Please enter your full name (at least 2 letters)')
  .max(60, 'Name is too long (60 characters at most)')
  .regex(NAME_RE, 'Name can only contain letters, spaces, dots, apostrophes and hyphens');
