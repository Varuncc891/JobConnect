import axios from 'axios';
import { retryProviderCall } from './retry';

const TIMEOUT_MS = 20_000;
const MAX_INPUT_LENGTH = 8_000;

const getDimensions = (): number => {
  const dimensions = Number(process.env.EMBEDDING_DIMENSIONS || 768);
  if (!Number.isInteger(dimensions) || dimensions < 1) {
    throw new Error('EMBEDDING_DIMENSIONS must be a positive integer.');
  }
  return dimensions;
};

export const embed = async (text: string): Promise<number[]> => {
  if (process.env.AI_ENABLED?.toLowerCase() !== 'true') {
    throw new Error('AI is disabled. Set AI_ENABLED=true to enable embeddings.');
  }

  const baseUrl = process.env.EMBEDDING_BASE_URL?.replace(/\/$/, '');
  const apiKey = process.env.EMBEDDING_API_KEY;
  const model = process.env.EMBEDDING_MODEL;
  if (!baseUrl || !apiKey || !model) {
    throw new Error('Embedding provider is not configured. Set its base URL, API key, and model.');
  }

  const dimensions = getDimensions();
  const response = await retryProviderCall(() => axios.post(`${baseUrl}/embeddings`, {
    model, input: text.slice(0, MAX_INPUT_LENGTH), dimensions,
  }, { timeout: TIMEOUT_MS, headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' } }));

  const vector = response.data?.data?.[0]?.embedding;
  if (!Array.isArray(vector) || vector.some((value: unknown) => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('Embedding provider returned an invalid vector.');
  }
  if (vector.length !== dimensions) {
    throw new Error(`Embedding dimension mismatch: expected ${dimensions}, received ${vector.length}.`);
  }
  return vector as number[];
};

