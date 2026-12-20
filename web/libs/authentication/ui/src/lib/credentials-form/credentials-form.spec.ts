import { ApplicationInitStatus } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideTranslations, sharedTranslations } from '@kontorfish/shared/ui';
import { authenticationTranslations } from '../translations/authentication.translations';
import { CredentialsError, CredentialsForm } from './credentials-form';

describe('CredentialsForm', () => {
  async function render(inputs: {
    errors?: CredentialsError[];
    submitting?: boolean;
  }) {
    TestBed.configureTestingModule({
      providers: [
        provideTranslations(
          () => 'en',
          sharedTranslations,
          authenticationTranslations,
        ),
      ],
    });
    await TestBed.inject(ApplicationInitStatus).donePromise;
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
    const { alert } = await render({
      errors: [
        { reason: 'wrongCredentials' },
        {
          reason: 'invalidInput',
          code: 'PasswordTooShort',
          params: { min: 15 },
        },
      ],
    });

    expect(alert()?.textContent).toContain(
      'The email address or password is wrong.',
    );
    expect(alert()?.textContent).toContain(
      'The password needs at least 15 characters.',
    );
  });

  it('announces nothing without an error', async () => {
    const { alert } = await render({});

    expect(alert()).toBeNull();
  });
});
