import { z } from 'zod';

export const askApplicantsSchema = z.object({
  question: z.string().trim().min(3, 'Question must be at least 3 characters').max(500, 'Question cannot exceed 500 characters'),
});

export type AskApplicantsInput = z.infer<typeof askApplicantsSchema>;
