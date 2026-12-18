// Dev server only: forwards same-origin /api calls from the browser to the API, as the
// API's reverse proxy does in the container (ADR 0004).
import { apiBaseUrl } from './src/api-base-url.mts';

export default {
  '/api': {
    target: apiBaseUrl,
    secure: false,
  },
};
