import pdf from 'pdf-parse';
import { Application } from '../../models/application.model';
import { Job } from '../../models/job.model';
import { ParsedResume, ResumeParserService } from '../resumeParser.service';
import { embed } from './embeddings';

const isAiEnabled = (): boolean => process.env.AI_ENABLED?.toLowerCase() === 'true';

export const buildJobEmbeddingText = (job: {
  title: string;
  category: string;
  city: string;
  description: string;
}): string => `${job.title}\n${job.category}\n${job.city}\n${job.description}`;

const buildApplicationProfileText = (
  profile: Pick<ParsedResume, 'skills' | 'experience' | 'education'>,
  resumeText: string,
): string => [
  `Skills: ${profile.skills.join(', ')}`,
  `Experience: ${profile.experience.map((item) => `${item.role} at ${item.company} (${item.duration})`).join('; ')}`,
  `Education: ${profile.education.map((item) => `${item.degree}, ${item.institution} (${item.year})`).join('; ')}`,
  `Resume: ${resumeText}`,
].join('\n');

export const indexApplicationProfile = async (
  applicationId: string,
  profile: Pick<ParsedResume, 'skills' | 'experience' | 'education'>,
  resumeText: string,
): Promise<void> => {
  if (!isAiEnabled()) return;

  const boundedResumeText = resumeText.slice(0, 12_000);
  const embedding = await embed(buildApplicationProfileText(profile, boundedResumeText));
  await Application.findByIdAndUpdate(applicationId, {
    parsedProfile: profile,
    resumeText: boundedResumeText,
    embedding,
  });
};

export const indexApplicationResume = async (applicationId: string, resumeBuffer: Buffer): Promise<void> => {
  if (!isAiEnabled()) return;

  const { text } = await pdf(resumeBuffer);
  const resumeText = text.slice(0, 12_000);
  const parsed = await new ResumeParserService().parseResume(
    resumeBuffer,
    resumeBuffer,
    'resume.pdf',
    'application/pdf',
  );

  await indexApplicationProfile(applicationId, {
    skills: parsed.skills,
    experience: parsed.experience,
    education: parsed.education,
  }, resumeText);
};

export const indexJobEmbedding = async (
  jobId: string,
  job: { title: string; category: string; city: string; description: string },
): Promise<void> => {
  if (!isAiEnabled()) return;

  const embedding = await embed(buildJobEmbeddingText(job));
  await Job.findByIdAndUpdate(jobId, { embedding });
};

