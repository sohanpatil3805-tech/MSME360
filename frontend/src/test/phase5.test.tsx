import { zodResolver } from '@hookform/resolvers/zod';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  FormActions,
  FormCheckbox,
  FormDatePicker,
  FormErrorSummary,
  FormGroup,
  FormInput,
  FormLoadingState,
  FormNumberInput,
  FormPasswordInput,
  FormRadioGroup,
  FormSection,
  FormSelect,
  FormSuccessMessage,
  FormTextarea,
} from '../components/forms';
import { changeAppLanguage } from '../i18n';
import {
  dateField,
  emailField,
  numericField,
  passwordField,
  phoneField,
  positiveNumberField,
  requiredString,
  withPasswordConfirmation,
} from '../lib/validation';

beforeEach(() => {
  changeAppLanguage('en');
});

describe('Phase 5: Reusable form components', () => {
  it('renders FormInput with accessible label, description, error, aria-invalid, and aria-describedby', () => {
    const { rerender } = render(
      <FormInput
        id="biz-name"
        label="Business Name"
        required
        description="Registered or trade name"
      />,
    );

    const input = screen.getByLabelText(/business name/i);
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('aria-describedby', 'biz-name-description');
    expect(input).not.toHaveAttribute('aria-invalid');

    rerender(
      <FormInput
        id="biz-name"
        label="Business Name"
        required
        error="Business name is required."
      />,
    );

    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAttribute('aria-describedby', 'biz-name-error');
    expect(screen.getByRole('alert')).toHaveTextContent('Business name is required.');
  });

  it('renders FormTextarea, FormSelect, FormCheckbox, FormRadioGroup, FormDatePicker, and FormNumberInput', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <FormTextarea id="notes" label="Notes" placeholder="Enter notes" />
        <FormSelect
          id="category"
          label="Category"
          options={[
            { value: 'retail', label: 'Retail' },
            { value: 'mfg', label: 'Manufacturing' },
          ]}
        />
        <FormCheckbox id="terms" label="Accept terms" />
        <FormRadioGroup
          name="plan"
          label="Account Plan"
          options={[
            { value: 'basic', label: 'Basic' },
            { value: 'pro', label: 'Pro' },
          ]}
        />
        <FormDatePicker id="start-date" label="Start Date" />
        <FormNumberInput id="amount" label="Amount" />
      </div>,
    );

    expect(screen.getByLabelText(/notes/i)).toBeInTheDocument();

    const select = screen.getByLabelText(/category/i) as HTMLSelectElement;
    await user.selectOptions(select, 'mfg');
    expect(select.value).toBe('mfg');

    const checkbox = screen.getByLabelText(/accept terms/i) as HTMLInputElement;
    expect(checkbox.checked).toBe(false);
    await user.click(checkbox);
    expect(checkbox.checked).toBe(true);

    const proRadio = screen.getByLabelText(/pro/i) as HTMLInputElement;
    await user.click(proRadio);
    expect(proRadio.checked).toBe(true);

    expect(screen.getByLabelText(/start date/i)).toHaveAttribute('type', 'date');
    expect(screen.getByLabelText(/amount/i)).toHaveAttribute('type', 'number');
  });

  it('toggles password visibility in FormPasswordInput and respects disabled state', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <FormPasswordInput id="pwd" label="Password" />,
    );

    const input = screen.getByLabelText(/^password$/i);
    expect(input).toHaveAttribute('type', 'password');

    const toggle = screen.getByRole('button', { name: /show/i });
    await user.click(toggle);
    expect(input).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: /hide/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    rerender(<FormPasswordInput id="pwd" label="Password" disabled />);
    expect(screen.getByLabelText(/^password$/i)).toBeDisabled();
    expect(screen.getByRole('button', { name: /hide/i })).toBeDisabled();
  });

  it('renders FormSuccessMessage, FormErrorSummary, and FormLoadingState', () => {
    render(
      <div>
        <FormSuccessMessage message="Profile updated" />
        <FormErrorSummary
          errors={[{ field: 'Email', message: 'Invalid email address' }]}
        />
        <FormLoadingState message="Saving changes…" />
      </div>,
    );

    expect(screen.getByText('Profile updated')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Invalid email address');
    expect(screen.getByText('Saving changes…')).toBeInTheDocument();
  });
});

describe('Phase 5: Centralized Zod validation helpers', () => {
  it('validates required, email, password, numeric, positive, date, and phone helpers', () => {
    expect(requiredString().safeParse('   ').success).toBe(false);
    expect(requiredString().safeParse('MSME').success).toBe(true);

    expect(emailField().safeParse('bad-email').success).toBe(false);
    expect(emailField().safeParse('owner@msme360.in').success).toBe(true);

    expect(passwordField(10).safeParse('short').success).toBe(false);
    expect(passwordField(10).safeParse('longenough1').success).toBe(true);

    expect(numericField({ min: 1, max: 100 }).safeParse('50').success).toBe(true);
    expect(numericField({ min: 1, max: 100 }).safeParse('200').success).toBe(false);

    expect(positiveNumberField().safeParse(0).success).toBe(false);
    expect(positiveNumberField().safeParse(25.5).success).toBe(true);

    expect(dateField().safeParse('2026-02-30').success).toBe(false);
    expect(dateField().safeParse('2026-12-22').success).toBe(true);

    const indianPhone = phoneField({ country: 'IN', required: true });
    expect(indianPhone.safeParse('9876543210').success).toBe(true);
    expect(indianPhone.safeParse('+919876543210').success).toBe(true);
    expect(indianPhone.safeParse('12345').success).toBe(false);

    const intlPhone = phoneField({ country: 'INTL', required: false });
    expect(intlPhone.safeParse('').success).toBe(true);
    expect(intlPhone.safeParse('+14155552671').success).toBe(true);
  });

  it('validates cross-field password confirmation', () => {
    const schema = withPasswordConfirmation(
      z.object({
        password: passwordField(8),
        confirmPassword: z.string(),
      }),
      'password',
      'confirmPassword',
    );

    const mismatch = schema.safeParse({
      password: 'password123',
      confirmPassword: 'different123',
    });
    expect(mismatch.success).toBe(false);
    if (!mismatch.success) {
      expect(mismatch.error.issues[0].path).toEqual(['confirmPassword']);
    }

    expect(
      schema.safeParse({
        password: 'password123',
        confirmPassword: 'password123',
      }).success,
    ).toBe(true);
  });
});

describe('Phase 5: React Hook Form integration, submission, duplicate prevention, and reset', () => {
  const demoSchema = z.object({
    fullName: requiredString('Name is required'),
    email: emailField('Valid email required'),
    amount: positiveNumberField('Amount must be positive'),
    agree: z.boolean().refine((v) => v === true, 'Must accept'),
  });

  type DemoValues = z.infer<typeof demoSchema>;

  function DemoForm({
    onSubmitHandler,
  }: {
    onSubmitHandler: (values: DemoValues) => Promise<void>;
  }) {
    const [submitted, setSubmitted] = useState(false);
    const {
      register,
      handleSubmit,
      reset,
      formState: { errors, isSubmitting },
    } = useForm<DemoValues>({
      resolver: zodResolver(demoSchema),
      defaultValues: {
        fullName: '',
        email: '',
        amount: 0,
        agree: false,
      },
    });

    const submit = async (values: DemoValues) => {
      setSubmitted(false);
      await onSubmitHandler(values);
      setSubmitted(true);
    };

    return (
      <form onSubmit={handleSubmit(submit)} noValidate>
        <FormSection title="Demo Section">
          <FormGroup cols={2}>
            <FormInput
              id="demo-name"
              label="Full Name"
              required
              error={errors.fullName?.message}
              {...register('fullName')}
            />
            <FormInput
              id="demo-email"
              type="email"
              label="Email"
              required
              error={errors.email?.message}
              {...register('email')}
            />
          </FormGroup>
          <FormNumberInput
            id="demo-amount"
            label="Amount"
            required
            error={errors.amount?.message}
            {...register('amount')}
          />
          <FormCheckbox
            id="demo-agree"
            label="Agree"
            error={errors.agree?.message}
            {...register('agree')}
          />
          {submitted && <FormSuccessMessage message="Submitted!" />}
          <FormActions
            submitLabel="Submit"
            submittingLabel="Submitting…"
            isSubmitting={isSubmitting}
            onReset={() => {
              reset();
              setSubmitted(false);
            }}
          />
        </FormSection>
      </form>
    );
  }

  it('displays validation errors on invalid submit, prevents duplicate submissions, and resets cleanly', async () => {
    const user = userEvent.setup();
    let resolveSubmit!: () => void;
    const onSubmitHandler = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSubmit = resolve;
        }),
    );

    render(<DemoForm onSubmitHandler={onSubmitHandler} />);

    // Invalid submission
    await user.click(screen.getByRole('button', { name: /^submit$/i }));
    await waitFor(() => {
      expect(screen.getByText('Name is required')).toBeInTheDocument();
      expect(screen.getByText('Valid email required')).toBeInTheDocument();
      expect(screen.getByText('Amount must be positive')).toBeInTheDocument();
      expect(screen.getByText('Must accept')).toBeInTheDocument();
    });
    expect(onSubmitHandler).not.toHaveBeenCalled();

    // Fill valid values
    await user.type(screen.getByLabelText(/full name/i), 'Asha Patil');
    await user.type(screen.getByLabelText(/email/i), 'asha@msme360.in');
    await user.clear(screen.getByLabelText(/amount/i));
    await user.type(screen.getByLabelText(/amount/i), '1500');
    await user.click(screen.getByLabelText(/agree/i));

    const submitBtn = screen.getByRole('button', { name: /^submit$/i });
    await user.click(submitBtn);

    // Loading state & duplicate submission prevention
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /submitting/i })).toBeDisabled();
    });
    expect(onSubmitHandler).toHaveBeenCalledTimes(1);

    resolveSubmit();
    await waitFor(() => {
      expect(screen.getByText('Submitted!')).toBeInTheDocument();
    });

    // Reset form
    await user.click(screen.getByRole('button', { name: /reset/i }));
    expect((screen.getByLabelText(/full name/i) as HTMLInputElement).value).toBe('');
    expect(screen.queryByText('Submitted!')).not.toBeInTheDocument();
  });
});
