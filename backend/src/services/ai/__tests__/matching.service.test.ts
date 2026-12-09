import { Application } from '../../../models/application.model';
import { Job } from '../../../models/job.model';
import { rankApplicants } from '../matching.service';

jest.mock('../../../models/application.model', () => ({ Application: { find: jest.fn(), aggregate: jest.fn() } }));
jest.mock('../../../models/job.model', () => ({ Job: { findById: jest.fn() } }));

const mockJobWithEmbedding = (embedding?: number[]) => {
  (Job.findById as jest.Mock).mockReturnValue({
    select: jest.fn().mockResolvedValue(embedding ? { embedding } : { embedding: undefined }),
  });
};

describe('rankApplicants', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, VECTOR_SEARCH_MODE: 'memory' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('ranks only embedded applications for the job by cosine similarity', async () => {
    mockJobWithEmbedding([1, 0]);
    const applicants = [
      { _id: 'app1', name: 'Alex', email: 'alex@example.com', status: 'Pending', parsedProfile: { skills: ['React'] }, embedding: [0, 1] },
      { _id: 'app2', name: 'Sam', email: 'sam@example.com', status: 'Accepted', parsedProfile: { skills: ['Node.js'] }, embedding: [1, 0] },
      { _id: 'app3', name: 'No Vector', email: 'none@example.com', status: 'Pending' },
    ];
    (Application.find as jest.Mock).mockReturnValue({
      select: jest.fn().mockResolvedValue(applicants),
    });

    const ranked = await rankApplicants('job1');

    expect(Job.findById).toHaveBeenCalledWith('job1');
    expect(Application.find).toHaveBeenCalledWith({ jobId: 'job1' });
    expect(ranked.map(({ name }) => name)).toEqual(['Sam', 'Alex']);
    expect(ranked[0]).toMatchObject({ applicationId: 'app2', skills: ['Node.js'], matchScore: 100 });
    expect(ranked[1].matchScore).toBe(50);
  });

  test('uses Atlas vector search scoped to the job', async () => {
    process.env.VECTOR_SEARCH_MODE = 'atlas';
    mockJobWithEmbedding([0.1, 0.2]);
    (Application.aggregate as jest.Mock).mockResolvedValue([
      { _id: 'app1', name: 'Alex', email: 'alex@example.com', status: 'Pending', parsedProfile: { skills: ['React'] }, vectorScore: 0.82 },
    ]);

    const ranked = await rankApplicants('507f1f77bcf86cd799439011');
    const pipeline = (Application.aggregate as jest.Mock).mock.calls[0][0];

    expect(pipeline[0].$vectorSearch).toMatchObject({
      index: 'application_embedding_index',
      path: 'embedding',
      numCandidates: 200,
      limit: 100,
    });
    expect(pipeline[0].$vectorSearch.filter.jobId.toString()).toBe('507f1f77bcf86cd799439011');
    expect(ranked[0].matchScore).toBe(82);
  });

  test('throws a specific error when job has no embedding', async () => {
    mockJobWithEmbedding();
    await expect(rankApplicants('job1')).rejects.toThrow('This job has not been indexed yet.');
  });
});

