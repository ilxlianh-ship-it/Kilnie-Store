import type { IncomingMessage, ServerResponse } from 'node:http';

type VercelIncomingMessage = IncomingMessage & {
  rawBody?: string | Buffer;
  body?: unknown;
};

async function readRawRequestBody(req: VercelIncomingMessage): Promise<Buffer | undefined> {
  const method = (req.method || 'GET').toUpperCase();
  if (method === 'GET' || method === 'HEAD') {
    return undefined;
  }

  if (Buffer.isBuffer(req.rawBody)) {
    return req.rawBody;
  }
  if (typeof req.rawBody === 'string') {
    return Buffer.from(req.rawBody, 'utf8');
  }

  // If readable stream has not been consumed yet, read raw chunks verbatim
  if (!req.readableEnded) {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    if (chunks.length > 0) {
      return Buffer.concat(chunks);
    }
  }

  // Fallback if an upstream wrapper already parsed req.body
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body)) return req.body;
    if (typeof req.body === 'string') return Buffer.from(req.body, 'utf8');
    return Buffer.from(JSON.stringify(req.body), 'utf8');
  }

  return undefined;
}

function buildWebRequestUrl(req: IncomingMessage): string {
  const protoHeader = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const hostHeader = String(
    req.headers['x-forwarded-host'] || req.headers.host || 'kilnie-store.vercel.app'
  )
    .split(',')[0]
    .trim();
  const protocol = protoHeader === 'http' || protoHeader === 'https' ? protoHeader : 'https';
  const baseOrigin = `${protocol}://${hostHeader}`;

  const rawUrl = req.url || '/';
  const parsed = new URL(rawUrl, baseOrigin);

  const rewrittenPath = parsed.searchParams.get('__kilnie_path');
  if (rewrittenPath) {
    parsed.searchParams.delete('__kilnie_path');
    parsed.pathname = rewrittenPath.startsWith('/') ? rewrittenPath : `/${rewrittenPath}`;
  }

  return parsed.toString();
}

export async function toWebRequest(req: VercelIncomingMessage): Promise<Request> {
  const method = (req.method || 'GET').toUpperCase();
  const fullUrl = buildWebRequestUrl(req);
  const headers = new Headers();

  for (const [key, value] of Object.entries(req.headers)) {
    if (!key || key.startsWith(':') || value === undefined) continue;
    try {
      if (Array.isArray(value)) {
        for (const item of value) {
          headers.append(key, String(item));
        }
      } else {
        headers.set(key, String(value));
      }
    } catch {
      // Ignore invalid header keys forwarded by upstream proxies
    }
  }

  const rawBody = await readRawRequestBody(req);
  const init: RequestInit = {
    method,
    headers
  };

  if (rawBody !== undefined && method !== 'GET' && method !== 'HEAD') {
    init.body = new Uint8Array(rawBody);
  }

  return new Request(fullUrl, init);
}

export async function sendWebResponse(res: ServerResponse, webRes: Response): Promise<void> {
  res.statusCode = webRes.status;

  const setCookieValues =
    typeof (webRes.headers as any).getSetCookie === 'function'
      ? ((webRes.headers as any).getSetCookie() as string[])
      : [];

  webRes.headers.forEach((value, key) => {
    if (key.toLowerCase() === 'set-cookie') return;
    res.setHeader(key, value);
  });

  if (setCookieValues.length > 0) {
    res.setHeader('set-cookie', setCookieValues);
  }

  if (!webRes.body) {
    res.end();
    return;
  }

  const buffer = Buffer.from(await webRes.arrayBuffer());
  res.end(buffer);
}

export async function handleVercelNodeRequest(
  req: VercelIncomingMessage,
  res: ServerResponse,
  handler: (webRequest: Request) => Promise<Response>
): Promise<void> {
  try {
    const webRequest = await toWebRequest(req);
    const webResponse = await handler(webRequest);
    await sendWebResponse(res, webResponse);
  } catch (err: any) {
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err?.message || 'Internal serverless error' }));
  }
}
