import { Request, Response, NextFunction } from 'express';
import { catchAsyncErrors } from '../middlewares/catchAsyncError';
import ErrorHandler from '../middlewares/error';
import { Job } from '../models/job.model';
import { IUser } from '../models/user.model';
import {
  JobEmbeddingNotReadyError,
  JobForMatchingNotFoundError,
  rankApplicants,
} from '../services/ai/matching.service';
import { prepareApplicantAnswer } from '../services/ai/rag.service';
import { chatStream } from '../services/ai/llmClient';

interface AuthRequest extends Request {
  user?: IUser;
}

export const getRankedApplicants = catchAsyncErrors(
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user || user.role !== 'Employer') {
      return next(new ErrorHandler('Only employers can view ranked applicants.', 403));
    }

    const jobId = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
    if (!jobId) return next(new ErrorHandler('Job ID is required.', 400));

    const job = await Job.findById(jobId);
    if (!job) return next(new ErrorHandler('Job not found.', 404));
    if (job.postedBy.toString() !== user._id.toString()) {
      return next(new ErrorHandler('You are not authorized to view applicants for this job.', 403));
    }

    try {
      const applicants = await rankApplicants(jobId);
      res.status(200).json({ success: true, applicants });
    } catch (error) {
      if (error instanceof JobEmbeddingNotReadyError) {
        return next(new ErrorHandler(error.message, 409));
      }
      if (error instanceof JobForMatchingNotFoundError) {
        return next(new ErrorHandler(error.message, 404));
      }
      return next(error);
    }
  },
);

export const askAboutApplicants = catchAsyncErrors(
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    const user = req.user;
    if (!user || user.role !== 'Employer') {
      return next(new ErrorHandler('Only employers can ask about applicants.', 403));
    }

    const jobId = Array.isArray(req.params.jobId) ? req.params.jobId[0] : req.params.jobId;
    if (!jobId) return next(new ErrorHandler('Job ID is required.', 400));

    const job = await Job.findById(jobId);
    if (!job) return next(new ErrorHandler('Job not found.', 404));
    if (job.postedBy.toString() !== user._id.toString()) {
      return next(new ErrorHandler('You are not authorized to ask about applicants for this job.', 403));
    }

    try {
      const prepared = await prepareApplicantAnswer(jobId, req.body.question);
      const tokens = chatStream(prepared.messages);
      const iterator = tokens[Symbol.asyncIterator]();
      let firstToken: IteratorResult<string>;
      try {
        firstToken = await iterator.next();
      } catch (error) {
        console.error('Applicant answer stream failed before the first token:', error);
        return next(new ErrorHandler('Applicant AI is temporarily unavailable. Please try again shortly.', 503));
      }

      res.status(200);
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders();

      if (!firstToken.done) res.write(`data: ${JSON.stringify({ token: firstToken.value })}\n\n`);
      try {
        for await (const token of { [Symbol.asyncIterator]: () => iterator }) {
          res.write(`data: ${JSON.stringify({ token })}\n\n`);
        }
        res.write(`data: ${JSON.stringify({ done: true, sources: prepared.sources })}\n\n`);
        res.end();
      } catch (error) {
        console.error('Applicant answer stream failed:', error);
        res.write(`data: ${JSON.stringify({ error: 'The answer stream was interrupted.' })}\n\n`);
        res.end();
      }
    } catch (error) {
      console.error('Applicant answer preparation failed before streaming:', error);
      return next(new ErrorHandler('Applicant AI is temporarily unavailable. Please try again shortly.', 503));
    }
  },
);

