import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  injectTranslate,
  nameKey,
  sharedTranslations,
} from '@kontorfish/shared/ui';
import { payeesTranslations } from '../translations/payees.translations';

export interface PayeeView {
  id: string;
  name: string;
  transactionCount: number;
  recurringTransactionCount: number;
}

/** The Workspace's payees in the order given, which can be filtered by name, or why there are none to see. */
@Component({
  selector: 'kf-payee-list',
  imports: [RouterLink],
  templateUrl: './payee-list.html',
  styleUrl: './payee-list.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PayeeList {
  readonly status = input.required<'loading' | 'failed' | 'loaded'>();
  readonly payees = input.required<readonly PayeeView[]>();
  readonly retry = output();

  protected readonly t = injectTranslate(payeesTranslations);
  protected readonly shared = injectTranslate(sharedTranslations);

  protected readonly filter = signal('');
  protected readonly shown = computed(() => {
    const search = nameKey(this.filter());
    return this.payees().filter(({ name }) => nameKey(name).includes(search));
  });

  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    // The User may have typed before the app ran in the browser, and a new field after loading again is empty.
    afterRenderEffect(() =>
      this.filter.set(this.field()?.nativeElement.value ?? ''),
    );
  }
}
