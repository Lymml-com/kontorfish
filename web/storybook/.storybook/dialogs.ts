import type { StoryContext } from '@storybook/angular-vite';
import {
  expect,
  fireEvent,
  screen,
  userEvent,
  waitFor,
  within,
} from 'storybook/test';

/** Presses the button with this name and returns it with the dialog of the same name, which it opens. */
export async function openDialog(
  { canvas, userEvent }: Pick<StoryContext, 'canvas' | 'userEvent'>,
  name: string,
) {
  const button = await canvas.findByRole('button', { name });
  await userEvent.click(button);
  const dialog = await screen.findByRole('dialog', { name });
  return { button, dialog, form: within(dialog) };
}

/** The CDK reads the `keyCode`, which `userEvent` leaves at 0 for this key. */
export const pressEscape = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, {
    key: 'Escape',
    keyCode: 27,
  });

/** On the backdrop of the dialog on top. */
export const clickOutside = () =>
  userEvent.click(
    [...document.querySelectorAll('.cdk-overlay-backdrop')].at(-1) as Element,
  );

/** Waits until no dialog is open. */
export const dialogsClosed = () =>
  waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
