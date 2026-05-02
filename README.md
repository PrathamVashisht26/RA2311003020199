# Production-Grade Node.js Backend

A clean, scalable starter structure for building production-grade backend systems using Node.js, TypeScript, and Express.

## Features

- **TypeScript**: Full type safety.
- **Layered Architecture**: Clear separation between Routes, Controllers, and Services.
- **Centralized Error Handling**: Custom `AppError` class and global error middleware.
- **Robust Logging**: `winston` configured for structured logging (JSON in production) and request tracking.
- **Environment Validation**: `zod` is used to validate environment variables on startup.

## Folder Structure

```text
src/
├── config/           # Environment variables & configuration
├── controllers/      # Route handlers
├── middlewares/      # Express middlewares (logging, error handling)
├── routes/           # API route definitions
├── services/         # Business logic
├── utils/            # Reusable utilities (logger, custom errors)
├── app.ts            # Express application setup
└── server.ts         # Server entry point
```

## Setup & Running

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Environment Variables**
   Ensure you have a `.env` file at the root. You can copy the example:
   ```bash
   cp .env.example .env
   ```

3. **Start the server (Development)**
   ```bash
   npm run dev
   ```

4. **Build and start for Production**
   ```bash
   npm run build
   npm start
   ```

## Example API Endpoint

Check the health status:
```bash
curl http://localhost:3000/api/v1/health
```
