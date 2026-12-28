import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  distinctMessages,
  injectInputErrorMessage,
  injectTranslate,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { PayeeError } from '../payee-error';
import { payeesTranslations } from '../translations/payees.translations';

/** A payee that can be kept. */
export interface KeptPayeeView {
  id: string;
  name: string;
}

/** The choice of the payee that this one is merged into. It only says which one was chosen; confirming is up to the page. */
@Component({
  selector: 'kf-payee-merge',
  templateUrl: './payee-merge.html',
  styleUrl: './payee-merge.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeMerge {
  /** The name of the payee that would disappear. */
  readonly name = input.required<string>();
  /** Whether the `others` are loaded. */
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  /** All payees of the Workspace but this one, in the order given. */
  readonly others = input.required<readonly KeptPayeeView[]>();
  /** Why nothing was merged. */
  readonly errors = input<readonly PayeeError[]>([]);
  readonly saving = input(false);
  /** The ID of the payee to keep. */
  readonly chosen = output<string>();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);
  private readonly inputErrorMessage =
    injectInputErrorMessage(payeesTranslations);

  /** Kept here, too, because the field is a new one after the list was loaded again. */
  protected readonly chosenId = signal('');
  /** Until there are other errors, which it must not hide. */
  private readonly nothingChosen = linkedSignal({
    source: this.errors,
    computation: () => false,
  });
  private readonly choice = viewChild<ElementRef<HTMLSelectElement>>('choice');

  protected readonly busy = computed(
    () => this.saving() || this.status() !== 'loaded',
  );

  protected readonly messages = computed(() =>
    this.nothingChosen()
      ? [this.t('noKeptPayee')]
      : distinctMessages(this.errors(), (error) =>
          error.reason === 'invalidInput'
            ? this.inputErrorMessage(error)
            : this.t(`mergeError.${error.reason}`),
        ),
  );

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
  }

  protected choose(id: string): void {
    this.chosenId.set(id);
    this.nothingChosen.set(false);
  }

  protected submit(): void {
    if (this.busy()) return;
    // From the element, because the User may have chosen before the app ran in the browser.
    const id = this.choice()?.nativeElement.value ?? '';
    this.choose(id);
    if (id) this.chosen.emit(id);
    else this.nothingChosen.set(true);
  }
}
