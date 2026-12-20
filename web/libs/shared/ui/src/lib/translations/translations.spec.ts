import { ApplicationInitStatus, DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  defineTranslations,
  injectTranslate,
  Language,
  provideTranslations,
} from './translations';

const greetings = defineTranslations('greetings', {
  en: async () => ({ default: { hello: 'Hello {{ name }}, {{name}}!' } }),
  de: async () => ({ default: { hello: 'Hallo {{ name }}, {{name}}!' } }),
});

describe('translations', () => {
  async function start(language: Language) {
    TestBed.configureTestingModule({
      providers: [provideTranslations(() => language, greetings)],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
    return TestBed.runInInjectionContext(() => injectTranslate(greetings));
  }

  it.each([
    ['en', 'Hello Kim, Kim!'],
    ['de', 'Hallo Kim, Kim!'],
  ] as const)(
    'are shown in %s once the app has started',
    async (language, text) => {
      const t = await start(language);

      expect(t('hello', { name: 'Kim' })).toBe(text);
      expect(TestBed.inject(DOCUMENT).documentElement.lang).toBe(language);
    },
  );

  it('show what a User entered as it is, even if it looks like a placeholder', async () => {
    const t = await start('en');

    expect(t('hello', { name: '{{ name }} $&' })).toBe(
      'Hello {{ name }} $&, {{ name }} $&!',
    );
  });
});
