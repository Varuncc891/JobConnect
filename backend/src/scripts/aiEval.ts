import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { ResumeParserService } from '../services/resumeParser.service';
import { embed } from '../services/ai/embeddings';
import { cosineSimilarity } from '../services/ai/matching.service';

interface ResumeRecord {
  id: string;
  file: string;
  name: string;
  email: string;
  phone: string;
  skills: string[];
}

interface EvaluationJob {
  id: string;
  title: string;
  category: string;
  city: string;
  description: string;
  relevance: Record<string, 'relevant' | 'not relevant'>;
}

const evalDirectory = path.resolve(__dirname, '../../eval');
const delay = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 1_000));
const normalize = (value: string): string => value.trim().toLowerCase();

const exactMatch = (actual: string, expected: string): boolean => actual.trim() === expected.trim();

const skillMetrics = (predicted: string[], expected: string[]) => {
  const predictedSet = new Set(predicted.map(normalize));
  const expectedSet = new Set(expected.map(normalize));
  const truePositives = [...predictedSet].filter((skill) => expectedSet.has(skill)).length;
  const precision = predictedSet.size === 0 ? (expectedSet.size === 0 ? 1 : 0) : truePositives / predictedSet.size;
  const recall = expectedSet.size === 0 ? (predictedSet.size === 0 ? 1 : 0) : truePositives / expectedSet.size;
  const f1 = precision + recall === 0 ? 0 : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1 };
};

const mean = (values: number[]): number => values.reduce((sum, value) => sum + value, 0) / (values.length || 1);

const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

dotenv.config();

const main = async (): Promise<void> => {
  if (process.env.AI_ENABLED?.toLowerCase() !== 'true') {
    throw new Error('Set AI_ENABLED=true and configure LLM and embedding providers before running the evaluation.');
  }

  const resumes = JSON.parse(fs.readFileSync(path.join(evalDirectory, 'dataset.json'), 'utf8')) as ResumeRecord[];
  const jobs = JSON.parse(fs.readFileSync(path.join(evalDirectory, 'jobs.json'), 'utf8')) as EvaluationJob[];
  const parser = new ResumeParserService();
  const extractionMetrics: { email: number; phone: number; name: number; skills: ReturnType<typeof skillMetrics> }[] = [];
  const resumeTexts = new Map<string, string>();

  for (const [index, resume] of resumes.entries()) {
    const text = fs.readFileSync(path.join(evalDirectory, resume.file), 'utf8');
    resumeTexts.set(resume.id, text);
    if (index > 0) await delay();
    const parsed = await parser.parseResumeTextWithLlm(text);
    extractionMetrics.push({
      email: Number(exactMatch(parsed.email, resume.email)),
      phone: Number(exactMatch(parsed.phone, resume.phone)),
      name: Number(normalize(parsed.name) === normalize(resume.name)),
      skills: skillMetrics(parsed.skills, resume.skills),
    });
  }

  const resumeVectors = new Map<string, number[]>();
  for (const [index, resume] of resumes.entries()) {
    if (index > 0) await delay();
    resumeVectors.set(resume.id, await embed(resumeTexts.get(resume.id) || ''));
  }

  const precisionAt3: number[] = [];
  const top1Hit: number[] = [];
  for (const [index, job] of jobs.entries()) {
    if (index > 0) await delay();
    const jobVector = await embed(`${job.title}\n${job.category}\n${job.city}\n${job.description}`);
    const ranked = resumes.map((resume) => ({
      id: resume.id,
      score: cosineSimilarity(jobVector, resumeVectors.get(resume.id) || []),
      relevant: job.relevance[resume.id] === 'relevant',
    })).sort((left, right) => right.score - left.score);
    precisionAt3.push(ranked.slice(0, 3).filter((candidate) => candidate.relevant).length / 3);
    top1Hit.push(Number(Boolean(ranked[0]?.relevant)));
  }

  const skillPrecision = mean(extractionMetrics.map((metric) => metric.skills.precision));
  const skillRecall = mean(extractionMetrics.map((metric) => metric.skills.recall));
  const skillF1 = mean(extractionMetrics.map((metric) => metric.skills.f1));
  const rows = [
    ['Name exact match', percent(mean(extractionMetrics.map((metric) => metric.name)))],
    ['Email exact match', percent(mean(extractionMetrics.map((metric) => metric.email)))],
    ['Phone exact match', percent(mean(extractionMetrics.map((metric) => metric.phone)))],
    ['Skills precision (macro)', percent(skillPrecision)],
    ['Skills recall (macro)', percent(skillRecall)],
    ['Skills F1 (macro)', percent(skillF1)],
    ['Ranking precision@3 (mean)', percent(mean(precisionAt3))],
    ['Ranking top-1 hit rate (mean)', percent(mean(top1Hit))],
  ];

  console.log('| Metric | Score |');
  console.log('|---|---:|');
  for (const [metric, score] of rows) console.log(`| ${metric} | ${score} |`);
  console.log(`\nEvaluated ${resumes.length} synthetic resumes across ${jobs.length} synthetic jobs.`);
};

main().catch((error) => {
  console.error('AI evaluation failed:', error);
  process.exitCode = 1;
});

