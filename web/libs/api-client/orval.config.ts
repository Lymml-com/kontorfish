import { defineConfig } from 'orval';

// Generates the Angular client and MSW handlers from the API's build-time OpenAPI document (ADR 0007).
// Run through `npm run contract:generate`; never edit the output by hand.
export default defineConfig({
  kontorfish: {
    input: { target: './openapi/kontorfish.json' },
    output: {
      mode: 'tags-split',
      target: './src/lib/generated/endpoints',
      schemas: './src/lib/generated/model',
      client: 'angular',
      clean: true,
      mock: {
        generators: [{ type: 'msw', generateEachHttpStatus: true }],
      },
      override: {
        angular: {
          observeMode: 'body',
          baseUrl: { apiId: 'kontorfish' },
        },
      },
    },
  },
});
