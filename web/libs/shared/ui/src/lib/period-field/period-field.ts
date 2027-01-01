import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  output,
  viewChild,
} from '@angular/core';
import { DateFormat, formatDay } from '../day/day';
import { sharedTranslations } from '../translations/shared.translations';
import { injectTranslate } from '../translations/translations';

const groups = {
  upToToday: ['last7Days', 'last30Days', 'last90Days', 'last12Months'],
  calendar: [
    'today',
    'yesterday',
    'thisWeek',
    'previousWeek',
    'thisMonth',
    'previousMonth',
    'thisYear',
    'previousYear',
  ],
} as const;

/** What a User can choose, named like the periods in the address. */
export type PeriodView =
  (typeof groups)[keyof typeof groups][number] | 'allTime';

/** The choice of the period that a page shows, and the days that it covers. */
@Component({
  selector: 'kf-period-field',
  templateUrl: './period-field.html',
  styleUrl: './period-field.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PeriodField {
  readonly period = input.required<PeriodView>();
  /** The first and the last day, such as `2026-12-31`. Without them, it covers everything up to today. */
  readonly days = input.required<{ from?: string; to?: string }>();
  readonly dateFormat = input.required<DateFormat>();
  readonly chosen = output<PeriodView>();

  protected readonly shared = injectTranslate(sharedTranslations);
  protected readonly groups = [
    { label: 'period.upToToday', periods: groups.upToToday },
    { label: 'period.calendar', periods: groups.calendar },
  ] as const;
  private readonly select =
    viewChild.required<ElementRef<HTMLSelectElement>>('select');

  protected readonly covered = computed(() => {
    const { from, to } = this.days();
    if (!from || !to) return this.shared('period.everything');
    const [first, last] = [from, to].map((day) =>
      formatDay(day, this.dateFormat()),
    );
    return from === to
      ? first
      : this.shared('period.days', { from: first, to: last });
  });

  constructor() {
    let shown: PeriodView | undefined;
    effect(() => {
      const period = this.period();
      // Not at first, which would replace what was chosen before the app ran in the browser.
      if (shown) this.select().nativeElement.value = period;
      shown = period;
    });
  }

  focus(): void {
    this.select().nativeElement.focus();
  }

  protected choose(value: string): void {
    this.chosen.emit(value as PeriodView);
  }
}
