import axios, { AxiosResponse } from 'axios';
import { StringDecoder } from 'string_decoder';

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

const isEnabled = (): boolean => process.env.AI_ENABLED?.toLowerCase() === 'true';

const getProviders = (): LlmProvider[] => {
  const providers = [1, 2].map((index) => ({
    baseUrl: process.env[`LLM_BASE_URL_${index}`]?.replace(/\/$/, ''),
    apiKey: process.env[`LLM_API_KEY_${index}`],
    model: process.env[`LLM_MODEL_${index}`],
  }));

  return providers.filter(
    (provider): provider is LlmProvider => Boolean(provider.baseUrl && provider.apiKey && provider.model),
  );
};

const getConfiguredProviders = (): LlmProvider[] => {
  if (!isEnabled()) throw new Error('AI is disabled. Set AI_ENABLED=true to enable AI features.');
  const providers = getProviders();
  if (providers.length === 0) throw new Error('No LLM provider is configured. Set an LLM base URL, API key, and model.');
  return providers;
};

const isRetryableProviderError = (error: unknown): boolean => {
  if (!axios.isAxiosError(error)) return false;
  const status = error.response?.status;
  return status === undefined || status === 429 || status >= 500;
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

  return axios.post(`${provider.baseUrl}/chat/completions`, body, {
    timeout: TIMEOUT_MS,
    responseType: stream ? 'stream' : 'json',
    headers: {
      Authorization: `Bearer ${provider.apiKey}`,
      'Content-Type': 'application/json',
    },
  });
};

export const chat = async (messages: ChatMessage[], options: ChatOptions = {}): Promise<string> => {
  const providers = getConfiguredProviders();
  let lastError: unknown;

  for (const [index, provider] of providers.entries()) {
    try {
      const response = await requestChat(provider, messages, options);
      const content = response.data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') throw new Error('LLM provider returned no message content.');
      return content;
    } catch (error) {
      lastError = error;
      if (index === providers.length - 1 || !isRetryableProviderError(error)) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All LLM providers failed.');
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
  const providers = getConfiguredProviders();
  let lastError: unknown;

  for (const [index, provider] of providers.entries()) {
    let emittedToken = false;
    try {
      const response = await requestChat(provider, messages, {}, true);
      const decoder = new StringDecoder('utf8');
      let pending = '';

      for await (const chunk of response.data as AsyncIterable<Buffer | string>) {
        pending += typeof chunk === 'string' ? chunk : decoder.write(chunk);
        const lines = pending.split(/\r?\n/);
        pending = lines.pop() || '';
        for (const line of lines) {
          const token = parseSseLine(line);
          if (token !== undefined) {
            emittedToken = true;
            yield token;
          }
        }
      }

      pending += decoder.end();
      const finalToken = parseSseLine(pending);
      if (finalToken !== undefined) yield finalToken;
      return;
    } catch (error) {
      lastError = error;
      if (emittedToken || index === providers.length - 1 || !isRetryableProviderError(error)) throw error;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('All LLM providers failed.');
}

