import app from './app';
import { env } from './config/env';
import { Log } from '../../logging_middleware';

const PORT = env.PORT;

const server = app.listen(PORT, () => {
  Log('backend', 'info', 'util', `Notification backend server running on port ${PORT} [${env.NODE_ENV}]`);
});

process.on('unhandledRejection', (err: any) => {
  Log('backend', 'fatal', 'util', `UNHANDLED REJECTION: ${err?.message ?? err}`);
  server.close(() => process.exit(1));
});

process.on('uncaughtException', (err: any) => {
  Log('backend', 'fatal', 'util', `UNCAUGHT EXCEPTION: ${err?.message ?? err}`);
  process.exit(1);
});
