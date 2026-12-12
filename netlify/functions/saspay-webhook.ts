import type { Context } from '@netlify/functions';
import { handleSasPayWebhookRequest, resolveRuntimeKilnieEnv } from '../../src/server/kilnieApi';

export default async (req: Request, _context: Context): Promise<Response> => {
  return handleSasPayWebhookRequest(req, resolveRuntimeKilnieEnv());
};
