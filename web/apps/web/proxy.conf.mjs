// Dev server only: forwards same-origin /api calls from the browser to the API, as the
// API's reverse proxy does in the container (ADR 0004).
export default {
  '/api': {
    target: process.env['API_BASE_URL'] ?? 'http://localhost:5180',
    secure: false,
  },
};
