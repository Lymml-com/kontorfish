import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { FormDialog } from '../form-dialog/form-dialog';
import { nameKey } from '../name-key/name-key';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/** An Account to enter instead of a payee. */
export interface OtherAccountView {
  id: string;
  name: string;
}

/** A payee that exists. */
export interface PayeeView {
  id: string;
  name: string;
}

/** What a group of suggestions has in common. Its text is the group's name. */
type GroupLabel = 'yourAccounts' | 'payees';

interface Suggestion {
  accountId?: string;
  payeeId?: string;
  name: string;
  /** Among all suggestions, whatever their group. */
  position: number;
}

type PayeeState = 'account' | 'existing' | 'new';

/** The most payees to suggest at once. */
const maxPayees = 8;

/** What was entered, as the API takes it: an existing payee, the name of a new one, an Account or nothing. */
export interface PayeeValue {
  payeeId?: string;
  payeeName?: string;
  otherAccountId?: string;
}

/** The payee that was sent by its ID doesn't exist any more. */
export interface UnknownPayeeView {
  reason: 'unknownPayee';
  payeeId: string;
}

/** Whether a form leaves an error to its payee field. */
export function isUnknownPayee(error: {
  reason: string;
}): error is UnknownPayeeView {
  return error.reason === 'unknownPayee';
}

/**
 * A field for a payee or, by typing its name or picking it, one of the `accounts`. A saved or picked payee with an
 * Account's name stays a payee until the User changes the text. What an `account` means for saving is up to the form,
 * which puts its hint into this element.
 */
@Component({
  selector: 'kf-payee-field',
  templateUrl: './payee-field.html',
  styleUrl: './payee-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeField {
  /** The saved payee that it starts with. */
  readonly initial = input<PayeeView | null>(null);
  /** What can be entered instead of a payee. */
  readonly accounts = input<readonly OtherAccountView[]>([]);
  /**
   * The known payees, most recently used first, or `null` if they aren't loaded. Without any and without Accounts, it is
   * an ordinary text field.
   */
  readonly payees = input<readonly PayeeView[] | null>(null);
  /** The form's errors. The field shows only that its payee is gone, until the User enters another one. */
  readonly errors = input<readonly (UnknownPayeeView | { reason: string })[]>(
    [],
  );

  /** The Account of a saved transfer's other side, which it starts with. It has to be among the `accounts`. */
  readonly saved = input<OtherAccountView | null>(null);

  protected readonly t = injectTranslate(sharedTranslations);

  /** What was typed or picked last, or `null` if it still has the text it started with. */
  private readonly entry = signal<{
    text: string;
    wasTyped: boolean;
    /** Of the payee that was picked, or the saved one if it was typed again. */
    payeeId?: string;
  } | null>(null);
  protected readonly showsError = linkedSignal(() =>
    this.errors().some(isUnknownPayee),
  );
  /** The IDs that the API has rejected, which are never used again. */
  private readonly goneIds = signal<ReadonlySet<string>>(new Set());
  private readonly knownPayees = computed(
    () => this.payees()?.filter(({ id }) => !this.goneIds().has(id)) ?? null,
  );
  private readonly accountId = linkedSignal<string | undefined>(
    () => this.saved()?.id,
  );
  /** The Account that was typed or picked. */
  readonly account = computed(() =>
    this.accounts().find(({ id }) => id === this.accountId()),
  );

  protected readonly initialText = computed(
    () => this.saved()?.name ?? this.initial()?.name ?? '',
  );
  /** The text, with the ID of the payee that it was picked or saved for. */
  private readonly entered = computed(
    (): { text: string; payeeId?: string } =>
      this.entry() ?? { text: this.initialText(), payeeId: this.initial()?.id },
  );
  /**
   * The ID of the payee that was entered, which may be gone. Its name can have changed since, but once the payees are
   * loaded and it isn't among them, only the text counts. While they load again, the text keeps its payee.
   */
  private readonly matchedId = linkedSignal<
    { entered: { text: string; payeeId?: string }; payees: PayeeView[] | null },
    string | undefined
  >({
    source: () => ({ entered: this.entered(), payees: this.knownPayees() }),
    computation: ({ entered, payees }, previous) => {
      const { text, payeeId } = entered;
      if (payees === null) {
        return previous?.source.entered === entered ? previous.value : payeeId;
      }
      const key = nameKey(text);
      return (
        payees.find(({ id }) => id === payeeId) ??
        payees.find(({ name }) => nameKey(name) === key)
      )?.id;
    },
  });
  private readonly isGone = computed(() => {
    const id = this.matchedId();
    return id !== undefined && this.goneIds().has(id);
  });
  /** The ID of the existing payee that was entered. */
  private readonly payeeId = computed((): string | undefined =>
    this.account() || this.isGone() ? undefined : this.matchedId(),
  );
  /** What the text connects to, or `null` if it is empty or can't be told, because the payees aren't loaded. */
  protected readonly state = computed((): PayeeState | null => {
    if (this.account()) return 'account';
    if (nameKey(this.entered().text) === '') return null;
    if (this.knownPayees() === null && !this.isGone()) return null;
    return this.payeeId() === undefined ? 'new' : 'existing';
  });

  protected readonly suggests = computed(
    () => this.accounts().length > 0 || (this.knownPayees() ?? []).length > 0,
  );
  /** Those that have suggestions. */
  protected readonly groups = computed(() => {
    // Text that wasn't typed is complete already, so it would hide the others.
    const entry = this.entry();
    const search = entry?.wasTyped ? nameKey(entry.text) : '';
    const accounts = this.accounts().filter(({ name }) =>
      nameKey(name).includes(search),
    );
    const payees = payeesFor(search, this.knownPayees() ?? []);
    const groups: { label: GroupLabel; suggestions: Suggestion[] }[] = [
      {
        label: 'yourAccounts',
        suggestions: accounts.map(({ id, name }, position) => ({
          accountId: id,
          name,
          position,
        })),
      },
      {
        label: 'payees',
        suggestions: payees.map(({ id, name }, index) => ({
          payeeId: id,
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
    // A payee can have the same name as an Account, so the text alone doesn't tell every change.
    const forget = inject(FormDialog, { optional: true })?.alsoCount(() =>
      this.isOtherThanSaved(),
    );
    if (forget) inject(DestroyRef).onDestroy(forget);
    afterNextRender(() => {
      // The User may have typed before the app ran in the browser.
      const entered = this.field().nativeElement.value;
      if (entered !== this.initialText()) {
        this.useTyped(entered);
      }
    });
    // The errors are cleared before the form is saved again.
    effect(() => {
      const ids = this.errors()
        .filter(isUnknownPayee)
        .map(({ payeeId }) => payeeId);
      if (ids.length > 0) {
        this.goneIds.update((gone) => new Set([...gone, ...ids]));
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
    if (account) return { otherAccountId: account.id };
    const payeeId = this.payeeId();
    if (payeeId !== undefined) return { payeeId };
    const payeeName = this.field().nativeElement.value;
    return nameKey(payeeName) === '' ? {} : { payeeName };
  }

  private isOtherThanSaved(): boolean {
    const entry = this.entry();
    if (!entry) return false;
    return (
      this.account()?.id !== this.saved()?.id ||
      entry.payeeId !== this.initial()?.id
    );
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

  protected pick({ accountId, payeeId, name }: Suggestion): void {
    this.replaceText(name, payeeId);
    this.accountId.set(accountId);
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
    const saved = this.initial();
    this.setEntry({
      text,
      wasTyped: true,
      payeeId: text === saved?.name ? saved.id : undefined,
    });
    this.accountId.set(this.accountNamed(text)?.id);
  }

  private setEntry(entry: NonNullable<ReturnType<typeof this.entry>>): void {
    this.entry.set(entry);
    this.showsError.set(false);
  }

  private accountNamed(text: string): OtherAccountView | undefined {
    const key = nameKey(text);
    return this.accounts().find(({ name }) => nameKey(name) === key);
  }

  /** Replaces the text with one that the User didn't type. */
  private replaceText(text: string, payeeId?: string): void {
    this.field().nativeElement.value = text;
    this.setEntry({ text, wasTyped: false, payeeId });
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

/** Those that start with the text come before those that only contain it. Otherwise, they keep their order. */
function payeesFor(search: string, payees: readonly PayeeView[]): PayeeView[] {
  const found = payees.filter(({ name }) => nameKey(name).includes(search));
  const startsWithIt = ({ name }: PayeeView) =>
    nameKey(name).startsWith(search);
  return [
    ...found.filter(startsWithIt),
    ...found.filter((payee) => !startsWithIt(payee)),
  ].slice(0, maxPayees);
}
