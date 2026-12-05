import { z } from 'npm:zod@3.24.2';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.49.1';

export interface CallClaudeOptions<T> {
  system: string;
  userPrompt: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  model?: string;
  userId?: string;
  feature: string;
  supabaseClient?: SupabaseClient;
}

export async function callClaudeWithRetry<T>({
  system,
  userPrompt,
  schema,
  maxTokens = 1000,
  model = Deno.env.get('ANTHROPIC_MODEL') || 'claude-3-5-haiku-20241022',
  userId,
  feature,
  supabaseClient,
}: CallClaudeOptions<T>): Promise<{ data: T; inputTokens: number; outputTokens: number }> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) {
    throw new Error('ANTHROPIC_API_KEY environment variable is not configured');
  }

  let attempt = 0;
  let lastError: Error | null = null;
  let totalInputTokens = 0;
  let totalOutputTokens = 0;

  while (attempt < 2) {
    attempt++;
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        model,
        max_tokens: maxTokens,
        system,
        messages: [{ role: 'user', content: userPrompt }],
      }),
    });

    if (!res.ok) {
      const errBody = await res.text();
      throw new Error(`Anthropic API error (${res.status}): ${errBody}`);
    }

    const json = await res.json();
    totalInputTokens += json.usage?.input_tokens || 0;
    totalOutputTokens += json.usage?.output_tokens || 0;

    const rawContent = json.content?.[0]?.text || '';

    // Strip markdown formatting fences if returned
    const cleanContent = rawContent.replace(/^```(json)?\s*/i, '').replace(/```\s*$/i, '').trim();

    try {
      const unverified = JSON.parse(cleanContent);
      const parsed = schema.parse(unverified);

      // Log usage to ai_usage table if client and userId are present
      if (userId && supabaseClient) {
        try {
          await supabaseClient.from('ai_usage').insert({
            user_id: userId,
            feature,
            input_tokens: totalInputTokens,
            output_tokens: totalOutputTokens,
          });
        } catch (logErr) {
          console.warn('Failed logging ai_usage:', logErr);
        }
      }

      return {
        data: parsed,
        inputTokens: totalInputTokens,
        outputTokens: totalOutputTokens,
      };
    } catch (parseErr) {
      lastError = parseErr instanceof Error ? parseErr : new Error('Schema validation failed');
      console.warn(`Claude attempt ${attempt} validation failed. Retrying...`);
    }
  }

  throw lastError || new Error('Failed to validate AI output after retry');
}
