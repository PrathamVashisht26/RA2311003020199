import express, { Application } from 'express';
import cors from 'cors';
import { env } from './config/env';
import { requestLogger } from './middlewares/request.middleware';
import { errorHandler } from './middlewares/error.middleware';
import apiRoutes from './routes';
import { AppError } from './utils/AppError';

const app: Application = express();

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestLogger);

app.use(env.API_PREFIX, apiRoutes);

app.all('*', (req, _res, next) => {
  next(new AppError(`Route not found: ${req.originalUrl}`, 404));
});

app.use(errorHandler);

export default app;
