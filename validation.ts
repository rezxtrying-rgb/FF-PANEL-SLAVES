import { z } from 'zod';

export const email = z.string().trim().toLowerCase().max(254).email('Enter a valid email address.');
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_][a-z0-9_.-]{2,29}$/, 'Use 3–30 letters, numbers, periods, hyphens or underscores.');
export const password = z.string().min(6, 'Use at least 6 characters.').max(128);
