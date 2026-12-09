import axios from 'axios';
import { Readable } from 'stream';
import { chat, chatStream } from '../llmClient';

jest.mock('axios');

const mockPost = axios.post as jest.Mock;

describe('Gemini client', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...originalEnv,
      AI_ENABLED: 'true',
      LLM_BASE_URL: 'https://gemini.example/v1/',
      LLM_API_KEY: 'gemini-test-key',
      LLM_MODEL: 'gemini-test-model',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('sends a JSON chat request to Gemini', async () => {
    mockPost.mockResolvedValue({ data: { choices: [{ message: { content: '{"ok":true}' } }] } });

    await expect(chat([{ role: 'user', content: 'hello' }], { json: true })).resolves.toBe('{"ok":true}');
    expect(mockPost).toHaveBeenCalledWith(
      'https://gemini.example/v1/chat/completions',
      expect.objectContaining({ model: 'gemini-test-model', response_format: { type: 'json_object' } }),
      expect.objectContaining({ timeout: 20_000 }),
    );
  });

  test('streams text tokens from Gemini SSE chunks', async () => {
    const stream = Readable.from([
      'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":" world"}}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    mockPost.mockResolvedValue({ data: stream });

    const tokens: string[] = [];
    for await (const token of chatStream([{ role: 'user', content: 'hello' }])) tokens.push(token);
    expect(tokens).toEqual(['Hello', ' world']);
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  test('retries transient provider errors without switching providers', async () => {
    mockPost.mockRejectedValueOnce({ isAxiosError: true, response: { status: 429 } })
      .mockResolvedValueOnce({ data: { choices: [{ message: { content: 'hello' } }] } });

    await expect(chat([{ role: 'user', content: 'hello' }])).resolves.toBe('hello');
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  test('falls back to a non-streamed completion after repeated pre-token stream failures', async () => {
    mockPost.mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockRejectedValueOnce({ response: { status: 503 } })
      .mockResolvedValueOnce({ data: { choices: [{ message: { content: 'Grounded answer' } }] } });
    const tokens: string[] = [];
    for await (const token of chatStream([{ role: 'user', content: 'question' }])) tokens.push(token);
    expect(tokens).toEqual(['Grounded answer']);
    expect(mockPost).toHaveBeenCalledTimes(4);
  });

  test('requires Gemini configuration and AI to be enabled', async () => {
    process.env.LLM_API_KEY = '';
    await expect(chat([{ role: 'user', content: 'hello' }])).rejects.toThrow('Gemini is not configured');
    expect(mockPost).not.toHaveBeenCalled();

    process.env.AI_ENABLED = 'false';
    await expect(chat([{ role: 'user', content: 'hello' }])).rejects.toThrow('AI is disabled');
    expect(mockPost).not.toHaveBeenCalled();
  });
});
