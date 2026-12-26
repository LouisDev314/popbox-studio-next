import { EmailSignupForm } from '@/components/storefront/email-signup-form';

/** Shown where Add to Cart would be when a product is sold out. */
export function BackInStockAlert({ productId }: { productId: string }) {
  return (
    <section aria-labelledby="back-in-stock-heading" className="rounded-2xl border border-border/60 bg-card p-5 shadow-sm">
      <h2 id="back-in-stock-heading" className="text-lg font-medium">Email me when it’s back</h2>
      <p className="mt-1 mb-4 text-sm leading-6 text-muted-foreground">
        We’ll email you once if this comes back in stock.
      </p>
      <EmailSignupForm
        label="Email for the back-in-stock alert"
        submitLabel="Email me"
        target={{ topic: 'back_in_stock', productId }}
      />
    </section>
  );
}
