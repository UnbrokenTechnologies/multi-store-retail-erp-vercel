import type { Request, Response } from 'express';
import { createConfiguredApp } from './app.factory';

type ExpressHandler = (req: Request, res: Response) => unknown;

let cachedHandlerPromise: Promise<ExpressHandler> | null = null;

/**
 * Returns a cached singleton Express request handler for serverless runtimes
 * (Vercel Functions / Fluid Compute) to prevent duplicate NestJS initialization.
 */
export function getServerlessHandler(): Promise<ExpressHandler> {
  if (!cachedHandlerPromise) {
    process.env.SERVERLESS_MODE = process.env.SERVERLESS_MODE || 'true';
    process.env.DISABLE_IN_PROCESS_SCHEDULER =
      process.env.DISABLE_IN_PROCESS_SCHEDULER || 'true';
    cachedHandlerPromise = createConfiguredApp().then(async ({ app }) => {
      await app.init();
      return app.getHttpAdapter().getInstance() as ExpressHandler;
    });
  }
  return cachedHandlerPromise;
}

export default async function handler(req: Request, res: Response) {
  const expressHandler = await getServerlessHandler();
  return expressHandler(req, res);
}
