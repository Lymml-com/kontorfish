import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OtherAccountView } from '../payee-field/payee-field';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/** Where the money of a transfer goes to or comes from, which leads to that Account. */
@Component({
  selector: 'kf-other-account',
  imports: [RouterLink],
  template: `
    @let goesTo = amount() < 0;
    <span
      role="img"
      [attr.aria-label]="shared(goesTo ? 'transferTo' : 'transferFrom')"
      >{{ goesTo ? '→' : '←' }}</span>&nbsp;<a
      [routerLink]="['/accounts', account().id]"
      >{{ account().name }}</a
    >
  `,
  styles: `
    /* A list that cuts off long names sets it to move the outline inside. */
    a:focus-visible {
      outline-offset: var(--other-account-outline-offset, revert);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OtherAccount {
  readonly account = input.required<OtherAccountView>();
  /** The amount of the side that is shown, not the other Account's: negative if the money goes there. */
  readonly amount = input.required<number>();

  protected readonly shared = injectTranslate(sharedTranslations);
}
