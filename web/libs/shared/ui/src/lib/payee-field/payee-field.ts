import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  linkedSignal,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/** An Account to enter instead of a payee. */
export interface OtherAccountView {
  id: string;
  name: string;
}

/** What a group of suggestions has in common. Its text is the group's name. */
type GroupLabel = 'yourAccounts' | 'payees';

/** An Account or, without an ID, a payee. */
interface Suggestion {
  id?: string;
  name: string;
  /** Among all suggestions, whatever their group. */
  position: number;
}

type PayeeState = 'account' | 'existing' | 'new';

/** The most payees to suggest at once. */
const maxPayees = 8;

/** The text that was entered or, if an Account was typed or picked instead, its ID and no text. */
export interface PayeeValue {
  payee: string;
  otherAccountId?: string;
}

/**
 * A text field for the payee that suggests the `accounts` and, below them, the `payees`. Typing the name of an Account or
 * picking it enters that Account. A saved or picked payee with such a name stays a payee until the User changes the text.
 * An icon says what is entered: an Account, an existing payee or a new one. For a payee, a text says so, too. What an
 * `account` means for saving is up to the form, which puts its hint into this element.
 */
@Component({
  selector: 'kf-payee-field',
  templateUrl: './payee-field.html',
  styleUrl: './payee-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeField {
  /** The text it starts with. */
  readonly initial = input('');
  /** What can be entered instead of a payee. */
  readonly accounts = input<readonly OtherAccountView[]>([]);
  /**
   * The names of the known payees, most recently used first, or `null` if they aren't loaded. Without any and without
   * Accounts, it is an ordinary text field.
   */
  readonly payees = input<readonly string[] | null>(null);

  /** The Account of a saved transfer's other side, which it starts with. It has to be among the `accounts`. */
  readonly saved = input<OtherAccountView | null>(null);

  protected readonly t = injectTranslate(sharedTranslations);

  /** What was typed or picked last, or `null` if it still has the text it started with. */
  private readonly entry = signal<{ text: string; wasTyped: boolean } | null>(
    null,
  );
  private readonly accountId = linkedSignal<string | undefined>(
    () => this.saved()?.id,
  );
  /** The Account that was typed or picked. */
  readonly account = computed(() =>
    this.accounts().find(({ id }) => id === this.accountId()),
  );

  protected readonly initialText = computed(
    () => this.saved()?.name ?? this.initial(),
  );
  /** What the text connects to, or `null` if it is empty or can't be told, because the payees aren't loaded. */
  protected readonly state = computed((): PayeeState | null => {
    if (this.account()) return 'account';
    const key = nameKey(this.entry()?.text ?? this.initialText());
    const payees = this.payees();
    if (key === '' || payees === null) return null;
    return payees.some((name) => nameKey(name) === key) ? 'existing' : 'new';
  });

  protected readonly suggests = computed(
    () => this.accounts().length > 0 || (this.payees() ?? []).length > 0,
  );
  /** Those that have suggestions. */
  protected readonly groups = computed(() => {
    // Text that wasn't typed is complete already, so it would hide the others.
    const entry = this.entry();
    const search = entry?.wasTyped ? nameKey(entry.text) : '';
    const accounts = this.accounts().filter(({ name }) =>
      nameKey(name).includes(search),
    );
    const payees = payeesFor(search, this.payees() ?? []);
    const groups: { label: GroupLabel; suggestions: Suggestion[] }[] = [
      {
        label: 'yourAccounts',
        suggestions: accounts.map(({ id, name }, position) => ({
          id,
          name,
          position,
        })),
      },
      {
        label: 'payees',
        suggestions: payees.map((name, index) => ({
          name,
          position: accounts.length + index,
        })),
      },
    ];
    return groups.filter(({ suggestions }) => suggestions.length > 0);
  });
  private readonly suggestions = computed(() =>
    this.groups().flatMap(({ suggestions }) => suggestions),
  );
  private readonly wantsSuggestions = signal(false);
  protected readonly isOpen = computed(
    () => this.wantsSuggestions() && this.suggestions().length > 0,
  );
  /** The position of the suggestion that Enter picks, or -1 for none. */
  protected readonly active = signal(-1);

  private readonly field =
    viewChild.required<ElementRef<HTMLInputElement>>('field');
  private readonly options = viewChildren<ElementRef<HTMLElement>>('option');

  constructor() {
    afterNextRender(() => {
      // The User may have typed before the app ran in the browser.
      const entered = this.field().nativeElement.value;
      if (entered !== this.initialText()) {
        this.useTyped(entered);
      }
    });
    // What the form is for can be moved to another Account, which changes the ones that are offered.
    effect(() => {
      const entry = this.entry();
      const named = entry?.wasTyped ? this.accountNamed(entry.text) : undefined;
      if (named) this.accountId.set(named.id);
      else if (this.accountId() !== undefined && !this.account()) {
        this.replaceText('');
      }
    });
    afterRenderEffect(() =>
      this.options()[this.active()]?.nativeElement.scrollIntoView({
        block: 'nearest',
      }),
    );
  }

  value(): PayeeValue {
    const account = this.account();
    return account
      ? { payee: '', otherAccountId: account.id }
      : { payee: this.field().nativeElement.value };
  }

  protected onInput(text: string): void {
    this.useTyped(text);
    this.active.set(-1);
    // Who removes the payee doesn't want another one, and the suggestions would cover the button to save.
    this.wantsSuggestions.set(nameKey(text) !== '');
  }

  protected open(): void {
    this.wantsSuggestions.set(true);
  }

  protected close(): void {
    this.wantsSuggestions.set(false);
    this.active.set(-1);
  }

  protected pick({ id, name }: Suggestion): void {
    this.replaceText(name);
    this.accountId.set(id);
  }

  protected press(event: KeyboardEvent): void {
    // Otherwise, it is for the input method, for example to finish a character.
    if (event.isComposing || !this.suggests()) return;
    switch (event.key) {
      case 'ArrowDown':
        this.move(1);
        break;
      case 'ArrowUp':
        this.move(-1);
        break;
      case 'Enter': {
        const suggestion = this.isOpen()
          ? this.suggestions()[this.active()]
          : undefined;
        // Without one, Enter submits the form as in any other field.
        if (!suggestion) return this.close();
        this.pick(suggestion);
        break;
      }
      case 'Escape':
        if (!this.isOpen()) return;
        this.close();
        break;
      default:
        return;
    }
    event.preventDefault();
  }

  private useTyped(text: string): void {
    this.entry.set({ text, wasTyped: true });
    this.accountId.set(this.accountNamed(text)?.id);
  }

  private accountNamed(text: string): OtherAccountView | undefined {
    const key = nameKey(text);
    return this.accounts().find(({ name }) => nameKey(name) === key);
  }

  /** Replaces the text with one that the User didn't type. */
  private replaceText(text: string): void {
    this.field().nativeElement.value = text;
    this.entry.set({ text, wasTyped: false });
    this.accountId.set(undefined);
    this.close();
  }

  /** Goes to the next or previous suggestion, from the last to the first and the other way around. */
  private move(step: 1 | -1): void {
    if (!this.isOpen()) this.open();
    const count = this.suggestions().length;
    if (count === 0) return;
    const active = this.active();
    const from = active === -1 && step === -1 ? 0 : active;
    this.active.set((from + step + count) % count);
  }
}

/** What two names have in common if they are the same, as the API decides it (ADR 0018). */
function nameKey(name: string): string {
  // Exactly what .NET's Trim() removes. JavaScript's trim() also removes U+FEFF, but not U+0085.
  return name
    .replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '')
    .toLowerCase();
}

/** Those that start with the text come before those that only contain it. Otherwise, they keep their order. */
function payeesFor(search: string, payees: readonly string[]): string[] {
  const found = payees.filter((name) => nameKey(name).includes(search));
  const startsWithIt = (name: string) => nameKey(name).startsWith(search);
  return [
    ...found.filter(startsWithIt),
    ...found.filter((name) => !startsWithIt(name)),
  ].slice(0, maxPayees);
}
