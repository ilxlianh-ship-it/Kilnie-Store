import type { Context } from '@netlify/functions';
import { handlePrintfulWebhookRequest, resolveRuntimeKilnieEnv } from '../../src/server/kilnieApi';

export default async (req: Request, _context: Context): Promise<Response> => {
  return handlePrintfulWebhookRequest(req, resolveRuntimeKilnieEnv());
};
