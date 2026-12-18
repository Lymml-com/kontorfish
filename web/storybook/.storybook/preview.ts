import { definePreview } from '@storybook/angular-vite';
import addonMsw from 'msw-storybook-addon';

export default definePreview({
  // Stories mock HTTP with `beforeEach({ msw }) { msw.use(...) }` and the handlers from
  // @kontorfish/<domain>/api-client/mocks. Requests without a handler pass through.
  addons: [addonMsw()],
});
