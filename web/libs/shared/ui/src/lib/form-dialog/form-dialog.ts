import { DialogRef } from '@angular/cdk/dialog';
import { hasModifierKey } from '@angular/cdk/keycodes';
import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  input,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { injectConfirm } from '../confirmation/confirmation';
import { injectDialogIds, injectOpenDialog } from '../dialog/dialog';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

/**
 * How every dialog with a form looks and closes. Its content is the form, which is there only once `status` is
 * `loaded`. Until then, the dialog says what is going on. Open it with `injectOpenFormDialog`.
 *
 * It asks before it drops changes, which it finds itself by comparing the form's fields with their starting values. So
 * these have to be attributes (`[attr.value]`), not properties. For what a field's text doesn't tell, see `alsoCount`.
 */
@Component({
  selector: 'kf-form-dialog',
  template: `
    <h2 [id]="ids.title">{{ heading() }}</h2>
    <p [id]="ids.description" class="description">{{ description() }}</p>
    <ng-content />
    @if (status() !== 'loaded') {
      @if (status() === 'loading') {
        <p role="status">{{ t('loading') }}</p>
      } @else {
        <p class="error" role="alert">{{ t('formLoadFailed') }}</p>
      }
      <div class="answers">
        @if (status() !== 'loading') {
          <button type="button" (click)="retry.emit()">
            {{ t('tryAgain') }}
          </button>
        }
        <button type="button" (click)="cancel()">{{ t('cancel') }}</button>
      </div>
    }
  `,
  styleUrls: ['../dialog/dialog.scss', './form-dialog.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FormDialog {
  readonly heading = input.required<string>();
  /** What the form is about, such as the title of the edited transaction. */
  readonly description = input.required<string>();
  /** Of what the form needs before it can be shown. */
  readonly status = input.required<
    'loading' | 'missing' | 'failed' | 'loaded'
  >();
  /** A request to save is running, so the User can't close the dialog. */
  readonly saving = input(false);
  readonly retry = output();

  protected readonly t = injectTranslate(sharedTranslations);
  protected readonly ids = injectDialogIds();
  private readonly dialog = inject(DialogRef);
  private readonly confirm = injectConfirm();
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly otherChanges = new Set<() => boolean>();
  /** The link that the User has agreed to follow. */
  private followed: Element | null = null;

  constructor() {
    this.dialog.keydownEvents
      .pipe(takeUntilDestroyed())
      .subscribe((event) => this.press(event));
    this.dialog.backdropClick
      .pipe(takeUntilDestroyed())
      .subscribe(() => void this.cancel());
    // While capturing, so that it comes before the `RouterLink`.
    this.host.addEventListener('click', (event) => this.click(event), true);

    // "Try again" and "Cancel" go away once the form is there, and would take the focus with them.
    afterRenderEffect(() => {
      this.status();
      this.keepFocus();
    });
  }

  /**
   * Closes the dialog without saving, for Escape, a click outside and the form's own "Cancel". If something was changed,
   * it asks first.
   */
  async cancel(): Promise<void> {
    if (await this.mayLeave()) this.dialog.close();
  }

  /** Adds a check for a change that a field's text doesn't show. Returns a function that removes it. */
  alsoCount(isChanged: () => boolean): () => void {
    this.otherChanges.add(isChanged);
    return () => this.otherChanges.delete(isChanged);
  }

  private async mayLeave(): Promise<boolean> {
    if (this.saving()) return false;
    if (!this.isChanged()) return true;
    const discards = await this.confirm({
      question: this.t('discardQuestion'),
      explanation: [this.t('discardExplanation')],
      confirmLabel: this.t('discard'),
      cancelLabel: this.t('keepEditing'),
    });
    // A click outside took the focus from the form before the question opened.
    if (!discards) this.keepFocus();
    return discards;
  }

  /** Moves the focus to the dialog if it isn't inside. */
  private keepFocus(): void {
    const container = this.host.closest<HTMLElement>('[role=dialog]');
    if (!container?.contains(document.activeElement)) container?.focus();
  }

  private isChanged(): boolean {
    const fields = this.host.querySelectorAll<Field>('input, select, textarea');
    return (
      [...fields].some(isFieldChanged) ||
      [...this.otherChanges].some((isChanged) => isChanged())
    );
  }

  /** A link in the form leaves the page, and with it the dialog. One that opens a new tab doesn't. */
  private click(event: MouseEvent): void {
    const link = (event.target as Element).closest<HTMLAnchorElement>(
      'a[href]',
    );
    if (!link || link === this.followed) return;
    const { ctrlKey, metaKey, shiftKey, altKey } = event;
    const opensElsewhere =
      ctrlKey || metaKey || shiftKey || altKey || link.target === '_blank';
    if (opensElsewhere || (!this.saving() && !this.isChanged())) return;
    event.preventDefault();
    event.stopPropagation();
    void this.askToFollow(link);
  }

  private async askToFollow(link: HTMLAnchorElement): Promise<void> {
    if (!(await this.mayLeave())) return;
    this.followed = link;
    link.click();
    this.followed = null;
  }

  private press(event: KeyboardEvent): void {
    // A field can use Escape itself, for example to close its suggestions.
    const isForField = event.defaultPrevented || event.isComposing;
    if (event.key !== 'Escape' || isForField || hasModifierKey(event)) return;
    event.preventDefault();
    void this.cancel();
  }
}

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

function isFieldChanged(field: Field): boolean {
  if (field instanceof HTMLSelectElement) {
    const options = [...field.options];
    const initial = options.findIndex((option) => option.defaultSelected);
    return field.selectedIndex !== Math.max(initial, 0);
  }
  if (field.type === 'radio' || field.type === 'checkbox') {
    const { checked, defaultChecked } = field as HTMLInputElement;
    return checked !== defaultChecked;
  }
  // The browser turns every line break in a `textarea` into "\n", and an incomplete date into an empty value.
  const initial = field.defaultValue.replace(/\r\n?/g, '\n');
  return field.value !== initial || field.validity.badInput;
}

/**
 * Like `injectOpenDialog`, for a component with a `FormDialog`, which decides itself when it closes. The dialog itself
 * gets the focus, because the form may still have to load.
 */
export function injectOpenFormDialog() {
  return injectOpenDialog({ autoFocus: 'dialog', disableClose: true });
}
