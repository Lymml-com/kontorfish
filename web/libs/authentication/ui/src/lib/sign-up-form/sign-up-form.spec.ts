import { TestBed } from '@angular/core/testing';
import { SignUpForm } from './sign-up-form';

describe('SignUpForm', () => {
  async function render(inputs: { errors?: string[]; submitting?: boolean }) {
    const fixture = TestBed.createComponent(SignUpForm);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    const form: HTMLElement = fixture.nativeElement;
    const input = (name: string) =>
      form.querySelector(`input[name=${name}]`) as HTMLInputElement;
    const signUp = vi.fn();
    fixture.componentInstance.signUp.subscribe(signUp);
    return {
      signUp,
      email: input('email'),
      password: input('password'),
      button: form.querySelector('button') as HTMLButtonElement,
      alert: () => form.querySelector('[role=alert]'),
    };
  }

  it('hands over the email address and the password exactly as typed', async () => {
    const { signUp, email, password, button } = await render({});

    email.value = 'first@example.com';
    password.value = ' correct horse battery ';
    button.click();

    expect(signUp).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: ' correct horse battery ',
    });
  });

  it('cannot be submitted again while it is being submitted', async () => {
    const { signUp, button } = await render({ submitting: true });

    button.click();

    expect(signUp).not.toHaveBeenCalled();
  });

  it('announces why a sign-up was rejected', async () => {
    const { alert } = await render({ errors: ['Too short.', 'Bad email.'] });

    expect(alert()?.textContent).toContain('Too short.');
    expect(alert()?.textContent).toContain('Bad email.');
  });

  it('announces nothing without an error', async () => {
    const { alert } = await render({});

    expect(alert()).toBeNull();
  });
});
