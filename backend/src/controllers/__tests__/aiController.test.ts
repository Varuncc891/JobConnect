import { Request, Response, NextFunction } from 'express';
import { getRankedApplicants } from '../aiController';
import { Job } from '../../models/job.model';
import { rankApplicants } from '../../services/ai/matching.service';

jest.mock('../../models/job.model', () => ({ Job: { findById: jest.fn() } }));
jest.mock('../../services/ai/matching.service', () => ({
  rankApplicants: jest.fn(),
  JobEmbeddingNotReadyError: class JobEmbeddingNotReadyError extends Error {},
  JobForMatchingNotFoundError: class JobForMatchingNotFoundError extends Error {},
}));

describe('AI controller', () => {
  let req: any;
  let res: Partial<Response>;
  let next: jest.Mock;
  const json = jest.fn();
  const status = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    req = { params: { jobId: 'job1' }, user: { _id: 'employer1', role: 'Employer' } };
    status.mockReturnValue({ json });
    res = { status };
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
});

