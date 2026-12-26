import type { Metadata } from 'next';
import Link from 'next/link';
import { EmailSignupForm } from '@/components/storefront/email-signup-form';
import { Button } from '@/components/ui/button';
import { getPublicEmailAlertsEnabled } from '@/lib/api/public-storefront';
import { createPageMetadata } from '@/lib/seo';

export const revalidate = 300;

export const metadata: Metadata = createPageMetadata({
  title: 'New Ichiban Kuji Email Alerts',
  description: 'Get an email from PopBox Studio when new Ichiban Kuji arrive. Unsubscribe any time.',
  path: '/subscribe',
});

export default async function SubscribePage() {
  const isEnabled = await getPublicEmailAlertsEnabled();

  return (
    <div className="container mx-auto w-full max-w-lg px-4 py-12 sm:px-6 sm:py-20">
      <h1 className="text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">Hear about new kuji first</h1>
      {isEnabled ? (
        <>
          <p className="mt-4 mb-6 text-base leading-7 text-muted-foreground">
            We’ll email you when new Ichiban Kuji arrive at PopBox Studio. Unsubscribe any time.
          </p>
          <EmailSignupForm
            label="Email for new kuji alerts"
            submitLabel="Sign up"
            target={{ topic: 'new_kuji', source: 'subscribe' }}
          />
          <p className="mt-4 text-sm leading-6 text-muted-foreground">
            We only use your email to send these alerts. See our{' '}
            <Link href="/legal/privacy" className="font-medium text-foreground underline underline-offset-4">Privacy Policy</Link>.
          </p>
        </>
      ) : (
        <>
          <p className="mt-4 mb-6 text-base leading-7 text-muted-foreground">
            Email sign-up isn’t available right now. You can see every kuji we have in the store.
          </p>
          <Button asChild size="lg"><Link href="/products?type=kuji">Shop Ichiban Kuji</Link></Button>
        </>
      )}
    </div>
  );
}
