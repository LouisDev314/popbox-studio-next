'use client';

import { useCallback, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { PUBLIC_SHIPPING_SETTINGS_QUERY_KEY } from '@/hooks/use-public-shipping-settings';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn, formatPrice } from '@/lib/utils';
import { getFriendlyErrorMessage } from '@/utils/api-errors';
import { isValidShippingSettings } from '@/utils/shipping';
import type { IShippingSettings, IUpdateShippingSettingsPayload } from '@/interfaces/shipping';

const SHIPPING_SETTINGS_QUERY_KEY = ['admin', 'settings', 'shipping'] as const;
const MONEY_PATTERN = /^\d+(?:\.\d{1,2})?$/;

type ShippingFormState = {
  flatShipping: string;
  calgaryFreeShippingThreshold: string;
  albertaFreeShippingThreshold: string;
  freeShippingThreshold: string;
  currency: IShippingSettings['currency'];
};

type ShippingFormErrors = Partial<Record<keyof ShippingFormState, string>>;

export function centsToDollarInput(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function dollarsToCents(value: string): number {
  return Math.round(Number(value) * 100);
}

function isValidMoney(value: string): boolean {
  return MONEY_PATTERN.test(value.trim()) && Number(value) >= 0;
}

function settingsToForm(settings: IShippingSettings): ShippingFormState {
  return {
    flatShipping: centsToDollarInput(settings.flatShippingCents),
    calgaryFreeShippingThreshold: centsToDollarInput(settings.calgaryFreeShippingThresholdCents),
    albertaFreeShippingThreshold: centsToDollarInput(settings.albertaFreeShippingThresholdCents),
    freeShippingThreshold: centsToDollarInput(settings.freeShippingThresholdCents),
    currency: settings.currency,
  };
}

function validateForm(form: ShippingFormState): ShippingFormErrors {
  const errors: ShippingFormErrors = {};

  if (!isValidMoney(form.flatShipping)) {
    errors.flatShipping = 'Enter a valid amount with up to 2 decimal places.';
  }

  if (!isValidMoney(form.freeShippingThreshold)) {
    errors.freeShippingThreshold = 'Enter a valid amount with up to 2 decimal places.';
  }

  if (!isValidMoney(form.calgaryFreeShippingThreshold)) {
    errors.calgaryFreeShippingThreshold = 'Enter a valid amount with up to 2 decimal places.';
  }

  if (!isValidMoney(form.albertaFreeShippingThreshold)) {
    errors.albertaFreeShippingThreshold = 'Enter a valid amount with up to 2 decimal places.';
  }

  const hasValidThresholdAmounts = [
    form.calgaryFreeShippingThreshold,
    form.albertaFreeShippingThreshold,
    form.freeShippingThreshold,
  ].every(isValidMoney);

  if (hasValidThresholdAmounts) {
    const calgaryThreshold = dollarsToCents(form.calgaryFreeShippingThreshold);
    const albertaThreshold = dollarsToCents(form.albertaFreeShippingThreshold);
    const canadaThreshold = dollarsToCents(form.freeShippingThreshold);

    if (calgaryThreshold > albertaThreshold) {
      errors.calgaryFreeShippingThreshold = 'Calgary threshold must be less than or equal to Alberta.';
      errors.albertaFreeShippingThreshold = 'Alberta threshold must be greater than or equal to Calgary.';
    }

    if (albertaThreshold > canadaThreshold) {
      errors.albertaFreeShippingThreshold = 'Alberta threshold must be less than or equal to Canada.';
      errors.freeShippingThreshold = 'Canada threshold must be greater than or equal to Alberta.';
    }
  }

  if (form.currency !== 'CAD') {
    errors.currency = 'Currency must stay CAD.';
  }

  return errors;
}

function hasErrors(errors: ShippingFormErrors): boolean {
  return Object.values(errors).some(Boolean);
}

function buildPayload(form: ShippingFormState): IUpdateShippingSettingsPayload {
  return {
    flatShippingCents: dollarsToCents(form.flatShipping),
    calgaryFreeShippingThresholdCents: dollarsToCents(form.calgaryFreeShippingThreshold),
    albertaFreeShippingThresholdCents: dollarsToCents(form.albertaFreeShippingThreshold),
    freeShippingThresholdCents: dollarsToCents(form.freeShippingThreshold),
    currency: 'CAD',
  };
}

export function AdminShippingSettingsPage() {
  const queryClient = useQueryClient();
  const [form, setForm] = useState<ShippingFormState>({
    flatShipping: '',
    calgaryFreeShippingThreshold: '',
    albertaFreeShippingThreshold: '',
    freeShippingThreshold: '',
    currency: 'CAD',
  });
  const [errors, setErrors] = useState<ShippingFormErrors>({});
  const [currentPolicy, setCurrentPolicy] = useState<IShippingSettings | null>(null);
  const [requestErrorMessage, setRequestErrorMessage] = useState<string | null>(null);
  const isDirty = currentPolicy !== null && JSON.stringify(form) !== JSON.stringify(settingsToForm(currentPolicy));

  useUnsavedChangesGuard(isDirty);

  const syncSettings = useCallback((nextSettings: IShippingSettings) => {
    setForm(settingsToForm(nextSettings));
    setCurrentPolicy(nextSettings);
    setErrors({});
    setRequestErrorMessage(null);
  }, []);

  const handleQuerySuccess = useCallback((response: { data: { data: IShippingSettings } }) => {
    // A refresh must not replace what the admin is typing.
    if (isDirty) {
      return;
    }

    if (!isValidShippingSettings(response.data.data)) {
      setRequestErrorMessage('Shipping settings are invalid. Please refresh or contact support.');
      return;
    }

    syncSettings(response.data.data);
  }, [isDirty, syncSettings]);

  const {
    data: settingsRes,
    error: queryError,
    isError,
    isPending,
  } = useCustomizeQuery<IShippingSettings>({
    queryKey: SHIPPING_SETTINGS_QUERY_KEY,
    queryFn: QueryConfigs.fetchAdminShippingSettings,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
    onSuccess: handleQuerySuccess,
  });

  const { mutation: updateSettings, isPending: isSaving } = useCustomizeMutation<
    IShippingSettings,
    IUpdateShippingSettingsPayload
  >({
    mutationFn: MutationConfigs.updateAdminShippingSettings,
    onSuccess: (response) => {
      queryClient.setQueryData(SHIPPING_SETTINGS_QUERY_KEY, response);
      syncSettings(response.data.data);
      toast.success('Shipping settings saved.');
      // Also drops a refresh that started before the save, whose answer would put the old values back.
      void queryClient.invalidateQueries({ queryKey: SHIPPING_SETTINGS_QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: PUBLIC_SHIPPING_SETTINGS_QUERY_KEY });
    },
    onError: (error) => {
      const friendlyMessage = getFriendlyErrorMessage(error);

      setRequestErrorMessage(friendlyMessage);
    },
  });

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setRequestErrorMessage(null);

    const nextErrors = validateForm(form);
    setErrors(nextErrors);

    if (hasErrors(nextErrors)) {
      return;
    }

    updateSettings(buildPayload(form));
  };

  const activePolicy = currentPolicy ?? (
    !hasErrors(validateForm(form))
      && form.flatShipping
      && form.calgaryFreeShippingThreshold
      && form.albertaFreeShippingThreshold
      && form.freeShippingThreshold
      ? buildPayload(form)
      : null
  );

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-8 flex flex-col gap-2">
        <p className="text-sm font-medium uppercase tracking-[0.18em] text-[#8f7f63]">Settings</p>
        <h1 className="text-2xl font-semibold tracking-tight text-[#111827]">Shipping Settings</h1>
      </div>

      {isPending ? (
        <ShippingSettingsSkeleton />
      ) : isError && !settingsRes ? (
        <ErrorAlert message={getFriendlyErrorMessage(queryError, 'Unable to load shipping settings. Please refresh and try again.')} />
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <form
            className="rounded-2xl border border-[#dfd5c5] bg-[#fbfaf7] p-5 shadow-sm sm:p-6"
            onSubmit={handleSubmit}
          >
            {requestErrorMessage ? (
              <ErrorAlert className="mb-5" message={requestErrorMessage} />
            ) : null}

            <div className="grid gap-5 sm:grid-cols-2">
              <MoneyField
                error={errors.flatShipping}
                label="Flat shipping rate"
                onChange={(value) => setForm((previous) => ({ ...previous, flatShipping: value }))}
                value={form.flatShipping}
              />
              <MoneyField
                error={errors.calgaryFreeShippingThreshold}
                label="Calgary free shipping threshold"
                onChange={(value) => setForm((previous) => ({ ...previous, calgaryFreeShippingThreshold: value }))}
                value={form.calgaryFreeShippingThreshold}
              />
              <MoneyField
                error={errors.albertaFreeShippingThreshold}
                label="Alberta free shipping threshold"
                onChange={(value) => setForm((previous) => ({ ...previous, albertaFreeShippingThreshold: value }))}
                value={form.albertaFreeShippingThreshold}
              />
              <MoneyField
                error={errors.freeShippingThreshold}
                label="Canada free shipping threshold"
                onChange={(value) => setForm((previous) => ({ ...previous, freeShippingThreshold: value }))}
                value={form.freeShippingThreshold}
              />
            </div>

            <div className="mt-5 max-w-xs">
              <Label htmlFor="shipping-currency" className="text-sm font-medium text-[#111827]">
                Currency
              </Label>
              <Input
                id="shipping-currency"
                readOnly
                value={form.currency}
                className="mt-2 h-11 rounded-xl border-[#dfd5c5] bg-[#f3eee6] text-[#6b7280]"
              />
              {errors.currency ? (
                <p className="mt-2 text-sm text-red-700">{errors.currency}</p>
              ) : null}
            </div>

            <div className="mt-6 space-y-2 rounded-xl border border-[#e4dccf] bg-white p-4 text-sm text-[#6b7280]">
              <p>Thresholds use the merchandise subtotal before tax and shipping.</p>
              <p>Calgary eligibility is determined from the shipping postal code.</p>
              <p>Existing orders are not recalculated.</p>
            </div>

            <div className="mt-6 flex justify-end border-t border-[#e4dccf] pt-5">
              <Button
                type="submit"
                disabled={isSaving}
                className="h-11 w-full rounded-xl bg-[#111827] px-5 text-sm font-semibold text-white hover:bg-[#1f2937] disabled:opacity-60 sm:w-auto"
              >
                {isSaving ? 'Saving...' : 'Save shipping settings'}
              </Button>
            </div>
          </form>

          <CurrentPolicyCard settings={activePolicy} />
        </div>
      )}
    </div>
  );
}

function MoneyField({
  error,
  label,
  onChange,
  value,
}: {
  error?: string;
  label: string;
  onChange: (value: string) => void;
  value: string;
}) {
  const inputId = label.toLowerCase().replace(/\s+/g, '-');

  return (
    <div>
      <Label htmlFor={inputId} className="text-sm font-medium text-[#111827]">
        {label}
      </Label>
      <div className="relative mt-2">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-[#6b7280]">
          $
        </span>
        <Input
          id={inputId}
          inputMode="decimal"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={cn(
            'h-11 rounded-xl bg-white pl-7 text-[#111827]',
            error && 'border-red-300 focus-visible:ring-red-200',
          )}
          placeholder="0.00"
        />
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="mt-2 flex items-center gap-1.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {error}
        </p>
      ) : null}
    </div>
  );
}

function CurrentPolicyCard({
  settings,
}: {
  settings: IShippingSettings | IUpdateShippingSettingsPayload | null;
}) {
  return (
    <aside className="rounded-2xl border border-[#dfd5c5] bg-[#fff9ef] p-5 shadow-sm">
      <div className="flex items-center gap-2 text-sm font-semibold text-[#111827]">
        <CheckCircle2 className="h-4 w-4 text-[#11844d]" />
        Current policy
      </div>
      {settings ? (
        <div className="mt-4 space-y-3 text-sm leading-6 text-[#4b5563]">
          <p>
            Calgary free shipping{' '}
            <span className="font-semibold text-[#111827]">
              {formatPrice(settings.calgaryFreeShippingThresholdCents, settings.currency)} CAD
            </span>{' '}
            or more.
          </p>
          <p>
            Alberta free shipping{' '}
            <span className="font-semibold text-[#111827]">
              {formatPrice(settings.albertaFreeShippingThresholdCents, settings.currency)} CAD
            </span>{' '}
            or more.
          </p>
          <p>
            Canada free shipping{' '}
            <span className="font-semibold text-[#111827]">
              {formatPrice(settings.freeShippingThresholdCents, settings.currency)} CAD
            </span>{' '}
            or more.
          </p>
          <p>
            Flat shipping{' '}
            <span className="font-semibold text-[#111827]">
              {formatPrice(settings.flatShippingCents, settings.currency)} CAD
            </span>{' '}
            across Canada.
          </p>
        </div>
      ) : (
        <p className="mt-4 text-sm text-[#6b7280]">Save valid shipping settings to preview the policy.</p>
      )}
    </aside>
  );
}

function ShippingSettingsSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="rounded-2xl border border-[#dfd5c5] bg-[#fbfaf7] p-6">
        <div className="grid gap-5 sm:grid-cols-2">
          <div className="h-20 animate-pulse rounded-xl bg-[#eee5d8]" />
          <div className="h-20 animate-pulse rounded-xl bg-[#eee5d8]" />
        </div>
        <div className="mt-5 h-20 max-w-xs animate-pulse rounded-xl bg-[#eee5d8]" />
      </div>
      <div className="h-44 animate-pulse rounded-2xl bg-[#eee5d8]" />
    </div>
  );
}
