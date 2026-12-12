import type { Context } from '@netlify/functions';
import { handleApiRequest, resolveRuntimeKilnieEnv } from '../../src/server/kilnieApi';

export default async (req: Request, _context: Context): Promise<Response> => {
  return handleApiRequest(req, resolveRuntimeKilnieEnv());
};
