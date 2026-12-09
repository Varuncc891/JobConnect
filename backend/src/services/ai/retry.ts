const MAX_ATTEMPTS = 3;
const BASE_DELAY_MS = 250;
const MAX_DELAY_MS = 2_000;

export const isTransientProviderError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object' || !('response' in error)) return false;
  const response = (error as { response?: { status?: number } }).response;
  const status = response?.status;
  return status === 429 || (status !== undefined && status >= 500 && status <= 599);
};

export const retryProviderCall = async <T>(operation: () => Promise<T>): Promise<T> => {
  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= MAX_ATTEMPTS - 1 || !isTransientProviderError(error)) throw error;
      const ceiling = Math.min(MAX_DELAY_MS, BASE_DELAY_MS * (2 ** attempt));
      await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * (ceiling + 1))));
    }
  }
};
