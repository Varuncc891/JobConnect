import pdf from 'pdf-parse';
import { Application } from '../../../models/application.model';
import { Job } from '../../../models/job.model';
import { ResumeParserService, ParsedResume } from '../../resumeParser.service';
import { embed } from '../embeddings';
import {
  buildJobEmbeddingText,
  indexApplicationProfile,
  indexApplicationResume,
  indexApplicationResumeWithFallback,
  indexJobEmbedding,
} from '../indexing.service';

jest.mock('pdf-parse', () => jest.fn());
jest.mock('../../resumeParser.service');
jest.mock('../embeddings', () => ({ embed: jest.fn() }));
jest.mock('../../../models/application.model', () => ({ Application: { findByIdAndUpdate: jest.fn() } }));
jest.mock('../../../models/job.model', () => ({ Job: { findByIdAndUpdate: jest.fn() } }));

const mockPdf = pdf as jest.Mock;
const mockEmbed = embed as jest.Mock;
const mockParseResume = jest.fn();

describe('AI indexing service', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetAllMocks();
    process.env = { ...originalEnv, AI_ENABLED: 'true' };
    (ResumeParserService as jest.Mock).mockImplementation(() => ({ parseResume: mockParseResume }));
    mockPdf.mockResolvedValue({ text: 'Resume text' });
    mockParseResume.mockResolvedValue({
      name: 'Alex Morgan',
      email: 'alex@example.com',
      phone: '4155551234',
      skills: ['TypeScript'],
      experience: [{ company: 'Acme', role: 'Engineer', duration: '2020-2024' }],
      education: [{ degree: 'BS', institution: 'University', year: '2020' }],
    } as ParsedResume);
    mockEmbed.mockResolvedValue([0.25, 0.5]);
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('extracts and persists a PDF application profile with its embedding', async () => {
    const buffer = Buffer.from('pdf');
    await indexApplicationResume('app1', buffer);

    expect(mockPdf).toHaveBeenCalledWith(buffer);
    expect(mockParseResume).toHaveBeenCalledWith(buffer, buffer, 'resume.pdf', 'application/pdf');
    expect(mockEmbed).toHaveBeenCalledWith(expect.stringContaining('Skills: TypeScript'));
    expect(Application.findByIdAndUpdate).toHaveBeenCalledWith('app1', expect.objectContaining({
      parsedProfile: expect.objectContaining({ skills: ['TypeScript'] }),
      resumeText: 'Resume text',
      embedding: [0.25, 0.5],
    }));
  });

  test('bounds persisted resume text to 12000 characters', async () => {
    await indexApplicationProfile('app2', { skills: [], experience: [], education: [] }, 'x'.repeat(13_000));
    const update = (Application.findByIdAndUpdate as jest.Mock).mock.calls[0][1];
    expect(update.resumeText).toHaveLength(12_000);
  });

  test('indexes name and cover letter when PDF extraction fails', async () => {
    mockPdf.mockRejectedValueOnce(new Error('bad XRef entry'));
    await indexApplicationResumeWithFallback('app-fallback', Buffer.from('invalid pdf'), {
      name: 'Fallback Candidate', coverLetter: 'Experienced in distributed systems',
    });
    expect(mockParseResume).not.toHaveBeenCalled();
    expect(mockEmbed).toHaveBeenCalledWith(expect.stringContaining('Applicant: Fallback Candidate'));
    expect(mockEmbed).toHaveBeenCalledWith(expect.stringContaining('Experienced in distributed systems'));
  });

  test('builds and persists the requested job embedding text', async () => {
    const job = { title: 'Engineer', category: 'Tech', city: 'Pune', description: 'Build systems' };
    expect(buildJobEmbeddingText(job)).toBe('Engineer\nTech\nPune\nBuild systems');
    await indexJobEmbedding('job1', job);
    expect(mockEmbed).toHaveBeenCalledWith('Engineer\nTech\nPune\nBuild systems');
    expect(Job.findByIdAndUpdate).toHaveBeenCalledWith('job1', { embedding: [0.25, 0.5] });
  });

  test('skips indexing silently while AI is disabled', async () => {
    process.env.AI_ENABLED = 'false';
    await indexApplicationResume('app3', Buffer.from('pdf'));
    await indexJobEmbedding('job2', { title: 'T', category: 'C', city: 'X', description: 'D' });

    expect(mockPdf).not.toHaveBeenCalled();
    expect(mockEmbed).not.toHaveBeenCalled();
    expect(Application.findByIdAndUpdate).not.toHaveBeenCalled();
    expect(Job.findByIdAndUpdate).not.toHaveBeenCalled();
  });
});

