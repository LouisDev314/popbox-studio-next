import { EmailSignupForm } from '@/components/storefront/email-signup-form';

export function StorefrontEmailSignup() {
  return (
    <section
      aria-labelledby="storefront-email-signup-heading"
      className="container mx-auto mb-16 px-4 sm:px-6 lg:px-8"
    >
      <div className="mx-auto grid w-full max-w-3xl gap-4 md:grid-cols-2 md:items-center md:gap-8">
        <div>
          <h2 id="storefront-email-signup-heading" className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
            Hear about new kuji first
          </h2>
          <p className="mt-1 text-sm leading-6 text-muted-foreground">
            We’ll email you when new Ichiban Kuji arrive. Unsubscribe any time.
          </p>
        </div>
        <EmailSignupForm
          label="Email for new kuji alerts"
          submitLabel="Sign up"
          target={{ topic: 'new_kuji', source: 'home' }}
        />
      </div>
    </section>
  );
}
