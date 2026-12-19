import { TestBed } from '@angular/core/testing';
import { CredentialsForm } from './credentials-form';

describe('CredentialsForm', () => {
  async function render(inputs: { errors?: string[]; submitting?: boolean }) {
    const fixture = TestBed.createComponent(CredentialsForm);
    fixture.componentRef.setInput('action', 'signIn');
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    await fixture.whenStable();
    const form: HTMLElement = fixture.nativeElement;
    const input = (name: string) =>
      form.querySelector(`input[name=${name}]`) as HTMLInputElement;
    const submitted = vi.fn();
    fixture.componentInstance.submitted.subscribe(submitted);
    return {
      submitted,
      email: input('email'),
      password: input('password'),
      button: form.querySelector('button') as HTMLButtonElement,
      alert: () => form.querySelector('[role=alert]'),
    };
  }

  it('hands over the email address and the password exactly as typed', async () => {
    const { submitted, email, password, button } = await render({});

    email.value = 'first@example.com';
    password.value = ' correct horse battery ';
    button.click();

    expect(submitted).toHaveBeenCalledExactlyOnceWith({
      email: 'first@example.com',
      password: ' correct horse battery ',
    });
  });

  it('cannot be submitted again while it is being submitted', async () => {
    const { submitted, button } = await render({ submitting: true });

    button.click();

    expect(submitted).not.toHaveBeenCalled();
  });

  it('announces why the credentials were rejected', async () => {
    const { alert } = await render({ errors: ['Wrong.', 'Locked.'] });

    expect(alert()?.textContent).toContain('Wrong.');
    expect(alert()?.textContent).toContain('Locked.');
  });

  it('announces nothing without an error', async () => {
    const { alert } = await render({});

    expect(alert()).toBeNull();
  });
});
