'use client';

import { useId } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import * as z from 'zod';
import { Button } from '@/components/ui/button';
import { Field, FieldError, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import type { TEmailAlertTarget } from '@/interfaces/email-alerts';
import { cn } from '@/lib/utils';
import { getFriendlyErrorMessage } from '@/utils/api-errors';

const emailSignupSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Email is required.')
    .max(320, 'Enter a valid email address.')
    .email('Enter a valid email address.'),
});

type TEmailSignupValues = z.infer<typeof emailSignupSchema>;

const invalidControlClassName =
  '!border-destructive/80 focus-visible:!border-destructive focus-visible:!ring-destructive';

interface IEmailSignupFormProps {
  /** Read out by screen readers, because a page can have more than one of these. */
  label: string;
  submitLabel: string;
  target: TEmailAlertTarget;
}

export function EmailSignupForm({ label, submitLabel, target }: IEmailSignupFormProps) {
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const form = useForm<TEmailSignupValues>({
    resolver: zodResolver(emailSignupSchema),
    defaultValues: { email: '' },
  });
  const { mutation: requestAlert, isPending, isSuccess } = useCustomizeMutation({
    mutationFn: MutationConfigs.requestEmailAlert,
    onError: (error) => {
      form.setError('email', {
        message: getFriendlyErrorMessage(error, 'We couldn’t sign you up. Please try again.'),
      });
    },
  });

  if (isSuccess) {
    return (
      // The form it replaces had the focus, so take it over and have the message read out.
      <p ref={(node) => node?.focus()} tabIndex={-1} role="status" className="text-sm leading-6 text-foreground focus:outline-none">
        <span className="font-semibold">Check your inbox.</span>{' '}
        Open the link we sent to <span className="break-words">{form.getValues('email').trim()}</span> to confirm. If you
        don’t see it in a few minutes, check your spam folder.
      </p>
    );
  }

  const error = form.formState.errors.email;

  return (
    <form
      // Sent natively before hydration, a GET would put the email in the URL.
      method="post"
      noValidate
      onSubmit={form.handleSubmit(({ email }) => requestAlert({ ...target, email }))}
    >
      <Field data-invalid={Boolean(error)}>
        <FieldLabel htmlFor={inputId} className="sr-only">{label}</FieldLabel>
        <div className="flex gap-2">
          <Input
            {...form.register('email')}
            id={inputId}
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            aria-invalid={Boolean(error)}
            aria-describedby={error ? errorId : undefined}
            className={cn('h-11 min-w-0 flex-1 rounded-full px-4 text-base sm:text-sm', error && invalidControlClassName)}
          />
          <Button type="submit" className="h-11 shrink-0 px-5 font-semibold" disabled={isPending}>
            {isPending ? 'Sending…' : submitLabel}
          </Button>
        </div>
        {error ? <FieldError id={errorId} errors={[error]} /> : null}
      </Field>
    </form>
  );
}
