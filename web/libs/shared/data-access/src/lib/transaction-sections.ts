import { computed, linkedSignal, Signal } from '@angular/core';
import { firstValueFrom, Observable } from 'rxjs';

/** A section of a list of transactions, which loads more in parts of its own. */
export type TransactionsSection = 'upcoming' | 'transactions';

/** Whether a section has more to load: `none` once everything is shown. */
export type MoreStatus = 'none' | 'available' | 'loading' | 'failed';

/** An answer of the API with the first part of each section, and where the next one starts if there is one. */
export interface FirstParts<T> {
  /** Those after today, the nearest first. */
  upcoming: T[];
  moreUpcoming: string | null;
  /** Those up to today, the newest first. */
  transactions: T[];
  moreTransactions: string | null;
}

/** What a section has loaded beyond its first part. */
interface MoreParts<T> {
  transactions: T[];
  /** Where the next part starts, as the last part returned it, or `null` if there is none. */
  after: string | null;
  status: 'idle' | 'loading' | 'failed';
}

const moreOf = {
  upcoming: 'moreUpcoming',
  transactions: 'moreTransactions',
} as const satisfies Record<TransactionsSection, keyof FirstParts<unknown>>;

/**
 * The two sections of a list of transactions, as far as they are loaded, for a store that shows them.
 *
 * @param list The current answer, or `undefined` if nothing is shown. Another one forgets the parts added to the last.
 * @param loadPart Requests the part of the same list that starts at `after`.
 */
export function transactionSections<T extends { id: string }>(
  list: Signal<FirstParts<T> | undefined>,
  loadPart: (
    after: string,
  ) => Observable<{ transactions: T[]; more: string | null }>,
) {
  const added = linkedSignal<
    FirstParts<T> | undefined,
    Partial<Record<TransactionsSection, MoreParts<T>>>
  >({ source: list, computation: () => ({}) });

  const partsOf = (from: FirstParts<T>, section: TransactionsSection) =>
    added()[section] ?? {
      transactions: [],
      after: from[moreOf[section]],
      status: 'idle' as const,
    };
  const transactionsOf = (section: TransactionsSection) =>
    computed((): T[] => {
      const current = list();
      return current
        ? [...current[section], ...partsOf(current, section).transactions]
        : [];
    });
  const moreStatusOf = (section: TransactionsSection) =>
    computed((): MoreStatus => {
      const current = list();
      if (!current) return 'none';
      const { after, status } = partsOf(current, section);
      if (status !== 'idle') return status;
      return after === null ? 'none' : 'available';
    });

  return {
    upcoming: transactionsOf('upcoming'),
    moreUpcoming: moreStatusOf('upcoming'),
    transactions: transactionsOf('transactions'),
    moreTransactions: moreStatusOf('transactions'),
    /** Loads the next part of a section, if it has more. Failing leaves what is shown. */
    loadMore: async (section: TransactionsSection): Promise<void> => {
      const from = list();
      if (!from) return;
      const { after, status } = partsOf(from, section);
      if (after === null || status === 'loading') return;
      /** Changes nothing once the list has been loaded again. */
      const update = (
        change: (parts: MoreParts<T>) => Partial<MoreParts<T>>,
      ) => {
        if (list() !== from) return;
        const parts = partsOf(from, section);
        added.update((all) => ({
          ...all,
          [section]: { ...parts, ...change(parts) },
        }));
      };
      update(() => ({ status: 'loading' }));
      try {
        const part = await firstValueFrom(loadPart(after));
        update((parts) => {
          // A transaction moved further down since the first part was loaded is shown already.
          const shown = new Set(
            [...from[section], ...parts.transactions].map(({ id }) => id),
          );
          return {
            transactions: [
              ...parts.transactions,
              ...part.transactions.filter(({ id }) => !shown.has(id)),
            ],
            after: part.more,
            status: 'idle',
          };
        });
      } catch {
        update(() => ({ status: 'failed' }));
      }
    },
  };
}
