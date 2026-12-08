import dotenv from 'dotenv';
import mongoose from 'mongoose';

dotenv.config();

const main = async (): Promise<void> => {
  const dbUrl = process.env.DB_URL;
  if (!dbUrl) throw new Error('DB_URL is required to create the Atlas vector index.');

  const dimensions = Number(process.env.EMBEDDING_DIMENSIONS || 768);
  if (!Number.isInteger(dimensions) || dimensions < 1) {
    throw new Error('EMBEDDING_DIMENSIONS must be a positive integer.');
  }

  const indexDefinition = {
    name: 'application_embedding_index',
    type: 'vectorSearch',
    definition: {
      fields: [
        { type: 'vector', path: 'embedding', numDimensions: dimensions, similarity: 'cosine' },
        { type: 'filter', path: 'jobId' },
      ],
    },
  };

  await mongoose.connect(dbUrl, { dbName: 'Job_Portal' });
  try {
    const collection = mongoose.connection.db?.collection('applications');
    if (!collection) throw new Error('MongoDB applications collection is unavailable.');
    await collection.createSearchIndex(indexDefinition as Parameters<typeof collection.createSearchIndex>[0]);
    console.log(`Created Atlas vector index ${indexDefinition.name}.`);
  } catch (error) {
    console.error('Atlas vector index creation failed. Paste this exact index definition in the Atlas UI:');
    console.log(JSON.stringify(indexDefinition, null, 2));
    console.error('The index name must be application_embedding_index.');
    console.error(error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

main().catch((error) => {
  console.error('Atlas vector index setup failed:', error);
  process.exitCode = 1;
});

