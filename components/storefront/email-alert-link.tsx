'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { FieldError } from '@/components/ui/field';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import type { IEmailAlertConfirmation } from '@/interfaces/email-alerts';
import { getApiErrorCode, getFriendlyErrorMessage } from '@/utils/api-errors';

// The links in alert emails open these pages. Nothing changes until the button is pressed, because email
// scanners open links ahead of the person.

interface IEmailAlertLinkProps {
  token: string;
}

const RETRY_MESSAGE = 'Something went wrong. Please try again.';

function LinkPage(props: { title: string; children: React.ReactNode }) {
  return (
    <div className="container mx-auto w-full max-w-lg px-4 py-16 text-center sm:px-6 sm:py-24">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">{props.title}</h1>
      <div className="mt-4 space-y-6 text-base leading-7 text-muted-foreground">{props.children}</div>
    </div>
  );
}

function InvalidLink(props: { children: React.ReactNode }) {
  return <LinkPage title="This link no longer works">{props.children}</LinkPage>;
}

function ConfirmedAlert({ product }: Pick<IEmailAlertConfirmation, 'product'>) {
  return (
    <LinkPage title="You’re all set">
      <p role="status">
        {product
          ? `We’ll email you once, when ${product.name} is back in stock.`
          : 'We’ll email you when new Ichiban Kuji arrive.'}
      </p>
      <Button asChild size="lg">
        <Link href={product ? `/products/${product.slug}` : '/products?type=kuji'}>
          {product ? 'Back to the product' : 'Shop Ichiban Kuji'}
        </Link>
      </Button>
    </LinkPage>
  );
}

export function ConfirmEmailAlert({ token }: IEmailAlertLinkProps) {
  const { data, error, isPending, mutation: confirm } = useCustomizeMutation({
    mutationFn: MutationConfigs.confirmEmailAlert,
  });

  if (data) {
    return <ConfirmedAlert product={data.data.data.product} />;
  }

  if (!token || getApiErrorCode(error) === 'EMAIL_ALERT_LINK_INVALID') {
    return (
      <InvalidLink>
        <p>Please sign up again and we’ll send you a new one.</p>
        <Button asChild size="lg"><Link href="/subscribe">Sign up again</Link></Button>
      </InvalidLink>
    );
  }

  return (
    <LinkPage title="Confirm your email">
      <p>Press the button to start your email alerts. You can unsubscribe any time.</p>
      <Button size="lg" disabled={isPending} onClick={() => confirm(token)}>
        {isPending ? 'Confirming…' : 'Confirm my email'}
      </Button>
      {error ? <FieldError>{getFriendlyErrorMessage(error, RETRY_MESSAGE)}</FieldError> : null}
    </LinkPage>
  );
}

export function UnsubscribeEmailAlerts({ token }: IEmailAlertLinkProps) {
  const { error, isPending, isSuccess, mutation: unsubscribe } = useCustomizeMutation({
    mutationFn: MutationConfigs.unsubscribeEmailAlerts,
  });

  if (isSuccess) {
    return (
      <LinkPage title="You’re unsubscribed">
        <p role="status">We won’t send you any more email alerts. You’ll still get emails about your own orders.</p>
        <Button asChild size="lg" variant="outline"><Link href="/products">Back to the store</Link></Button>
      </LinkPage>
    );
  }

  if (!token || getApiErrorCode(error) === 'EMAIL_ALERT_LINK_INVALID') {
    return (
      <InvalidLink>
        <p>Contact us and we’ll take you off the list ourselves.</p>
        <Button asChild size="lg"><Link href="/contact">Contact us</Link></Button>
      </InvalidLink>
    );
  }

  return (
    <LinkPage title="Unsubscribe from email alerts">
      <p>This stops new kuji and back-in-stock emails. You’ll still get emails about your own orders.</p>
      <Button size="lg" disabled={isPending} onClick={() => unsubscribe(token)}>
        {isPending ? 'Unsubscribing…' : 'Unsubscribe'}
      </Button>
      {error ? <FieldError>{getFriendlyErrorMessage(error, RETRY_MESSAGE)}</FieldError> : null}
    </LinkPage>
  );
}
