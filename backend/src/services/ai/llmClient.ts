import axios, { AxiosResponse } from 'axios';
import { StringDecoder } from 'string_decoder';
import { isTransientProviderError, retryProviderCall } from './retry';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatOptions {
  json?: boolean;
  temperature?: number;
}

interface LlmProvider {
  baseUrl: string;
  apiKey: string;
  model: string;
}

const TIMEOUT_MS = 20_000;

const getProvider = (): LlmProvider => {
  if (process.env.AI_ENABLED?.toLowerCase() !== 'true') {
    throw new Error('AI is disabled. Set AI_ENABLED=true to enable AI features.');
  }

  const provider = {
    baseUrl: process.env.LLM_BASE_URL?.replace(/\/$/, ''),
    apiKey: process.env.LLM_API_KEY,
    model: process.env.LLM_MODEL,
  };

  if (!provider.baseUrl || !provider.apiKey || !provider.model) {
    throw new Error('Gemini is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL.');
  }

  return provider as LlmProvider;
};

const requestChat = async (
  provider: LlmProvider,
  messages: ChatMessage[],
  options: ChatOptions = {},
  stream = false,
): Promise<AxiosResponse> => {
  const body: Record<string, unknown> = {
    model: provider.model,
    messages,
    stream,
  };
  if (options.temperature !== undefined) body.temperature = options.temperature;
  if (options.json) body.response_format = { type: 'json_object' };

  const request = () => axios.post(`${provider.baseUrl}/chat/completions`, body, {
    timeout: TIMEOUT_MS,
    responseType: stream ? 'stream' : 'json',
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      'Content-Type': 'application/json',
    },
  });
  return stream ? request() : retryProviderCall(request);
};

export const chat = async (messages: ChatMessage[], options: ChatOptions = {}): Promise<string> => {
  const response = await requestChat(getProvider(), messages, options);
  const content = response.data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string') throw new Error('Gemini returned no message content.');
  return content;
};

const parseSseLine = (line: string): string | undefined => {
  if (!line.startsWith('data:')) return undefined;
  const data = line.slice(5).trim();
  if (!data || data === '[DONE]') return undefined;

  const event = JSON.parse(data);
  const content = event.choices?.[0]?.delta?.content;
  return typeof content === 'string' ? content : undefined;
};

export async function* chatStream(messages: ChatMessage[]): AsyncGenerator<string> {
  for (let attempt = 0; ; attempt++) {
    let emitted = false;
    try {
      const response = await requestChat(getProvider(), messages, {}, true);
      const decoder = new StringDecoder('utf8');
      let pending = '';
      for await (const chunk of response.data as AsyncIterable<Buffer | string>) {
        pending += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() || '';
        for (const line of lines) {
          const token = parseSseLine(line);
          if (token !== undefined) { emitted = true; yield token; }
        }
      }
      pending += decoder.end();
      const finalToken = parseSseLine(pending);
      if (finalToken !== undefined) yield finalToken;
      return;
    } catch (error) {
      if (emitted || !isTransientProviderError(error)) throw error;
      if (attempt >= 2) {
        const answer = await chat(messages);
        yield answer;
        return;
      }
      const ceiling = Math.min(2_000, 250 * (2 ** attempt));
      await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (ceiling + 1))));
    }
  }
}
