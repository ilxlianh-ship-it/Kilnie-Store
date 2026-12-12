import type { IncomingMessage, ServerResponse } from 'node:http';
import { handlePrintfulWebhookRequest, resolveRuntimeKilnieEnv } from '../../src/server/kilnieApi.js';
import { handleVercelNodeRequest } from '../../src/server/vercelAdapter.js';

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return handleVercelNodeRequest(req, res, (webRequest) =>
    handlePrintfulWebhookRequest(webRequest, resolveRuntimeKilnieEnv())
  );
}
