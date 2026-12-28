import preview from '#storybook/preview';
import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { applicationConfig, StoryContext } from '@storybook/angular-vite';
import { expect, fireEvent, fn, screen, waitFor } from 'storybook/test';
import { recurringTransactionsTranslations } from '../translations/recurring-transactions.translations';
import { ApplyToChoice, injectAskApplyTo } from './apply-to-dialog';

/** Opens the dialog the way a form does, whose button is disabled until the question comes. */
@Component({
  selector: 'kf-apply-to-story',
  template: `
    <button type="button" #one (click)="ask(1, one)">Ask about one</button>
    <button type="button" #many (click)="many.disabled = true; askLater(many)">
      Ask about many
    </button>
    <button type="button" #account (click)="ask(3, account, true)">
      Ask with an Account
    </button>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class ApplyToStory {
  readonly chosen = output<ApplyToChoice | undefined>();
  private readonly askApplyTo = injectAskApplyTo();

  protected async ask(
    transactionCount: number,
    button: HTMLButtonElement,
    changesOtherAccount = false,
  ): Promise<void> {
    this.chosen.emit(
      await this.askApplyTo({ transactionCount, changesOtherAccount }, () =>
        button.focus(),
      ),
    );
  }

  protected askLater(button: HTMLButtonElement): void {
    setTimeout(() => {
      button.disabled = false;
      void this.ask(3, button);
    }, 50);
  }
}

const providers = (language: 'en' | 'de') =>
  applicationConfig({
    providers: [
      provideTranslations(
        () => language,
        sharedTranslations,
        recurringTransactionsTranslations,
      ),
    ],
  });

const meta = preview.meta({
  title: 'RecurringTransactions/ApplyToDialog',
  component: ApplyToStory,
  args: { chosen: fn() },
});

/** The CDK reads the `keyCode`, which `userEvent` leaves at 0 for this key. */
const pressEscape = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
    keyCode: 27,
  });

const closed = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

export const Choices = meta.story({
  decorators: [providers('en')],
  play: async ({ args, canvas, userEvent }) => {
    const ask = canvas.getByRole('button', { name: 'Ask about many' });
    for (const [name, choice] of [
      ['Only future ones', 'future'],
      ['All', 'all'],
      ['Cancel', undefined],
    ] as const) {
      await userEvent.click(ask);
      const dialog = await screen.findByRole('dialog', {
        name: 'Which transactions should change?',
      });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      await expect(dialog).toHaveAccessibleDescription(
        '3 transactions that already exist can change, too. “All” also overwrites transactions that you corrected by hand, and a new amount changes past balances. For transfers, a new amount, title or description also changes the transaction in the other Account and overwrites what you corrected by hand there. A new payee changes no transfers.',
      );

      await userEvent.click(screen.getByRole('button', { name }));
      await closed();
      await expect(args.chosen).toHaveBeenLastCalledWith(choice);
      await expect(ask).toHaveFocus();
    }
  },
});

const accountChanges = {
  en: [
    'Which transactions should change?',
    'A new payee changes no transfers. Whatever you choose, your change to “Payee” applies only to future transactions, because it involves one of your Accounts.',
  ],
  de: [
    'Welche Transaktionen sollen sich ändern?',
    'Ein neuer Zahlungspartner ändert Umbuchungen nicht. Deine Änderung bei „Zahlungspartner“ gilt in jedem Fall nur für zukünftige Transaktionen, weil eines deiner Konten beteiligt ist.',
  ],
};

const accountChangesIn = (language: 'en' | 'de') => ({
  decorators: [providers(language)],
  play: async ({
    canvas,
    userEvent,
  }: Pick<StoryContext, 'canvas' | 'userEvent'>) => {
    const [name, description] = accountChanges[language];
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ask with an Account' }),
    );
    const dialog = await screen.findByRole('dialog', { name });
    await expect(dialog).toHaveAccessibleDescription(
      expect.stringMatching(/^3 .+/),
    );
    await expect(dialog).toHaveAccessibleDescription(
      expect.stringContaining(description),
    );
    await pressEscape();
    await closed();
  },
});

/** The change adds, replaces or removes an Account, which never affects existing transactions. */
export const AccountChanges = meta.story(accountChangesIn('en'));

export const AccountChangesInGerman = meta.story(accountChangesIn('de'));

/** The focus starts on the harmless choice, stays in the dialog and returns afterwards. */
export const Keyboard = meta.story({
  decorators: [providers('en')],
  play: async ({ args, canvas, userEvent }) => {
    const ask = canvas.getByRole('button', { name: 'Ask about many' });
    ask.focus();
    await userEvent.keyboard('{Enter}');
    const future = await screen.findByRole('button', {
      name: 'Only future ones',
    });
    const all = screen.getByRole('button', { name: 'All' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    await waitFor(() => expect(future).toHaveFocus());

    for (const next of [all, cancel, future]) {
      await userEvent.tab();
      await expect(next).toHaveFocus();
    }
    await userEvent.tab({ shift: true });
    await expect(cancel).toHaveFocus();

    await pressEscape();
    await closed();
    await expect(args.chosen).toHaveBeenLastCalledWith(undefined);
    await expect(ask).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Only future ones' }),
      ).toHaveFocus(),
    );
    await userEvent.tab();
    await userEvent.keyboard('{Enter}');
    await closed();
    await expect(args.chosen).toHaveBeenLastCalledWith('all');
  },
});

export const ClickOutside = meta.story({
  decorators: [providers('en')],
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ask about many' }),
    );
    await screen.findByRole('dialog');
    const backdrop = document.querySelector('.cdk-overlay-backdrop');
    await userEvent.click(backdrop as Element);

    await closed();
    await expect(args.chosen).toHaveBeenLastCalledWith(undefined);
  },
});

export const OneTransactionInGerman = meta.story({
  decorators: [providers('de')],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole('button', { name: 'Ask about one' }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: 'Welche Transaktionen sollen sich ändern?',
    });
    await expect(dialog).toHaveAccessibleDescription(
      '1 Transaktion, die es schon gibt, kann sich auch ändern. „Alle“ überschreibt auch Transaktionen, die du von Hand korrigiert hast, und ein neuer Betrag ändert vergangene Kontostände. Bei Umbuchungen ändert ein neuer Betrag, ein neuer Titel oder eine neue Beschreibung auch die Transaktion im anderen Konto und überschreibt, was du dort von Hand korrigiert hast. Ein neuer Zahlungspartner ändert Umbuchungen nicht.',
    );
    for (const name of ['Nur zukünftige', 'Alle', 'Abbrechen']) {
      await expect(screen.getByRole('button', { name })).toBeVisible();
    }
    await pressEscape();
    await closed();
  },
});
