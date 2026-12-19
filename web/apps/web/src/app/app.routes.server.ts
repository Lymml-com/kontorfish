import { RenderMode, ServerRoute } from '@angular/ssr';

export const serverRoutes: ServerRoute[] = [
  {
    path: '**',
    renderMode: RenderMode.Server,
    // Pages contain the visitor's data, so neither the browser nor a proxy may keep them.
    headers: { 'Cache-Control': 'no-store' },
  },
];
