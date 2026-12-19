import { TestBed } from '@angular/core/testing';
import { SignInForm } from './sign-in-form';

describe('SignInForm', () => {
  async function render(inputs: { errors?: string[]; submitting?: boolean }) {
    const fixture = TestBed.createComponent(SignInForm);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    const form: HTMLElement = fixture.nativeElement;
    const input = (name: string) =>
      form.querySelector(`input[name=${name}]`) as HTMLInputElement;
    const signIn = vi.fn();
    fixture.componentInstance.signIn.subscribe(signIn);
    return {
      signIn,
      email: input('email'),
      password: input('password'),
      button: form.querySelector('button') as HTMLButtonElement,
      alert: () => form.querySelector('[role=alert]'),
    };
  }

  it('hands over the email address and the password exactly as typed', async () => {
    const { signIn, email, password, button } = await render({});

    email.value = 'first@example.com';
    password.value = ' correct horse battery ';
    button.click();

    expect(signIn).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: ' correct horse battery ',
    });
  });

  it('cannot be submitted again while it is being submitted', async () => {
    const { signIn, button } = await render({ submitting: true });

    button.click();

    expect(signIn).not.toHaveBeenCalled();
  });

  it('announces why a sign-in was rejected', async () => {
    const { alert } = await render({ errors: ['Wrong.', 'Locked.'] });

    expect(alert()?.textContent).toContain('Wrong.');
    expect(alert()?.textContent).toContain('Locked.');
  });

  it('announces nothing without an error', async () => {
    const { alert } = await render({});

    expect(alert()).toBeNull();
  });
});
