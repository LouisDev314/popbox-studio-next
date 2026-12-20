import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function InvalidOrderLinkState() {
  return (
    <div className="container mx-auto px-4 py-32 text-center">
      <h1 className="mb-4 text-3xl font-bold text-destructive">Invalid Order Link</h1>
      <p className="mb-8 text-muted-foreground">No order id was provided in this URL.</p>
      <Button asChild className="rounded-xl">
        <Link href="/">Return to Home</Link>
      </Button>
    </div>
  );
}

export function GuestOrderNotFoundState() {
  return (
    <div className="container mx-auto flex flex-col items-center px-4 py-32 text-center">
      <h1 className="mb-4 text-3xl font-bold text-foreground">We couldn’t open this order</h1>
      <p className="mb-8 max-w-lg text-muted-foreground">
        For your privacy, orders open from the link in your confirmation email. Open that link again,
        or sign in if you ordered with an account.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild className="rounded-xl">
          <Link href="/account/sign-in?next=%2Faccount%2Forders">Sign in</Link>
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/contact">Contact Support</Link>
        </Button>
      </div>
    </div>
  );
}

export function GuestTicketsNotFoundState() {
  return (
    <div className="container mx-auto px-4 py-32 text-center flex flex-col items-center">
      <h1 className="text-3xl font-bold text-foreground mb-4">We couldn’t find these tickets</h1>
      <p className="text-muted-foreground mb-8 max-w-lg">
        Open your tickets from the link in your confirmation email, or sign in if you ordered with an account.
      </p>
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button asChild className="rounded-xl">
          <Link href="/account/sign-in?next=%2Faccount%2Fkuji">Sign in</Link>
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/contact">Contact Support</Link>
        </Button>
      </div>
    </div>
  );
}

export function GuestAccessFailedState() {
  return (
    <div className="container mx-auto px-4 py-32 text-center flex flex-col items-center">
      <h1 className="text-3xl font-bold text-destructive mb-4">Access Link Unavailable</h1>
      <p className="text-muted-foreground mb-8 max-w-lg">
        We couldn&apos;t verify this guest access link right now. Please reopen the link from your email or contact support.
      </p>
      <div className="flex gap-3">
        <Button asChild className="rounded-xl">
          <Link href="/contact">Contact Support</Link>
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/">Return to Home</Link>
        </Button>
      </div>
    </div>
  );
}

function GuestUnavailableState(props: { title: string; retryHref: string }) {
  return (
    <div className="container mx-auto px-4 py-32 text-center flex flex-col items-center">
      <h1 className="text-3xl font-bold text-destructive mb-4">{props.title}</h1>
      <p className="text-muted-foreground mb-8 max-w-lg">
        We can&apos;t load this page right now.{<br/>}Please try again in a moment, or open your order from the link in your email.
      </p>
      <div className="flex gap-3">
        <Button asChild className="rounded-xl">
          <Link href={props.retryHref}>Try Again</Link>
        </Button>
        <Button asChild variant="outline" className="rounded-xl">
          <Link href="/">Return to Home</Link>
        </Button>
      </div>
    </div>
  );
}

export function GuestOrderUnavailableState(props: { retryHref: string }) {
  return <GuestUnavailableState title="Order Unavailable" retryHref={props.retryHref} />;
}

export function GuestTicketsUnavailableState(props: { retryHref: string }) {
  return <GuestUnavailableState title="Tickets Unavailable" retryHref={props.retryHref} />;
}
