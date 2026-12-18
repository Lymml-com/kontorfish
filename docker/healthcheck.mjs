// Container health check: the API's own health and an SSR page, both through the API's port.
const port = (process.env.ASPNETCORE_HTTP_PORTS ?? '8080').split(';')[0];
const base = `http://127.0.0.1:${port}`;

for (const path of ['/api/health', '/']) {
  try {
    const response = await fetch(base + path, { signal: AbortSignal.timeout(4000) });
    if (!response.ok) {
      console.error(`${path}: HTTP ${response.status}`);
      process.exit(1);
    }
  } catch (error) {
    console.error(`${path}: ${error.message}`);
    process.exit(1);
  }
}
