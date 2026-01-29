import { z } from 'zod';

export interface ToolCall {
  id: string;
  toolName: string;
  args?: Record<string, unknown>;
  result?: unknown;
  status: 'pending' | 'completed' | 'failed';
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp?: number;
  pageContext?: string; // DOM snapshot/context at time of message
}

export interface Settings {
  enableDomMonitoring?: boolean;
  autoCapture?: boolean;
  modelId?: string;
}

// SECURITY: Zod schemas for validating data from localStorage
// This prevents corrupted or malicious data from being used

export const ToolCallSchema = z.object({
  id: z.string(),
  toolName: z.string(),
  args: z.record(z.unknown()).optional(),
  result: z.unknown().optional(),
  status: z.enum(['pending', 'completed', 'failed']),
});

export const MessageSchema = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  timestamp: z.number().optional(),
  pageContext: z.string().optional(),
});

export const ChatHistorySchema = z.array(MessageSchema);

export const SettingsSchema = z.object({
  enableDomMonitoring: z.boolean().optional(),
  autoCapture: z.boolean().optional(),
  modelId: z.string().optional(),
});
