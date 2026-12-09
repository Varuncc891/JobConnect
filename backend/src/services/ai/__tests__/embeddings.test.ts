import axios from 'axios';
import { embed } from '../embeddings';

jest.mock('axios');

const mockPost = axios.post as jest.Mock;

describe('Embedding client', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = {
      ...originalEnv,
      AI_ENABLED: 'true',
      EMBEDDING_BASE_URL: 'https://embedding.example/v1',
      EMBEDDING_API_KEY: 'embedding-test-key',
      EMBEDDING_MODEL: 'embedding-test-model',
      EMBEDDING_DIMENSIONS: '3',
    };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('sends configured dimensions and returns vector', async () => {
    mockPost.mockResolvedValue({ data: { data: [{ embedding: [0.1, 0.2, 0.3] }] } });
    await expect(embed('candidate profile')).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(mockPost).toHaveBeenCalledWith(
      'https://embedding.example/v1/embeddings',
      expect.objectContaining({ model: 'embedding-test-model', dimensions: 3, input: 'candidate profile' }),
      expect.objectContaining({ timeout: 20_000 }),
    );
  });

  test('truncates input to 8000 characters', async () => {
    mockPost.mockResolvedValue({ data: { data: [{ embedding: [0.1, 0.2, 0.3] }] } });
    await embed('x'.repeat(9_000));
    expect(mockPost.mock.calls[0][1].input).toHaveLength(8_000);
  });

  test('retries rate limited provider requests before succeeding', async () => {
    mockPost.mockRejectedValueOnce({ response: { status: 429 } })
      .mockResolvedValueOnce({ data: { data: [{ embedding: [0.1, 0.2, 0.3] }] } });
    await expect(embed('profile')).resolves.toEqual([0.1, 0.2, 0.3]);
    expect(mockPost).toHaveBeenCalledTimes(2);
  });

  test('throws a clear error when vector dimensions differ', async () => {
    mockPost.mockResolvedValue({ data: { data: [{ embedding: [0.1] }] } });
    await expect(embed('profile')).rejects.toThrow('Embedding dimension mismatch: expected 3, received 1.');
  });

  test('does not call provider when AI is disabled', async () => {
    process.env.AI_ENABLED = 'false';
    await expect(embed('profile')).rejects.toThrow('AI is disabled.');
    expect(mockPost).not.toHaveBeenCalled();
  });
});

