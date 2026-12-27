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
import { injectTranslate } from '@kontorfish/shared/ui';
import { transactionsTranslations } from '../translations/transactions.translations';

/** An Account to pick instead of a payee. */
export interface OtherAccountView {
  id: string;
  name: string;
}

/** The text that was entered or, if an Account was picked instead, its ID and no text. */
export interface PayeeValue {
  payee: string;
  otherAccountId?: string;
}

/**
 * A text field for the payee that suggests `accounts` as the User types. Only picking one makes the transaction a
 * transfer; typing its name doesn't, and typing after picking one is a payee again.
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
  /** To pick from. Without any, it is an ordinary text field. */
  readonly accounts = input<readonly OtherAccountView[]>([]);

  /** The Account of a saved transfer's other side, which is picked at first. It has to be among the `accounts`. */
  readonly saved = input<OtherAccountView | null>(null);

  protected readonly t = injectTranslate(transactionsTranslations);

  private readonly text = signal('');
  private readonly pickedId = linkedSignal<string | undefined>(
    () => this.saved()?.id,
  );
  protected readonly picked = computed(() =>
    this.accounts().find(({ id }) => id === this.pickedId()),
  );

  protected readonly suggests = computed(() => this.accounts().length > 0);
  protected readonly suggestions = computed(() => {
    // An Account's own name would only suggest the one that is picked already, and a saved payee usually none.
    const search =
      this.picked() || this.text() === this.initial()
        ? ''
        : this.text().trim().toLowerCase();
    return this.accounts().filter(({ name }) =>
      name.toLowerCase().includes(search),
    );
  });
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
      // The User may have replaced the saved Account before the app ran in the browser.
      const entered = this.field().nativeElement.value;
      if (this.picked() && entered !== this.picked()?.name) {
        this.pickedId.set(undefined);
      }
    });
    effect(() => {
      // The transaction was moved to the Account that was picked, or to one in another currency.
      if (this.pickedId() !== undefined && !this.picked()) this.enter('');
    });
    afterRenderEffect(() =>
      this.options()[this.active()]?.nativeElement.scrollIntoView({
        block: 'nearest',
      }),
    );
  }

  value(): PayeeValue {
    const picked = this.picked();
    // Not from the signal, which misses what was entered before the app ran in the browser.
    return picked
      ? { payee: '', otherAccountId: picked.id }
      : { payee: this.field().nativeElement.value };
  }

  protected type(text: string): void {
    this.text.set(text);
    this.pickedId.set(undefined);
    this.active.set(-1);
    this.wantsSuggestions.set(text.trim() !== '');
  }

  protected open(): void {
    this.text.set(this.field().nativeElement.value);
    this.wantsSuggestions.set(true);
  }

  protected close(): void {
    this.wantsSuggestions.set(false);
    this.active.set(-1);
  }

  protected pick({ id, name }: OtherAccountView): void {
    this.enter(name);
    this.pickedId.set(id);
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

  private enter(text: string): void {
    this.field().nativeElement.value = text;
    this.text.set(text);
    this.pickedId.set(undefined);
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
