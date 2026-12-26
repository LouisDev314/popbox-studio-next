import type { ReactNode } from 'react';
import Link from 'next/link';
import TikTokIcon from '@/assets/icons/tiktok-icon';
import InstagramIcon from '@/assets/icons/instagram-icon';
import FacebookIcon from '@/assets/icons/facebook-icon';
import { BrandLogo } from '@/components/layout/brand-logo';

const SOCIAL_LINK_CLASS_NAME = 'inline-flex size-11 items-center justify-center rounded-full transition-colors hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function StoreFooter({ emailSignup }: { emailSignup?: ReactNode }) {
  return (
    <footer className="mt-auto border-t border-border bg-background">
      <div className="container mx-auto px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,2fr)] lg:gap-12">
          <div>
            <div className="flex items-center gap-1">
              <BrandLogo variant="footer" />
              <div className="text-xl font-bold tracking-tight text-primary">
                PopBox <span className="text-foreground">Studio</span>
              </div>
            </div>
            <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
              PopBox Studio is a Canadian online anime store selling authentic Ichiban Kuji, plush, keychains and anime merchandise.
            </p>
            <p className="mt-4 max-w-sm text-sm leading-6 text-muted-foreground">
              We proudly ship across all provinces and territories in Canada, making it easy for anime fans nationwide to discover new releases.
            </p>
            {/* 44px targets; the offset keeps the first icon aligned with the text above. */}
            <div className="mt-3 -ml-3 flex items-center">
              <Link
                href="https://www.tiktok.com/@popbox_studio"
                aria-label="Follow PopBox Studio on TikTok"
                className={SOCIAL_LINK_CLASS_NAME}
                target="_blank"
                rel="noopener noreferrer"
              >
                <TikTokIcon className="size-5" />
              </Link>
              <Link
                href="https://www.instagram.com/popbox_studio/"
                aria-label="Follow PopBox Studio on Instagram"
                className={SOCIAL_LINK_CLASS_NAME}
                target="_blank"
                rel="noopener noreferrer"
              >
                <InstagramIcon className="size-5" />
              </Link>
              <Link
                href="https://www.facebook.com/p/PopBox-Studio-61574809973184/"
                aria-label="Follow PopBox Studio on Facebook"
                className={SOCIAL_LINK_CLASS_NAME}
                target="_blank"
                rel="noopener noreferrer"
              >
                <FacebookIcon className="size-5" />
              </Link>
            </div>
            {emailSignup}
          </div>

          <div className="grid grid-cols-2 gap-8 md:grid-cols-4">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Shop</h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link href="/collections/featured" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Featured
                  </Link>
                </li>
                <li>
                  <Link href="/products?type=kuji" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Ichiban Kuji
                  </Link>
                </li>
                <li>
                  <Link href="/collections" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Characters & Series
                  </Link>
                </li>
                <li>
                  <Link href="/products" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    All Products
                  </Link>
                </li>
                <li>
                  <Link href="/search" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Search
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Support</h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link href="/contact" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Contact Us
                  </Link>
                </li>
                <li>
                  <Link href="/faq" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    FAQ
                  </Link>
                </li>
                <li>
                  <Link href="/ichiban-kuji" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    How Ichiban Kuji Works
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Company</h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link href="/about" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    About Us
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-foreground">Legal</h2>
              <ul className="mt-4 space-y-3">
                <li>
                  <Link href="/legal/terms" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Terms of Service
                  </Link>
                </li>
                <li>
                  <Link href="/legal/privacy" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link href="/legal/shipping-returns" className="text-sm text-muted-foreground transition-colors hover:text-foreground">
                    Shipping & Returns
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-4 border-t border-border pt-6 md:flex-row md:items-center md:justify-between">
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} PopBox Studio. All rights reserved.
          </p>
          <div className="flex gap-4">
            <Link href="/legal/privacy" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Privacy Policy</Link>
            <Link href="/legal/terms" className="text-sm text-muted-foreground transition-colors hover:text-foreground">Terms of Service</Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
