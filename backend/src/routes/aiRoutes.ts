import express from 'express';
import { askAboutApplicants, getRankedApplicants } from '../controllers/aiController';
import { isAuthenticated } from '../middlewares/auth';
import { validate } from '../middlewares/validate.middleware';
import { askApplicantsSchema } from '../validators/ai.validator';

const router = express.Router();

/**
 * @swagger
 * /ai/jobs/{jobId}/ranked-applicants:
 *   get:
 *     summary: Rank applicants for an employer's job by AI match
 *     tags: [AI]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema:
 *           type: string
 *     responses:
 *       200:
 *         description: Ranked applicants with match scores
 *       409:
 *         description: Job has not been indexed yet
 */
router.get('/jobs/:jobId/ranked-applicants', isAuthenticated, getRankedApplicants);

/**
 * @swagger
 * /ai/jobs/{jobId}/ask:
 *   post:
 *     summary: Ask an employer-scoped question about applicants and stream the answer
 *     tags: [AI]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: jobId
 *         required: true
 *         schema:
 *           type: string
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [question]
 *             properties:
 *               question:
 *                 type: string
 *                 minLength: 3
 *                 maxLength: 500
 *     responses:
 *       200:
 *         description: Applicant answer as a text/event-stream
 */
router.post('/jobs/:jobId/ask', isAuthenticated, validate(askApplicantsSchema), askAboutApplicants);

export default router;
