import { Dialog, DialogConfig, DialogRef } from '@angular/cdk/dialog';
import { ComponentType } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  Injector,
  input,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

/** Per dialog, because one can be on top of another. */
const idsIn = (dialogId: string) => ({
  title: `${dialogId}-title`,
  description: `${dialogId}-description`,
});

/** The IDs that the elements with the dialog's name and description need. Call it in a component inside the dialog. */
export function injectDialogIds(): { title: string; description: string } {
  return idsIn(inject(DialogRef).id);
}

/** How every dialog looks: a question, an explanation as its content, and the `button`s for the answers. */
@Component({
  selector: 'kf-dialog-layout',
  template: `
    <h2 [id]="ids.title">{{ question() }}</h2>
    <div [id]="ids.description"><ng-content /></div>
    <div class="answers"><ng-content select="button" /></div>
  `,
  styleUrl: './dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogLayout {
  readonly question = input.required<string>();

  protected readonly ids = injectDialogIds();
}

/**
 * Returns a function that opens a component with a `DialogLayout` and resolves to the answer it closes with. That is
 * `undefined` if the User closes it without one, leaves the page, or `until` is aborted.
 *
 * The component can inject what the caller can, such as a store that the route provides. Only a caller inside the
 * dialog on top can open another one above it.
 */
export function injectOpenDialog(
  config: Pick<DialogConfig, 'autoFocus' | 'disableClose'> = {},
) {
  const dialog = inject(Dialog);
  const injector = inject(Injector);
  const callersDialog = inject(DialogRef, { optional: true }) ?? undefined;
  const destroyRef = inject(DestroyRef);
  return async <Answer, Data, C>(
    component: ComponentType<C>,
    data: Data,
    until?: AbortSignal,
  ): Promise<Answer | undefined> => {
    // The button keeps the focus for a moment, so it can be pressed twice.
    if (dialog.openDialogs.at(-1) !== callersDialog) return undefined;

    const id = `dialog-${dialog.openDialogs.length}`;
    const ids = idsIn(id);
    const opened = dialog.open<Answer, Data, C>(component, {
      ...config,
      id,
      data,
      injector,
      ariaLabelledBy: ids.title,
      ariaDescribedBy: ids.description,
      ariaModal: true,
      closeOnNavigation: 'url-change',
    });
    const close = () => opened.close();
    until?.addEventListener('abort', close);
    const forgetDestroy = destroyRef.onDestroy(close);
    const answer = await firstValueFrom(opened.closed);
    forgetDestroy();
    return answer;
  };
}

/**
 * Asks as soon as there is a `question`, for one that follows from state. If it changes or goes away, the dialog closes
 * and `answered` isn't called.
 */
export function askWhile<Question, Answer>(
  question: () => Question | undefined,
  ask: (question: Question, until: AbortSignal) => Promise<Answer>,
  answered: (answer: Answer, question: Question) => void,
): void {
  effect((onCleanup) => {
    const asked = question();
    if (asked === undefined) return;

    const until = new AbortController();
    onCleanup(() => until.abort());
    void untracked(() => ask(asked, until.signal)).then((answer) => {
      if (!until.signal.aborted) answered(answer, asked);
    });
  });
}
