// The API's internal address: injected by Aspire in development. The fallback is the API's
// own launch profile, for `npm start` next to `dotnet run`. Also read by proxy.conf.mjs.
export const apiBaseUrl =
  process.env['API_BASE_URL'] ?? 'http://localhost:5180';
