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
