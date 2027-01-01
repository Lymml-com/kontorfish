import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  OpenedPayee,
  PayeeMergeOffer,
  PayeesStore,
} from '@kontorfish/payees/data-access';
import {
  injectConfirmMerge,
  PayeeForm,
  PayeeMerge,
  PayeeUnavailable,
} from '@kontorfish/payees/ui';
import {
  answerNotFoundWhen,
  injectReturnAfter,
  openForEachAddress,
} from '@kontorfish/shared/data-access';
import { askWhile } from '@kontorfish/shared/ui';

@Component({
  selector: 'kf-edit-payee-page',
  imports: [PayeeForm, PayeeMerge, PayeeUnavailable],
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
        (chosen)="store.askToMerge(payee, $event)"
        (retry)="store.load()"
      />
    } @else {
      <kf-payee-unavailable
        page="edit"
        [status]="store.openedStatus()"
        (retry)="open()"
      />
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditPayeePage {
  protected readonly store = inject(PayeesStore);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly returnAfter = injectReturnAfter();
  private readonly confirmMerge = injectConfirmMerge();

  protected readonly others = computed(() =>
    this.store.payees().filter(({ id }) => id !== this.store.opened()?.id),
  );

  constructor() {
    openForEachAddress(() => this.open());
    answerNotFoundWhen(() => this.store.openedStatus() === 'missing');
    askWhile(
      this.store.offeredMerge,
      ({ payee, kept }, until) =>
        this.confirmMerge({ payee, kept: kept.name }, until),
      (confirmed, merge) => this.answerMerge(merge, confirmed),
    );
    inject(DestroyRef).onDestroy(() => this.store.unload());
  }

  protected open(): void {
    this.store.open(this.route.snapshot.params['payeeId']);
    this.store.load();
  }

  protected rename({ id, version }: OpenedPayee, name: string): Promise<void> {
    return this.returnToList(id, this.store.rename(id, { name, version }));
  }

  private async answerMerge(
    { payee, kept }: PayeeMergeOffer,
    confirmed: boolean,
  ): Promise<void> {
    if (!confirmed) return this.store.declineMerge();
    await this.returnToList(payee.id, this.store.merge(payee, kept));
  }

  /**
   * Goes to the list, which keeps its period, once it has succeeded, unless the User has opened something else in the
   * meantime.
   */
  private returnToList(id: string, succeeded: Promise<boolean>): Promise<void> {
    const list = this.router.createUrlTree(['/payees'], {
      queryParamsHandling: 'preserve',
    });
    return this.returnAfter(
      succeeded,
      this.router.serializeUrl(list),
      () => this.store.opened()?.id === id,
    );
  }
}
