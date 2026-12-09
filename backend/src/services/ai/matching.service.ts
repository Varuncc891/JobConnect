import { Types } from 'mongoose';
import { Application } from '../../models/application.model';
import { Job } from '../../models/job.model';

export interface RankedApplicant {
  applicationId: string;
  name: string;
  email: string;
  skills: string[];
  status: string;
  matchScore: number;
}

export class JobEmbeddingNotReadyError extends Error {}
export class JobForMatchingNotFoundError extends Error {}

export const cosineSimilarity = (left: number[], right: number[]): number => {
  if (left.length !== right.length || left.length === 0) return 0;
  let dot = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;
  for (let index = 0; index < left.length; index++) {
    dot += left[index] * right[index];
    leftMagnitude += left[index] ** 2;
    rightMagnitude += right[index] ** 2;
  }
  if (leftMagnitude === 0 || rightMagnitude === 0) return 0;
  return dot / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
};

const toRankedApplicant = (
  application: {
    _id: Types.ObjectId | string;
    name: string;
    email: string;
    status: string;
    parsedProfile?: { skills?: string[] };
  },
  similarity: number,
  normalizedAtlasScore = false,
): RankedApplicant => ({
  applicationId: application._id.toString(),
  name: application.name,
  email: application.email,
  skills: application.parsedProfile?.skills || [],
  status: application.status,
  matchScore: Math.round(Math.max(0, Math.min(1, normalizedAtlasScore ? similarity : (similarity + 1) / 2)) * 100),
});

export const rankApplicants = async (jobId: string): Promise<RankedApplicant[]> => {
  const job = await Job.findById(jobId).select('+embedding');
  if (!job) throw new JobForMatchingNotFoundError('Job not found.');
  if (!job.embedding?.length) throw new JobEmbeddingNotReadyError('This job has not been indexed yet.');

  if (process.env.VECTOR_SEARCH_MODE?.toLowerCase() === 'atlas') {
    const results = await Application.aggregate([
      {
        $vectorSearch: {
          index: 'application_embedding_index',
          path: 'embedding',
          queryVector: job.embedding,
          filter: { jobId: new Types.ObjectId(jobId) },
          numCandidates: 200,
          limit: 100,
        },
      },
      { $addFields: { vectorScore: { $meta: 'vectorSearchScore' } } },
      { $project: { name: 1, email: 1, status: 1, parsedProfile: 1, vectorScore: 1 } },
    ] as any[]);

    return results.map((application: any) =>
      toRankedApplicant(application, application.vectorScore || 0, true));
  }

  const applications = await Application.find({ jobId }).select('+embedding');
  return applications
    .filter((application) => application.embedding?.length)
    .map((application) => toRankedApplicant(
      application,
      cosineSimilarity(job.embedding as number[], application.embedding as number[]),
    ))
    .sort((left, right) => right.matchScore - left.matchScore)
    .slice(0, 100);
};

