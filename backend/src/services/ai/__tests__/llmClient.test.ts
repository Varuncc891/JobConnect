import axios from 'axios';
import { Readable } from 'stream';
import { chat, chatStream } from '../llmClient';

jest.mock('axios');

const mockPost = axios.post as jest.Mock;

describe('LLM client', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    (axios.isAxiosError as unknown as jest.Mock).mockImplementation((error) => Boolean(error?.isAxiosError));
    process.env = {
      ...originalEnv,
      AI_ENABLED: 'true',
      LLM_BASE_URL_1: 'https://primary.example/v1',
      LLM_API_KEY_1: 'primary-test-key',
      LLM_MODEL_1: 'primary-test-model',
      LLM_BASE_URL_2: 'https://fallback.example/v1',
      LLM_API_KEY_2: 'fallback-test-key',
      LLM_MODEL_2: 'fallback-test-model',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('uses primary provider and requests JSON mode when asked', async () => {
    mockPost.mockResolvedValue({ data: { choices: [{ message: { content: '{"ok":true}' } }] } });

    await expect(chat([{ role: 'user', content: 'hello' }], { json: true })).resolves.toBe('{"ok":true}');
    expect(mockPost).toHaveBeenCalledWith(
      'https://primary.example/v1/chat/completions',
      expect.objectContaining({ model: 'primary-test-model', response_format: { type: 'json_object' } }),
      expect.objectContaining({ timeout: 20_000 }),
    );
  });

  test('falls back to the second provider after a retryable response', async () => {
    mockPost
      .mockRejectedValueOnce({ isAxiosError: true, response: { status: 429 } })
      .mockResolvedValueOnce({ data: { choices: [{ message: { content: 'fallback result' } }] } });

    await expect(chat([{ role: 'user', content: 'hello' }])).resolves.toBe('fallback result');
    expect(mockPost).toHaveBeenNthCalledWith(2,
      'https://fallback.example/v1/chat/completions',
      expect.objectContaining({ model: 'fallback-test-model' }),
      expect.any(Object),
    );
  });

  test('does not fall back for a non-retryable HTTP response', async () => {
    mockPost.mockRejectedValue({ isAxiosError: true, response: { status: 400 } });

    await expect(chat([{ role: 'user', content: 'hello' }])).rejects.toMatchObject({
      response: { status: 400 },
    });
    expect(mockPost).toHaveBeenCalledTimes(1);
  });

  test('streams text tokens from OpenAI-compatible SSE chunks', async () => {
    const stream = Readable.from([
      'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":" world"}}]}\n\n',
      'data: [DONE]\n\n',
    ]);
    mockPost.mockResolvedValue({ data: stream });

    const tokens: string[] = [];
    for await (const token of chatStream([{ role: 'user', content: 'hello' }])) tokens.push(token);
    expect(tokens).toEqual(['Hello', ' world']);
  });

  test('does not try fallback if streaming fails after yielding a token', async () => {
    const stream = Readable.from((async function* () {
      yield 'data: {"choices":[{"delta":{"content":"first"}}]}\n\n';
      throw new Error('stream interrupted');
    })());
    mockPost.mockResolvedValue({ data: stream });

    const iterator = chatStream([{ role: 'user', content: 'hello' }]);
    await expect(iterator.next()).resolves.toEqual({ value: 'first', done: false });
    await expect(iterator.next()).rejects.toThrow('stream interrupted');
    expect(mockPost).toHaveBeenCalledTimes(1);
  });
});

