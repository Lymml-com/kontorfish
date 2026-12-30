import { Dialog } from '@angular/cdk/dialog';
import { Location } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { askWhile, DialogLayout, injectOpenDialog } from './dialog';

@Component({
  imports: [DialogLayout],
  template: '<kf-dialog-layout question="Sure?" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Question {}

/** A dialog that asks something on top of itself. */
@Component({
  imports: [DialogLayout],
  template: '<kf-dialog-layout question="Edit?" />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Asking {
  readonly open = injectOpenDialog();
}

@Component({
  template: '',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class Page {
  readonly open = injectOpenDialog();
  readonly question = signal<string | undefined>(undefined);
  readonly answered = vi.fn();

  constructor() {
    askWhile(
      this.question,
      (question, until) => this.open(Question, question, until),
      this.answered,
    );
  }
}

describe('dialogs', () => {
  function setup() {
    const fixture = TestBed.createComponent(Page);
    const dialogs = () => document.querySelectorAll('[role=dialog]');
    return { fixture, page: fixture.componentInstance, dialogs };
  }

  it('close without an answer when the page is left', async () => {
    const { fixture, page, dialogs } = setup();
    const answer = page.open(Question, null);
    await fixture.whenStable();
    expect(dialogs()).toHaveLength(1);

    fixture.destroy();

    expect(await answer).toBeUndefined();
    expect(dialogs()).toHaveLength(0);
  });

  it('close without an answer when the address changes', async () => {
    const { fixture, page, dialogs } = setup();
    const answer = page.open(Question, null);
    await fixture.whenStable();
    expect(dialogs()).toHaveLength(1);

    TestBed.inject(Location).go('/elsewhere');

    expect(await answer).toBeUndefined();
    expect(dialogs()).toHaveLength(0);
  });

  it('open only once if the button is pressed twice', async () => {
    const { fixture, page, dialogs } = setup();
    void page.open(Question, null);

    expect(await page.open(Question, null)).toBeUndefined();
    await fixture.whenStable();
    expect(dialogs()).toHaveLength(1);
  });

  it('open on top of the one that asks, once and with a name of its own', async () => {
    const { fixture, page, dialogs } = setup();
    const answer = page.open(Asking, null);
    await fixture.whenStable();
    const asking = TestBed.inject(Dialog).openDialogs[0]
      .componentInstance as Asking;

    const nested = asking.open(Question, null);
    expect(await asking.open(Question, null)).toBeUndefined();
    expect(await page.open(Question, null)).toBeUndefined();
    await fixture.whenStable();

    const nameOf = (dialog: Element) =>
      document.getElementById(dialog.getAttribute('aria-labelledby') ?? '')
        ?.textContent;
    expect([...dialogs()].map(nameOf)).toEqual(['Edit?', 'Sure?']);

    TestBed.inject(Location).go('/elsewhere-again');
    expect(await nested).toBeUndefined();
    expect(await answer).toBeUndefined();
    expect(dialogs()).toHaveLength(0);
  });

  it('that follow from state are replaced or closed with it, unanswered', async () => {
    const { fixture, page, dialogs } = setup();
    page.question.set('first');
    await fixture.whenStable();
    const [first] = dialogs();
    expect(first).toBeDefined();

    page.question.set('second');
    await fixture.whenStable();
    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0]).not.toBe(first);

    page.question.set(undefined);
    await fixture.whenStable();
    expect(dialogs()).toHaveLength(0);
    expect(page.answered).not.toHaveBeenCalled();
  });
});
