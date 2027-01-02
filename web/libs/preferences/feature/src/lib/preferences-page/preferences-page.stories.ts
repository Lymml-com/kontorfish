import preview from '#storybook/preview';
import { signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import {
  getGetPreferencesMockHandler,
  getSavePreferencesMockHandler204,
  getSavePreferencesMockHandler400,
} from '@kontorfish/preferences/api-client/mocks';
import {
  PreferencesStatus,
  PreferencesStore,
} from '@kontorfish/preferences/data-access';
import { preferencesTranslations } from '@kontorfish/preferences/ui';
import {
  AUTOMATIC_CURRENCY_DISPLAY,
  AUTOMATIC_CURRENCY_POSITION,
  AUTOMATIC_DATE_FORMAT,
  AUTOMATIC_LANGUAGE,
  AUTOMATIC_NUMBER_FORMAT,
  AUTOMATIC_TIME_ZONE,
  LOAD_PAGE,
  provideApi,
} from '@kontorfish/shared/data-access';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, moduleMetadata } from '@storybook/angular-vite';
import { delay, http, HttpResponse } from 'msw';
import { expect, fn, waitFor } from 'storybook/test';
import { PreferencesPage } from './preferences-page';

/** Stands in for PreferencesStore before it has loaded anything. */
const fakeStore = (status: PreferencesStatus) => ({
  status: signal(status).asReadonly(),
  preferences: signal(undefined).asReadonly(),
  open: fn(),
  load: fn(),
});

const withFakeStore = (store: ReturnType<typeof fakeStore>) =>
  moduleMetadata({
    providers: [{ provide: PreferencesStore, useValue: store }],
  });

const loadPage = fn();

const meta = preview.meta({
  title: 'Preferences/PreferencesPage',
  component: PreferencesPage,
  decorators: [
    applicationConfig({
      providers: [
        provideRouter([]),
        provideApi(),
        provideTranslations(
          () => 'en',
          sharedTranslations,
          preferencesTranslations,
        ),
        { provide: AUTOMATIC_LANGUAGE, useValue: 'de' },
        { provide: AUTOMATIC_NUMBER_FORMAT, useValue: 'apostrophePoint' },
        { provide: AUTOMATIC_CURRENCY_POSITION, useValue: 'after' },
        { provide: AUTOMATIC_CURRENCY_DISPLAY, useValue: 'code' },
        { provide: AUTOMATIC_DATE_FORMAT, useValue: 'dayMonthYearSlash' },
        { provide: AUTOMATIC_TIME_ZONE, useValue: signal('Africa/Lagos') },
        { provide: LOAD_PAGE, useValue: loadPage },
      ],
    }),
  ],
  beforeEach: () => {
    loadPage.mockClear();
  },
});

export const Loading = meta.story({
  decorators: [withFakeStore(fakeStore('loading'))],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole('heading', { name: 'Preferences' }),
    ).toBeVisible();
    await expect(canvas.getByRole('status')).toHaveTextContent('Loading');
  },
});

const failedStore = fakeStore('failed');

export const LoadFailed = meta.story({
  decorators: [withFakeStore(failedStore)],
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('alert')).toHaveTextContent(
      "Your Preferences couldn't be loaded.",
    );
    await userEvent.click(canvas.getByRole('button', { name: 'Try again' }));

    await expect(failedStore.load).toHaveBeenCalledOnce();
  },
});

/** Like the next one, the real store against the API mocked at the HTTP level. */
export const Saved = meta.story({
  decorators: [moduleMetadata({ providers: [PreferencesStore] })],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetPreferencesMockHandler({
        language: 'en',
        numberFormat: 'spaceComma',
        currencyPosition: 'before',
        currencyDisplay: 'symbol',
        dateFormat: 'yearMonthDay',
        timeZone: 'Asia/Tokyo',
        firstDayOfWeek: 'sunday',
      }),
      getSavePreferencesMockHandler204(),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const language = await canvas.findByLabelText('Language');
    await expect(language).toHaveDisplayValue('English');
    const numberFormat = canvas.getByLabelText('Number format');
    await expect(numberFormat).toHaveValue('spaceComma');
    await userEvent.selectOptions(numberFormat, "Automatic (1'234.56)");
    const currencyPosition = canvas.getByLabelText('Currency position');
    await expect(currencyPosition).toHaveValue('before');
    await userEvent.selectOptions(
      currencyPosition,
      'Automatic (After the amount)',
    );
    const currencyDisplay = canvas.getByLabelText('Show currency as');
    await expect(currencyDisplay).toHaveValue('symbol');
    await userEvent.selectOptions(currencyDisplay, 'Automatic (Code: EUR)');
    const dateFormat = canvas.getByLabelText('Date format');
    await expect(dateFormat).toHaveValue('yearMonthDay');
    await userEvent.selectOptions(dateFormat, 'Automatic (31/12/2026)');

    await expect(canvas.getByLabelText('First day of the week')).toHaveValue(
      'sunday',
    );

    const timeZone = canvas.getByLabelText('Time zone');
    await expect(timeZone).toHaveValue('Asia/Tokyo (UTC+9)');
    await expect(timeZone).toHaveAccessibleDescription(
      /On this device, “Automatic” is Africa\/Lagos/,
    );
    await userEvent.clear(timeZone);

    await userEvent.selectOptions(language, 'Automatic (Deutsch)');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await waitFor(() => expect(loadPage).toHaveBeenCalledOnce());
  },
});

/** A city alone isn't a time zone. What else was chosen stays. */
export const Rejected = meta.story({
  decorators: [moduleMetadata({ providers: [PreferencesStore] })],
  beforeEach: ({ msw }) => {
    msw.use(
      getGetPreferencesMockHandler({
        language: 'automatic',
        numberFormat: 'automatic',
        currencyPosition: 'automatic',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
        timeZone: 'automatic',
        firstDayOfWeek: 'monday',
      }),
      getSavePreferencesMockHandler400({
        errors: [
          {
            pointer: '#/timeZone',
            code: 'timeZone.unknown',
            params: {},
            detail: 'Only for developers.',
          },
        ],
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const language = await canvas.findByLabelText('Language');
    await userEvent.selectOptions(language, 'Deutsch');
    const timeZone = canvas.getByLabelText('Time zone');
    await userEvent.type(timeZone, 'Rome');
    await userEvent.click(canvas.getByRole('button', { name: 'Save' }));

    await expect(await canvas.findByRole('alert')).toHaveTextContent(
      "Kontorfish doesn't know this time zone.",
    );
    await expect(language).toHaveDisplayValue('Deutsch');
    await expect(timeZone).toHaveValue('Rome');
    await expect(loadPage).not.toHaveBeenCalled();
  },
});

const requested = fn();

/** With the keyboard. What is submitted again before the API has answered isn't sent. */
export const FocusAfterFailure = meta.story({
  decorators: [moduleMetadata({ providers: [PreferencesStore] })],
  beforeEach: ({ msw }) => {
    requested.mockClear();
    msw.use(
      getGetPreferencesMockHandler({
        language: 'automatic',
        numberFormat: 'automatic',
        currencyPosition: 'automatic',
        currencyDisplay: 'automatic',
        dateFormat: 'automatic',
        timeZone: 'automatic',
        firstDayOfWeek: 'monday',
      }),
      http.put('*/api/preferences', async () => {
        requested();
        // Long enough for the browser to take the focus from a disabled button.
        await delay(100);
        return new HttpResponse(null, { status: 500 });
      }),
    );
  },
  play: async ({ canvas, userEvent }) => {
    const save = await canvas.findByRole('button', { name: 'Save' });
    save.focus();
    await userEvent.keyboard('{Enter}{Enter}');

    await expect(await canvas.findByRole('alert')).toBeVisible();
    await expect(save).toHaveFocus();
    await expect(requested).toHaveBeenCalledOnce();
  },
});
