import { defineConfig } from 'orval';

// One client per domain, each filtered to its OpenAPI tag (ADR 0007, ADR 0008).
const domain = (tag: string, lib: string) => ({
  input: { target: './openapi/kontorfish.json', filters: { tags: [tag] } },
  output: {
    mode: 'tags-split' as const,
    target: `./${lib}/src/lib/generated`,
    schemas: `./${lib}/src/lib/generated/model`,
    client: 'angular' as const,
    clean: true,
    mock: {
      generators: [{ type: 'msw' as const, generateEachHttpStatus: true }],
    },
    override: {
      angular: {
        observeMode: 'body' as const,
      },
    },
  },
});

export default defineConfig({
  health: domain('Health', 'libs/health/api-client'),
});
