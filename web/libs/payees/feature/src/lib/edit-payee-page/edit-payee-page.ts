import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import {
  OpenedPayee,
  PayeeMergeOffer,
  PayeesStore,
} from '@kontorfish/payees/data-access';
import {
  MergeConfirmation,
  PayeeForm,
  PayeeMerge,
  PayeeUnavailable,
} from '@kontorfish/payees/ui';
import {
  answerNotFoundWhen,
  injectReturnAfter,
  openForEachAddress,
} from '@kontorfish/shared/data-access';

@Component({
  selector: 'kf-edit-payee-page',
  imports: [MergeConfirmation, PayeeForm, PayeeMerge, PayeeUnavailable],
  template: `
    @if (store.opened(); as payee) {
      <kf-payee-form
        [name]="payee.name"
        [errors]="store.editErrors()"
        [saving]="store.saving()"
        (submitted)="rename(payee, $event)"
      />
      <kf-payee-merge
        [name]="payee.name"
        [status]="store.status()"
        [others]="others()"
        [errors]="store.mergeErrors()"
        [saving]="store.saving()"
        (chosen)="askToMerge(payee, $event)"
        (retry)="store.load()"
      />
      @if (asked() ?? store.offeredMerge(); as merge) {
        <kf-merge-confirmation
          [payee]="merge.payee"
          [kept]="merge.kept.name"
          (answered)="answerMerge(merge, $event)"
        />
      }
    } @else {
      <kf-payee-unavailable [status]="store.openedStatus()" (retry)="open()" />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditPayeePage {
  protected readonly store = inject(PayeesStore);
  private readonly route = inject(ActivatedRoute);
  private readonly returnAfter = injectReturnAfter();

  protected readonly others = computed(() =>
    this.store.payees().filter(({ id }) => id !== this.store.opened()?.id),
  );
  /** The merge that the User has chosen and is asked to confirm. */
  protected readonly asked = signal<PayeeMergeOffer | null>(null);
  private readonly form = viewChild(PayeeForm);

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }

  protected open(): void {
    this.asked.set(null);
    this.store.open(this.route.snapshot.params['payeeId']);
    this.store.load();
  }

  protected rename({ id, version }: OpenedPayee, name: string): Promise<void> {
    return this.returnToList(id, this.store.rename(id, { name, version }));
  }

  protected askToMerge({ id }: OpenedPayee, keptId: string): void {
    const find = (id: string) =>
      this.store.payees().find((payee) => payee.id === id);
    const [payee, kept] = [find(id), find(keptId)];
    if (payee && kept) this.asked.set({ payee, kept });
    // Only the kept one comes from the list, so this one is gone, and loading it again says so.
    else this.open();
  }

  protected async answerMerge(
    { payee, kept }: PayeeMergeOffer,
    confirmed: boolean,
  ): Promise<void> {
    const wasOffered = !this.asked();
    this.asked.set(null);
    if (confirmed) {
      await this.returnToList(payee.id, this.store.merge(payee, kept));
    } else if (wasOffered) {
      this.store.declineMerge();
      this.form()?.focusSave();
    }
  }

  /** Goes to the list once it has succeeded, unless the User has opened something else in the meantime. */
  private returnToList(id: string, succeeded: Promise<boolean>): Promise<void> {
    return this.returnAfter(
      succeeded,
      '/payees',
      () => this.store.opened()?.id === id,
    );
  }
}
