import { Route } from '@angular/router';

const loadComponent = () =>
  import('./authentication-page/authentication-page').then(
    (m) => m.AuthenticationPage,
  );

// The app provides AuthenticationStore, because the session matters on every route.
export const authenticationRoutes: Route[] = [
  { path: 'sign-up', loadComponent },
  { path: 'sign-in', loadComponent },
];
