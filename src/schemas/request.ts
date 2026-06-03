import {z} from 'zod';

const sessionTurnSchema = z.object({
    role: z.enum(['user', 'assistant']),
    content: z.string(),
    estimated_tokens: z.number().int().optional(),
});
export const copilotRequestSchema = z.object({
    user_message : z.string().min(1, "User message cannot be empty"),
    session_history : z.array(sessionTurnSchema).default([]),
    token_budget_per_model_call:z.number().int().positive().default(3500),
    max_steps:z.number().int().min(1).max(20).default(8),

});

export  type copilotRequest =  z.infer<typeof copilotRequestSchema>;
export type SessionMessage = z.infer<typeof sessionTurnSchema>;