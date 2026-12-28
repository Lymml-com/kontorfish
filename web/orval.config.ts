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
        // httpResource functions for reads (the default) plus the HttpClient service.
        retrievalClient: 'both' as const,
      },
    },
  },
});

// Add an entry per domain: its OpenAPI tag and its libs/<domain>/api-client library.
export default defineConfig({
  accounts: domain('Accounts', 'libs/accounts/api-client'),
  authentication: domain('Authentication', 'libs/authentication/api-client'),
  health: domain('Health', 'libs/health/api-client'),
  payees: domain('Payees', 'libs/payees/api-client'),
  preferences: domain('Preferences', 'libs/preferences/api-client'),
  recurringTransactions: domain(
    'RecurringTransactions',
    'libs/recurring-transactions/api-client',
  ),
  transactions: domain('Transactions', 'libs/transactions/api-client'),
});
