import { Request, Response, NextFunction } from 'express';
import { askAboutApplicants, getRankedApplicants } from '../aiController';
import { Job } from '../../models/job.model';
import { rankApplicants } from '../../services/ai/matching.service';
import { prepareApplicantAnswer } from '../../services/ai/rag.service';
import { chatStream } from '../../services/ai/llmClient';

jest.mock('../../models/job.model', () => ({ Job: { findById: jest.fn() } }));
jest.mock('../../services/ai/matching.service', () => ({
  rankApplicants: jest.fn(),
  JobEmbeddingNotReadyError: class JobEmbeddingNotReadyError extends Error {},
  JobForMatchingNotFoundError: class JobForMatchingNotFoundError extends Error {},
}));
jest.mock('../../services/ai/rag.service', () => ({ prepareApplicantAnswer: jest.fn() }));
jest.mock('../../services/ai/llmClient', () => ({ chatStream: jest.fn() }));

describe('AI controller', () => {
  let req: any;
  let res: Partial<Response>;
  let next: jest.Mock;
  const json = jest.fn();
  const status = jest.fn();
  const setHeader = jest.fn();
  const flushHeaders = jest.fn();
  const write = jest.fn();
  const end = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    req = { params: { jobId: 'job1' }, user: { _id: 'employer1', role: 'Employer' } };
    status.mockReturnValue({ json, setHeader, flushHeaders, write, end });
    res = { status, setHeader, flushHeaders, write, end } as unknown as Partial<Response>;
    next = jest.fn();
  });

  test('rejects non-employers', async () => {
    req.user.role = 'Job Seeker';
    await getRankedApplicants(req as Request, res as Response, next as NextFunction);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(Job.findById).not.toHaveBeenCalled();
  });

  test('requires job ownership and returns ranked applicants', async () => {
    (Job.findById as jest.Mock).mockResolvedValue({ postedBy: { toString: () => 'employer1' } });
    (rankApplicants as jest.Mock).mockResolvedValue([{ applicationId: 'app1', matchScore: 91 }]);

    await getRankedApplicants(req as Request, res as Response, next as NextFunction);

    expect(rankApplicants).toHaveBeenCalledWith('job1');
    expect(status).toHaveBeenCalledWith(200);
    expect(json).toHaveBeenCalledWith({ success: true, applicants: [{ applicationId: 'app1', matchScore: 91 }] });
  });

  test('returns 403 when employer does not own the job', async () => {
    (Job.findById as jest.Mock).mockResolvedValue({ postedBy: { toString: () => 'anotherEmployer' } });
    await getRankedApplicants(req as Request, res as Response, next as NextFunction);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 403 }));
    expect(rankApplicants).not.toHaveBeenCalled();
  });

  test('returns 404 for missing job', async () => {
    (Job.findById as jest.Mock).mockResolvedValue(null);
    await getRankedApplicants(req as Request, res as Response, next as NextFunction);
    expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 404 }));
  });

  test('streams tokens and sends cited sources after the final token', async () => {
    (Job.findById as jest.Mock).mockResolvedValue({ postedBy: { toString: () => 'employer1' } });
    (prepareApplicantAnswer as jest.Mock).mockResolvedValue({
      messages: [{ role: 'system', content: 'system' }],
      sources: [{ applicationId: 'app1', name: 'Alex', score: 0.9 }],
    });
    (chatStream as jest.Mock).mockImplementation(async function* () {
      yield 'Hello';
      yield ' there';
    });
    req.body = { question: 'Who knows React?' };

    await askAboutApplicants(req as Request, res as Response, next as NextFunction);

    expect(setHeader).toHaveBeenCalledWith('Content-Type', 'text/event-stream');
    expect(write).toHaveBeenNthCalledWith(1, 'data: {"token":"Hello"}\n\n');
    expect(write).toHaveBeenNthCalledWith(2, 'data: {"token":" there"}\n\n');
    expect(write).toHaveBeenNthCalledWith(3, 'data: {"done":true,"sources":[{"applicationId":"app1","name":"Alex","score":0.9}]}\n\n');
    expect(end).toHaveBeenCalled();
  });

  test('passes errors to normal error handling before stream headers are sent', async () => {
    (Job.findById as jest.Mock).mockResolvedValue({ postedBy: { toString: () => 'employer1' } });
    (prepareApplicantAnswer as jest.Mock).mockResolvedValue({ messages: [], sources: [] });
    (chatStream as jest.Mock).mockImplementation(async function* () {
      throw new Error('provider unavailable');
    });
    req.body = { question: 'Who knows React?' };

    await askAboutApplicants(req as Request, res as Response, next as NextFunction);

    expect(next).toHaveBeenCalledWith(expect.objectContaining({
      message: 'Applicant AI is temporarily unavailable. Please try again shortly.',
      statusCode: 503,
    }));
    expect(setHeader).not.toHaveBeenCalled();
  });
});

