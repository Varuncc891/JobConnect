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

