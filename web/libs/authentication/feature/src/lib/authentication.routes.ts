import { Route } from '@angular/router';
import { AuthenticationStore } from '@kontorfish/authentication/data-access';
import { SignUpPage } from './sign-up-page/sign-up-page';

// The route provides the store, not the page, so stories and tests can provide a fake.
export const authenticationRoutes: Route[] = [
  { path: 'sign-up', component: SignUpPage, providers: [AuthenticationStore] },
];
