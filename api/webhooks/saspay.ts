import type { IncomingMessage, ServerResponse } from 'http';
import { handleSasPayWebhookRequest, resolveRuntimeKilnieEnv } from '../../src/server/kilnieApi';
import { handleVercelNodeRequest } from '../../src/server/vercelAdapter';

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  return handleVercelNodeRequest(req, res, (webRequest) =>
    handleSasPayWebhookRequest(webRequest, resolveRuntimeKilnieEnv())
  );
}
