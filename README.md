# JobConnect

JobConnect is a full-stack job portal for job seekers and employers. Job seekers can search and apply for jobs; employers can publish openings, review applicants, and use AI-assisted matching and applicant Q&A.

[Live demo](https://job-connect-2.vercel.app) · [API documentation](https://jc-backend-dxuw.onrender.com/api-docs)

![JobConnect home page](./assets/homepage.png)

<!-- TODO: Add updated screenshots for job search, the employer dashboard, and AI applicant tools. -->
<!-- Suggested files: assets/job-search.png, assets/employer-dashboard.png, assets/ai-applicants.png -->

## Features

- Job search with category, city, salary, sorting, and pagination filters.
- Employer job and applicant management, with ownership checks on updates and deletes.
- Gemini-powered resume parsing with Apilayer and local parser fallbacks.
- Semantic applicant ranking with embeddings, plus streamed AI Q&A for employers.
- Vector search using in-memory storage or MongoDB Atlas Vector Search.
- Redis caching for job listings, with version-based invalidation and database fallback.
- Email status notifications, server-sent event notifications, JWT cookie authentication, and API rate limits.
- React, TypeScript, Express, MongoDB, Redis, Docker Compose, and Vite.

## Run locally

### Requirements

- Node.js 18 or newer and npm.
- MongoDB and Redis running locally, or reachable database/cache services.

### Configure the backend

From the repository root, copy the example settings file:

```powershell
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` and set at least `DB_URL` and a private `JWT_SECRET_KEY`. The example file contains placeholders for the other settings. For resume uploads and email notifications, also configure Cloudinary and email credentials.

### Configure the frontend

Copy the frontend example file:

```powershell
Copy-Item frontend/.env.example frontend/.env
```

### Start the app

In one terminal:

```bash
cd backend
npm ci
npm run dev
```

In another terminal:

```bash
cd frontend
npm ci
npm run dev
```

Open the Vite URL shown in the frontend terminal. The backend API is at `http://localhost:4000`; Swagger UI is at `http://localhost:4000/api-docs`.

## Docker Compose

Docker Compose starts the backend, frontend, and Redis. MongoDB is not included, so set `DB_URL` in `backend/.env` to an Atlas connection string or a MongoDB host reachable from the backend container. For MongoDB running on the same computer, use `mongodb://host.docker.internal:27017/Job_Portal`. Compose sets the frontend's local build-time API URL to `http://localhost:4000`.

Create `backend/.env` from its example, then run:

```bash
docker compose up --build
```

Open `http://localhost:3000`.

## Gemini AI features

AI features are off by default. To enable resume extraction, embeddings, applicant ranking, and applicant Q&A, set these values in `backend/.env`:

```env
AI_ENABLED=true
LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
LLM_API_KEY=your-gemini-api-key
LLM_MODEL=your-gemini-chat-model-id
EMBEDDING_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai
EMBEDDING_API_KEY=your-gemini-api-key
EMBEDDING_MODEL=gemini-embedding-2
EMBEDDING_DIMENSIONS=768
VECTOR_SEARCH_MODE=memory
```

Use a chat model available to your Google AI Studio account. The same Gemini key is used for chat and embeddings. Keep the key private in `backend/.env`; never commit that file. `backend/.env.example` is the shareable template.

`VECTOR_SEARCH_MODE=memory` is convenient for local development. It keeps vectors in process memory. For persistent vector search, configure MongoDB Atlas and set `VECTOR_SEARCH_MODE=atlas`. Create the index with:

```bash
cd backend
npm run ai:create-indexes
```

The Atlas index is named `application_embedding_index`, uses cosine similarity on `embedding`, and filters on `jobId`. To generate embeddings for existing jobs and applications, run `npm run ai:backfill` from the backend directory.

The optional evaluation command calls the configured Gemini APIs using synthetic fixtures in `backend/eval`; it is not part of Jest or CI:

```bash
cd backend
npm run eval
```

## API overview

The full API reference is available at `/api-docs` when the backend is running.

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| `POST` | `/api/v1/user/register` | Public | Register an account |
| `POST` | `/api/v1/user/login` | Public | Sign in and receive an auth cookie |
| `GET` | `/api/v1/job/getall` | Public | Search and filter jobs |
| `POST` | `/api/v1/job/post` | Employer | Publish a job |
| `GET` | `/api/v1/job/getmyjobs` | Employer | List your jobs |
| `POST` | `/api/v1/application/post` | Job seeker | Apply for a job |
| `GET` | `/api/v1/application/employer/getall` | Employer | Review received applications |
| `GET` | `/api/v1/ai/jobs/{jobId}/ranked-applicants` | Employer | Rank applicants for an owned job |
| `POST` | `/api/v1/ai/jobs/{jobId}/ask` | Employer | Stream an answer about applicants |
| `POST` | `/api/v1/resume/parse` | Authenticated | Parse an uploaded resume |

![API endpoints](./assets/apilist.png)

## Tests and type checks

```bash
cd backend
npm test -- --runInBand --forceExit
npx tsc --noEmit

cd ../frontend
npx tsc --noEmit
```

Tests mock external HTTP services. Running Jest does not call Gemini, Cloudinary, Apilayer, or email providers.

## Deployment notes

- Set backend variables in the hosting provider’s environment settings; do not upload `.env` files.
- Set `DB_URL`, `REDIS_URL`, `JWT_SECRET_KEY`, `FRONTEND_URL`, and service credentials in the backend environment.
- Set `VITE_API_URL` to the deployed backend URL in the frontend build environment.
- Configure Gemini variables on the backend only when AI features are enabled.

## Known limitations

- Memory vector search is temporary and resets when the backend restarts; Atlas Vector Search is needed for persistent search.
- AI features require a valid Gemini API key and available model IDs.
- MongoDB is managed separately from the Docker Compose services.

## Project layout

```text
backend/
  src/controllers/   Express request handlers
  src/models/        MongoDB models
  src/routes/        API routes
  src/services/      Resume parsing, AI, indexing, matching, and email
  src/scripts/       Backfill, Atlas index, and evaluation commands
frontend/src/        React application
assets/              README screenshots
docker-compose.yml   Local backend, frontend, and Redis services
```
