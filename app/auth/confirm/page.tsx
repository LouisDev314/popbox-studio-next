import Link from 'next/link';
import { AuthConfirmClient } from '@/components/auth/auth-confirm';
import { BrandLogo } from '@/components/layout/brand-logo';
import { parseAuthConfirmParams } from '@/lib/auth/confirm-link';

type AuthConfirmSearchParams = Record<string, string | string[] | undefined>;

function toUrlSearchParams(searchParams: AuthConfirmSearchParams) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(searchParams)) {
    if (typeof value === 'string') {
      params.set(key, value);
    }
  }
  return params;
}

export default async function AuthConfirmPage({ searchParams }: { searchParams: Promise<AuthConfirmSearchParams> }) {
  const params = parseAuthConfirmParams(toUrlSearchParams(await searchParams));

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm space-y-10">
        <Link href="/" aria-label="PopBox Studio home" className="mx-auto flex w-fit items-center gap-2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <BrandLogo className="size-12" />
          <span className="font-semibold tracking-tight">PopBox Studio</span>
        </Link>
        <AuthConfirmClient params={params} />
      </div>
    </main>
  );
}
