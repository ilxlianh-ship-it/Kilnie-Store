import { handleApiRequest, resolveRuntimeKilnieEnv } from './_kilnieApi.mjs';

export default {
  async fetch(request) {
    try {
      return await handleApiRequest(request, resolveRuntimeKilnieEnv());
    } catch (err) {
      return new Response(
        JSON.stringify({
          error: err?.message || 'Internal serverless error'
        }),
        {
          status: 500,
          headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store'
          }
        }
      );
    }
  }
};
