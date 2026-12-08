import { Request, Response, NextFunction } from 'express';

export const catchAsyncErrors = (theFunction: Function) => {
  return (req: Request, res: Response, next: NextFunction) => {
    return Promise.resolve(theFunction(req, res, next)).catch(next);
  };
};
