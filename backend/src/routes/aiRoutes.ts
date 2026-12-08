import express from 'express';
import { getRankedApplicants } from '../controllers/aiController';
import { isAuthenticated } from '../middlewares/auth';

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

export default router;
