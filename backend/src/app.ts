import express from 'express';
import { config } from "dotenv";
import cors from "cors";
import cookieParser from "cookie-parser";
import fileUpload from "express-fileupload";
import dbConnection from "./database/dbConnection";
import jobRouter from "./routes/jobRoutes";
import userRouter from "./routes/userRoutes";
import applicationRouter from "./routes/applicationRoutes";
import { errorMiddleware } from "./middlewares/error";
import resumeRouter from "./routes/resumeRoutes";
import sseRoutes from './routes/sseRoutes';
import swaggerUi from 'swagger-ui-express';
import { swaggerSpec } from './config/swagger.config';
import { apiRateLimiter, aiRateLimiter } from './middlewares/rateLimit.middleware';
import aiRouter from './routes/aiRoutes';

const app = express();
app.set("trust proxy", 1);
config({ path: "./config/config.env" });

app.use(
  cors({
    origin: [process.env.FRONTEND_URL!],
    methods: ["GET", "POST", "DELETE", "PUT"],
    credentials: true,
  })
);

app.use(cookieParser());
app.use('/api', apiRateLimiter);
app.use('/api/v1/ai', aiRateLimiter);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(
  fileUpload({
    useTempFiles: true,
    tempFileDir: "/tmp/",
    limits: { fileSize: 5 * 1024 * 1024 },
    abortOnLimit: true,
    createParentPath: true,
    preserveExtension: true,
    safeFileNames: true,
    parseNested: true,
  })
);

app.use("/api/v1/user", userRouter);
app.use("/api/v1/job", jobRouter);
app.use("/api/v1/application", applicationRouter);
app.use("/api/v1/resume", resumeRouter);
app.use('/api/v1', sseRoutes);
app.use('/api/v1/ai', aiRouter);

dbConnection();

app.use(errorMiddleware);
app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));


export default app;
