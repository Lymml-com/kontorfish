import { Dialog } from '@angular/cdk/dialog';
import { ComponentType } from '@angular/cdk/portal';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  untracked,
} from '@angular/core';
import { firstValueFrom } from 'rxjs';

const titleId = 'dialog-title';
const descriptionId = 'dialog-description';

/** How every dialog looks: a question, an explanation as its content, and the `button`s for the answers. */
@Component({
  selector: 'kf-dialog-layout',
  template: `
    <h2 [id]="titleId">{{ question() }}</h2>
    <div [id]="descriptionId"><ng-content /></div>
    <div class="answers"><ng-content select="button" /></div>
  `,
  styleUrl: './dialog.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DialogLayout {
  readonly question = input.required<string>();

  protected readonly titleId = titleId;
  protected readonly descriptionId = descriptionId;
}

/**
 * Returns a function that opens a component with a `DialogLayout` and resolves to the answer it closes with. That is
 * `undefined` if the User closes it without one, leaves the page, or `until` is aborted.
 */
export function injectOpenDialog() {
  const dialog = inject(Dialog);
  const destroyRef = inject(DestroyRef);
  return async <Answer, Data, C>(
    component: ComponentType<C>,
    data: Data,
    until?: AbortSignal,
  ): Promise<Answer | undefined> => {
    // The button keeps the focus for a moment, so it can be pressed twice.
    if (dialog.openDialogs.length > 0) return undefined;

    const opened = dialog.open<Answer, Data, C>(component, {
      data,
      ariaLabelledBy: titleId,
      ariaDescribedBy: descriptionId,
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
