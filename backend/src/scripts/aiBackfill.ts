import dotenv from 'dotenv';
import mongoose from 'mongoose';
import { Application } from '../models/application.model';
import { Job } from '../models/job.model';
import { indexApplicationProfile, indexJobEmbedding } from '../services/ai/indexing.service';

dotenv.config();

const delay = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

const main = async (): Promise<void> => {
  if (process.env.AI_ENABLED?.toLowerCase() !== 'true') {
    console.log('AI is disabled; backfill skipped. Set AI_ENABLED=true to run it.');
    return;
  }

  const dbUrl = process.env.DB_URL;
  if (!dbUrl) throw new Error('DB_URL is required to run the AI backfill.');
  await mongoose.connect(dbUrl, { dbName: 'Job_Portal' });

  let jobsUpdated = 0;
  let applicationsUpdated = 0;
  let failed = 0;
  let embeddingCalls = 0;
  const waitForProvider = async (): Promise<void> => {
    if (embeddingCalls > 0) await delay(1_000);
    embeddingCalls++;
  };

  const missingEmbedding = {
    $or: [
      { embedding: { $exists: false } },
      { embedding: null },
      { embedding: { $size: 0 } },
    ],
  };

  const jobCursor = Job.find(missingEmbedding)
    .select('title description category city')
    .cursor();
  for await (const job of jobCursor) {
    try {
      await waitForProvider();
      await indexJobEmbedding(job._id.toString(), {
        title: job.title,
        category: job.category,
        city: job.city,
        description: job.description,
      });
      jobsUpdated++;
    } catch (error) {
      failed++;
      console.error(`Failed to backfill job ${job._id.toString()}:`, error);
    }
  }

  const applicationCursor = Application.find(missingEmbedding)
    .select('name coverLetter parsedProfile +resumeText')
    .cursor();
  for await (const application of applicationCursor) {
    try {
      await waitForProvider();
      const profile = application.parsedProfile || { skills: [], experience: [], education: [] };
      const resumeText = application.resumeText || `${application.name}\n${application.coverLetter}`;
      await indexApplicationProfile(application._id.toString(), profile, resumeText);
      applicationsUpdated++;
    } catch (error) {
      failed++;
      console.error(`Failed to backfill application ${application._id.toString()}:`, error);
    }
  }

  console.log(`AI backfill complete: ${jobsUpdated} jobs, ${applicationsUpdated} applications updated, ${failed} failed.`);
};

main()
  .catch((error) => {
    console.error('AI backfill failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });

