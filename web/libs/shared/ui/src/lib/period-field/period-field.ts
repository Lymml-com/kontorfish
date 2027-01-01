import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { DateFormat, formatDay } from '../day/day';
import { sharedTranslations } from '../translations/shared.translations';
import {
  injectTextLanguage,
  injectTranslate,
} from '../translations/translations';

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

/** The ready-made periods, named like those in the address. */
type ReadyMadePeriodView =
  (typeof groups)[keyof typeof groups][number] | 'allTime';

/** A period that was shifted or entered. Shifted calendar periods have a name, the others only their days. */
export interface FixedPeriodView {
  kind: 'day' | 'week' | 'month' | 'year' | 'twelveMonths' | 'custom';
  /** The first and the last day, such as `2026-12-31`. */
  from: string;
  to: string;
}

/** What a User can choose. */
export type PeriodView = ReadyMadePeriodView | FixedPeriodView;

type PeriodOption = ReadyMadePeriodView | 'shifted' | 'custom';

/** The choice of the period that a page shows with the days that it covers, and the buttons that shift it. */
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
  /** The latest day that a User can enter, such as `2026-12-31`. */
  readonly today = input.required<string>();
  /** What the buttons shift the period to. Without one, its button isn't available. */
  readonly neighbours = input.required<{
    back?: FixedPeriodView;
    forward?: FixedPeriodView;
  }>();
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

  private readonly language = injectTextLanguage();
  private readonly firstDay = viewChild<ElementRef<HTMLInputElement>>('first');
  private readonly lastDay = viewChild<ElementRef<HTMLInputElement>>('last');

  /** What a shifted calendar period is called. */
  protected readonly shiftedName = computed(() => {
    const period = this.period();
    if (typeof period === 'string') return undefined;
    const { kind, from } = period;
    switch (kind) {
      case 'day':
        return formatDay(from, this.dateFormat());
      case 'week':
        return this.shared('period.week', {
          day: formatDay(from, this.dateFormat()),
        });
      case 'month':
        return new Intl.DateTimeFormat(this.language(), {
          month: 'long',
          year: 'numeric',
          timeZone: 'UTC',
        }).format(new Date(from));
      case 'year':
        return from.slice(0, 4);
      default:
        return undefined;
    }
  });

  /** The chosen option. That for a custom period is chosen before its days are entered. */
  protected readonly selected = linkedSignal(() =>
    this.optionOf(this.period()),
  );
  protected readonly error = linkedSignal<
    PeriodView,
    'missing' | 'endBeforeStart' | 'afterToday' | null
  >({ source: this.period, computation: () => null });
  /** What the fields for a custom period start with: the days shown so far, up to today. */
  protected readonly initial = computed(() => {
    const { from = '', to = '' } = this.days();
    return { from, to: to > this.today() ? this.today() : to };
  });

  // Until the app runs in the browser, submitting the server-rendered form would only reload the page.
  protected readonly interactive = signal(false);

  constructor() {
    afterNextRender(() => this.interactive.set(true));
    let shown: PeriodView | undefined;
    // After rendering, because the option or the fields may be new.
    afterRenderEffect(() => {
      const period = this.period();
      // Not at first, which would replace what was chosen before the app ran in the browser.
      if (shown) untracked(() => this.showChosen());
      shown = period;
    });
  }

  focus(): void {
    this.select().nativeElement.focus();
  }

  protected choose(value: string): void {
    this.selected.set(value as PeriodOption);
    this.error.set(null);
    if (value === 'custom') return;
    this.chosen.emit(
      value === 'shifted' ? this.period() : (value as ReadyMadePeriodView),
    );
  }

  protected shift(to: FixedPeriodView | undefined): void {
    if (to) this.chosen.emit(to);
  }

  protected enter(from: string, to: string): void {
    this.error.set(
      !from || !to
        ? 'missing'
        : to < from
          ? 'endBeforeStart'
          : to > this.today()
            ? 'afterToday'
            : null,
    );
    if (!this.error()) this.chosen.emit({ kind: 'custom', from, to });
  }

  /** Browsers ignore the attributes once the User has chosen or entered something. */
  private showChosen(): void {
    this.select().nativeElement.value = this.selected();
    const { from, to } = this.initial();
    const first = this.firstDay()?.nativeElement;
    const last = this.lastDay()?.nativeElement;
    if (first) first.value = from;
    if (last) last.value = to;
  }

  private optionOf(period: PeriodView): PeriodOption {
    if (typeof period === 'string') return period;
    return this.shiftedName() ? 'shifted' : 'custom';
  }
}
