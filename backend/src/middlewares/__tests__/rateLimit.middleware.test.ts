import express from 'express';
import request from 'supertest';
import { apiRateLimiter, aiRateLimiter } from '../rateLimit.middleware';

const createApp = (ip: string, limiter: express.RequestHandler, path: string) => {
  const app = express();
  app.set('trust proxy', 1);
  app.use((req, _res, next) => {
    req.headers['x-forwarded-for'] = ip;
    next();
  });
  app.use(limiter);
  app.get(path, (_req, res) => res.sendStatus(204));
  return app;
};

describe('rate limit middleware', () => {
  it('allows 100 API requests and rejects the 101st', async () => {
    const app = createApp('198.51.100.11', apiRateLimiter, '/api/v1/jobs');
    for (let i = 0; i < 100; i += 1) await request(app).get('/api/v1/jobs').expect(204);
    await request(app).get('/api/v1/jobs').expect(429);
  });

  it('exempts the SSE events endpoint from the general API limit', async () => {
    const app = createApp('198.51.100.12', apiRateLimiter, '/api/v1/events');
    for (let i = 0; i < 105; i += 1) await request(app).get('/api/v1/events').expect(204);
  });

  it('allows 20 AI requests and rejects the 21st', async () => {
    const app = createApp('198.51.100.13', aiRateLimiter, '/api/v1/ai/match');
    for (let i = 0; i < 20; i += 1) await request(app).get('/api/v1/ai/match').expect(204);
    await request(app).get('/api/v1/ai/match').expect(429);
  });
});
