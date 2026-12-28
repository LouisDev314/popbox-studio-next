'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { AxiosError } from 'axios';
import Link from 'next/link';
import { type KeyboardEvent, type ReactNode, type Ref, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { type Control, Controller, type FieldPath, useForm, useWatch } from 'react-hook-form';
import * as z from 'zod';
import MutationConfigs from '@/configs/api/mutation-config';
import { CheckoutHandoffOverlay } from '@/components/cart/checkout-handoff-overlay';
import { CheckoutButton } from '@/components/cart/checkout-button';
import { CartSummary } from '@/components/cart/cart-summary';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/error-alert';
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Button } from '@/components/ui/button';
import { useCustomerAuth } from '@/components/auth/customer-auth-provider';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { useCartStore } from '@/hooks/use-cart';
import { useCheckoutUiStore } from '@/hooks/use-checkout-ui';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import {
  type GoogleAddressAutocompleteOption,
  useGoogleAddressAutocomplete,
} from '@/hooks/use-google-address-autocomplete';
import {
  CHECKOUT_EXPIRED_MESSAGE,
  CHECKOUT_PAYMENT_PENDING_MESSAGE,
  useStartCheckout,
} from '@/hooks/use-start-checkout';
import { type ICartSummary } from '@/interfaces/cart';
import {
  type CheckoutQuoteData,
  type CheckoutCustomerInput,
  type CheckoutQuoteRequest,
  type CheckoutSessionRequest,
  type SuggestedShippingAddress,
} from '@/interfaces/checkout';
import { type IBaseApiResponse } from '@/interfaces/api-response';
import { cn } from '@/lib/utils';
import {
  getCartItemErrorMessage,
  getCheckoutAddressError,
  getApiErrorCode,
  getCheckoutQuoteErrorMessage,
} from '@/utils/api-errors';
import {
  areShippingAddressesEquivalent,
  buildCheckoutRequest,
  CHECKOUT_DRAFT_STORAGE_KEY,
  CANADIAN_POSTAL_INVALID_MESSAGE,
  CANADIAN_POSTAL_PROVINCE_MISMATCH_MESSAGE,
  CANADIAN_PROVINCES,
  formatCanadianPostalCode,
  getProvinceForPostalCode,
  isCanadianPostalCode,
  isCanadianProvinceCode,
  readSavedCheckoutDetails,
  saveCheckoutDetails,
  shouldConfirmSuggestedAddress,
} from '@/utils/checkout';
import {
  CANADIAN_PHONE_INVALID_MESSAGE,
  CANADIAN_PHONE_REQUIRED_MESSAGE,
  formatCanadianPhone,
  normalizeCanadianPhone,
} from '@/utils/phone';

const invalidControlClassName =
  '!border-destructive/80 focus-visible:!border-destructive focus-visible:!ring-destructive';

const checkoutFormSchema = z.object({
  customerNote: z.string().trim().max(200, 'Order note must be 200 characters or fewer.').optional(),
  email: z.string().trim().min(1, 'Email is required.').email('Enter a valid email address.'),
  phone: z.string()
    .trim()
    .min(1, CANADIAN_PHONE_REQUIRED_MESSAGE)
    .refine((value) => normalizeCanadianPhone(value) !== null, CANADIAN_PHONE_INVALID_MESSAGE),
  shippingAddress: z.object({
    fullName: z.string().trim().min(1, 'Full name is required.').max(240, 'Full name must be 240 characters or fewer.'),
    line1: z.string().trim().min(1, 'Street address is required.').max(240, 'Street address must be 240 characters or fewer.'),
    line2: z.string().trim().max(240, 'Address line 2 must be 240 characters or fewer.').optional(),
    city: z.string().trim().min(1, 'City is required.').max(120, 'City must be 120 characters or fewer.'),
    province: z.enum(CANADIAN_PROVINCES.map((province) => province.code), {
      message: 'Choose a Canadian province or territory.',
    }),
    postalCode: z.string()
      .trim()
      .min(1, 'Postal code is required.')
      .max(20, 'Postal code must be 20 characters or fewer.')
      .refine(isCanadianPostalCode, CANADIAN_POSTAL_INVALID_MESSAGE),
    countryCode: z.literal('CA'),
  }).superRefine((address, context) => {
    const postalProvince = getProvinceForPostalCode(address.postalCode);
    if (postalProvince && address.province && postalProvince !== address.province) {
      context.addIssue({ code: 'custom', path: ['postalCode'], message: CANADIAN_POSTAL_PROVINCE_MISMATCH_MESSAGE });
    }
  }),
});

type CheckoutFormValues = z.infer<typeof checkoutFormSchema>;

// Form order, so the hint lists problems in the order the shopper meets them. Labels match the visible field labels.
const CHECKOUT_FIELD_LABELS: ReadonlyArray<readonly [FieldPath<CheckoutFormValues>, string]> = [
  ['email', 'Email'],
  ['phone', 'Phone'],
  ['shippingAddress.fullName', 'Full name'],
  ['shippingAddress.line1', 'Street address'],
  ['shippingAddress.line2', 'Apartment, suite, etc.'],
  ['shippingAddress.city', 'City'],
  ['shippingAddress.province', 'Province'],
  ['shippingAddress.postalCode', 'Postal code'],
  ['customerNote', 'Order note'],
];

type WatchedCheckoutFormValues = Partial<Omit<CheckoutFormValues, 'shippingAddress'>> & {
  shippingAddress?: Partial<CheckoutFormValues['shippingAddress']>;
};

type TQuoteState =
  | { data: CheckoutQuoteData; errorMessage: null; key: string; status: 'success' }
  | { data: null; errorMessage: string; key: string | null; status: 'error' }
  | { data: null; errorMessage: null; key: string | null; status: 'idle' | 'pending' };

type TAddressConfirmationState = {
  source: 'quote' | 'session';
  kind?: 'manual' | 'correction';
  proof?: string;
  requestKey?: string;
  suggestedAddress: SuggestedShippingAddress;
} | null;

function getCheckoutDraftId(): string {
  const draftId = crypto.randomUUID();
  try {
    const existing = window.sessionStorage.getItem(CHECKOUT_DRAFT_STORAGE_KEY);
    if (existing && z.uuid().safeParse(existing).success) return existing;
    window.sessionStorage.setItem(CHECKOUT_DRAFT_STORAGE_KEY, draftId);
  } catch {
    // The persisted destination guard also applies when browser storage is unavailable.
  }
  return draftId;
}

/** Whatever the shopper has already typed on this page wins over what was saved. */
function fillBlankCheckoutValues(
  current: CheckoutFormValues,
  saved: NonNullable<ReturnType<typeof readSavedCheckoutDetails>>,
): CheckoutFormValues {
  const address = current.shippingAddress;
  const savedAddress = saved.shippingAddress;

  return {
    customerNote: current.customerNote || saved.customerNote,
    email: current.email || saved.email,
    phone: current.phone || saved.phone,
    shippingAddress: {
      countryCode: 'CA',
      fullName: address.fullName || savedAddress.fullName,
      line1: address.line1 || savedAddress.line1,
      line2: address.line2 || savedAddress.line2,
      city: address.city || savedAddress.city,
      province: address.province
        || (isCanadianProvinceCode(savedAddress.province) ? savedAddress.province : address.province),
      postalCode: address.postalCode || savedAddress.postalCode,
    },
  };
}

function addressProofKey(request: CheckoutQuoteRequest, authMode: 'customer' | 'guest', customerId?: string) {
  const { line1, line2, city, province, postalCode, countryCode } = request.shippingAddress;
  return JSON.stringify([authMode, customerId, request.email, line1, line2, city, province, postalCode, countryCode]);
}

function createCheckoutRequestKey(data: CheckoutQuoteRequest, authMode: 'customer' | 'guest' = 'guest'): string {
  const { customerNote: _customerNote, addressProof: _proof, checkoutDraftId: _draft, ...quoteRelevantData } = data;

  return JSON.stringify({ authMode, request: quoteRelevantData });
}

function createUnconfirmedCheckoutRequestKey(data: CheckoutQuoteRequest, authMode: 'customer' | 'guest' = 'guest'): string {
  const { confirmedAddress: _confirmedAddress, ...unconfirmedData } = data;

  return createCheckoutRequestKey(unconfirmedData, authMode);
}

function createCheckoutCustomerInput(
  values: WatchedCheckoutFormValues,
  account?: { firstName: string | null; lastName: string | null },
): CheckoutCustomerInput {
  return {
    email: values.email ?? '',
    firstName: account?.firstName ?? null,
    lastName: account?.lastName ?? null,
    phone: values.phone ?? '',
    shippingAddress: {
      city: values.shippingAddress?.city ?? '',
      countryCode: 'CA',
      fullName: values.shippingAddress?.fullName ?? '',
      line1: values.shippingAddress?.line1 ?? '',
      line2: values.shippingAddress?.line2 ?? '',
      phone: null,
      postalCode: values.shippingAddress?.postalCode ?? '',
      province: values.shippingAddress?.province ?? '',
    },
  };
}

function isCheckoutReady(params: {
  currentRequestKey: string | null;
  hasHydrated: boolean;
  invalidItemCount: number;
  isCheckingOut: boolean;
  itemCount: number;
  requestIsValid: boolean;
  quoteState: TQuoteState;
  canResume: boolean;
}): boolean {
  return Boolean(
    params.hasHydrated
    && params.itemCount > 0
    && params.invalidItemCount === 0
    && params.requestIsValid
    && (params.canResume || (params.quoteState.status === 'success'
      && params.quoteState.key === params.currentRequestKey))
    && !params.isCheckingOut,
  );
}

function AddressAutocompleteInput({ inputRef, ...props }: {
  disabled: boolean;
  field: {
    name: string;
    onBlur: () => void;
    onChange: (value: string) => void;
    value: string;
  };
  // Lets React Hook Form focus this field when it is the first one with a problem.
  inputRef: Ref<HTMLInputElement>;
  invalid: boolean;
  onAddressSelected: (values: Partial<CheckoutFormValues['shippingAddress']>) => void;
  onManualAddressChanged: () => void;
}) {
  const [hasFocus, setHasFocus] = useState(false);
  const autocomplete = useGoogleAddressAutocomplete({
    active: hasFocus,
    disabled: props.disabled,
    input: props.field.value,
  });
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const listboxId = 'checkout-line1-suggestions';
  const visibleSuggestions = autocomplete.suggestions;
  const activeHighlightedIndex =
    visibleSuggestions.length === 0
      ? -1
      : highlightedIndex >= 0 && highlightedIndex < visibleSuggestions.length
        ? highlightedIndex
        : 0;

  const handleSelectSuggestion = useCallback(async (suggestion: GoogleAddressAutocompleteOption) => {
    props.onManualAddressChanged();

    const values = await autocomplete.selectSuggestion(suggestion);
    if (values) props.onAddressSelected(values);
  }, [autocomplete, props]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (visibleSuggestions.length === 0) {
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setHighlightedIndex((activeHighlightedIndex + 1) % visibleSuggestions.length);
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      setHighlightedIndex(
        activeHighlightedIndex <= 0
          ? visibleSuggestions.length - 1
          : activeHighlightedIndex - 1,
      );
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      autocomplete.endSearch();
      return;
    }

    if (event.key === 'Enter' && activeHighlightedIndex >= 0) {
      event.preventDefault();
      void handleSelectSuggestion(visibleSuggestions[activeHighlightedIndex]);
    }
  }

  return (
    <div className="relative">
      <Input
        ref={inputRef}
        id="checkout-line1"
        name={props.field.name}
        autoComplete="address-line1"
        value={props.field.value}
        disabled={props.disabled}
        aria-required="true"
        aria-invalid={props.invalid}
        aria-describedby={props.invalid ? 'checkout-line1-error' : undefined}
        aria-autocomplete="list"
        aria-controls={visibleSuggestions.length > 0 ? listboxId : undefined}
        aria-expanded={visibleSuggestions.length > 0}
        className={cn(props.invalid && invalidControlClassName)}
        onFocus={() => setHasFocus(true)}
        onBlur={() => {
          props.field.onBlur();
          setHasFocus(false);
          autocomplete.endSearch();
        }}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          const nextValue = event.target.value;

          if (nextValue.trim().length < 4) {
            autocomplete.endSearch();
          }

          autocomplete.resetSelectionSuppression();
          props.field.onChange(nextValue);
          props.onManualAddressChanged();
        }}
      />
      {autocomplete.errorMessage ? <p className="mt-1 text-xs text-muted-foreground" role="status">{autocomplete.errorMessage}</p> : null}
      {visibleSuggestions.length > 0 ? (
        <div
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-[calc(100%+0.25rem)] z-50 overflow-hidden rounded-xl border border-border bg-popover shadow-lg"
        >
          {visibleSuggestions.map((suggestion, index) => (
            <button
              key={suggestion.id}
              type="button"
              role="option"
              aria-selected={index === activeHighlightedIndex}
              className={cn(
                'block w-full px-3 py-2 text-left text-sm transition-colors hover:bg-accent',
                index === activeHighlightedIndex && 'bg-accent',
              )}
              onMouseEnter={() => setHighlightedIndex(index)}
              onMouseDown={(event) => {
                event.preventDefault();
              }}
              onClick={() => {
                void handleSelectSuggestion(suggestion);
              }}
            >
              {suggestion.description}
            </button>
          ))}
          <div className="border-t px-3 py-1 text-right text-xs text-muted-foreground">Google Maps</div>
        </div>
      ) : null}
    </div>
  );
}

interface ICartCheckoutPanelProps {
  children?: ReactNode;
  summary?: ICartSummary;
  summaryNote?: ReactNode;
}

function CheckoutHandoffOverlayMount(props: { isActive: boolean }) {
  if (!props.isActive) {
    return null;
  }

  return <CheckoutHandoffOverlay />;
}

function CheckoutCustomerNoteField(props: {
  control: Control<CheckoutFormValues>;
  disabled: boolean;
  noteLength: number;
}) {
  return (
    <Controller
      name="customerNote"
      control={props.control}
      render={({ field, fieldState }) => (
        <Field data-invalid={fieldState.invalid}>
          <div className="flex items-center justify-between gap-3">
            <FieldLabel htmlFor="checkout-customer-note">Order Note (optional)</FieldLabel>
            <span id="checkout-customer-note-count" className="shrink-0 text-xs text-muted-foreground">
              {props.noteLength}
              {' / 200'}
            </span>
          </div>
          <Textarea
            {...field}
            id="checkout-customer-note"
            placeholder="Anything we should know about your order?"
            maxLength={200}
            aria-describedby="checkout-customer-note-count"
            disabled={props.disabled}
            aria-invalid={fieldState.invalid}
            className={cn(
              'min-h-24 resize-y placeholder:text-sm md:placeholder:text-xs',
              fieldState.invalid && invalidControlClassName,
            )}
          />
          {fieldState.invalid ? <FieldError errors={[fieldState.error]} /> : null}
        </Field>
      )}
    />
  );
}

function AddressConfirmationPrompt(props: {
  confirmation: TAddressConfirmationState;
  onAccept: () => void;
  onEdit: () => void;
}) {
  if (!props.confirmation) {
    return null;
  }

  const { suggestedAddress } = props.confirmation;

  return (
    <div className="rounded-2xl border border-border bg-muted/30 p-4" role="status" aria-live="polite">
      <div className="space-y-2">
        <h4 className="text-base font-semibold text-foreground">Confirm your shipping address</h4>
        {props.confirmation.kind === 'manual' ? (
          <p className="text-sm text-muted-foreground">
            Address verification is unavailable. Review the address you entered. We’ll check it before shipping.
          </p>
        ) : null}
        <div className="rounded-xl bg-background px-3 py-2 text-sm text-foreground">
          <p className="font-medium">{suggestedAddress.line1}</p>
          {suggestedAddress.line2 ? (
            <p>{suggestedAddress.line2}</p>
          ) : null}
          <p>
            {suggestedAddress.city}
            {', '}
            {suggestedAddress.province}
            {' '}
            {suggestedAddress.postalCode}
          </p>
          <p>Canada</p>
          {props.confirmation.kind !== 'manual' ? <p className="mt-1 text-xs text-muted-foreground">Google Maps</p> : null}
        </div>
      </div>
      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        <Button type="button" onClick={props.onAccept}>
          {props.confirmation.kind === 'manual' ? 'Confirm entered address' : 'Use suggested address'}
        </Button>
        <Button type="button" variant="outline" onClick={props.onEdit}>
          Edit address
        </Button>
      </div>
    </div>
  );
}

function getBlockingAlertTitle(
  message: string | null | undefined,
  context: { isQuoteErrorShown: boolean; quoteNotice: string | null },
): string | undefined {
  if (!message) return undefined;
  if (message === CHECKOUT_PAYMENT_PENDING_MESSAGE) return 'Payment in progress';
  if (message === CHECKOUT_EXPIRED_MESSAGE) return 'Checkout expired';
  if (message === context.quoteNotice) return 'Totals updated';
  if (context.isQuoteErrorShown) return 'We couldn’t calculate your total';
  return undefined;
}

// eslint-disable-next-line complexity -- Checkout coordinates quote, confirmation, and Stripe handoff states in one form boundary.
export function CartCheckoutPanel(props: ICartCheckoutPanelProps = {}) {
  const auth = useCustomerAuth();
  const invalidItems = useCartStore((state) => state.invalidItems);
  const items = useCartStore((state) => state.items);
  const hasHydrated = useCartStore((state) => state.hasHydrated);
  const getCartSummary = useCartStore((state) => state.getCartSummary);
  const clearCheckoutDialog = useCheckoutUiStore((state) => state.clearCheckoutDialog);
  const showCheckoutDialog = useCheckoutUiStore((state) => state.showCheckoutDialog);
  const {
    checkoutDialog,
    checkoutErrorMessage,
    getResumableCheckout,
    isCheckingOut,
    releaseOutdatedCheckout,
    startCheckout,
  } = useStartCheckout();
  const draftIdRef = useRef<string | null>(null);
  const hasRestoredDetailsRef = useRef(false);
  // The account that typed the details. It stays with them if the shopper signs out on this page.
  const detailsOwnerRef = useRef<string | null>(null);
  const [quoteRefresh, setQuoteRefresh] = useState(0);
  const [quoteNotice, setQuoteNotice] = useState<string | null>(null);
  const [resumableRequest, setResumableRequest] = useState<CheckoutSessionRequest | null>(null);
  const submittedClearance = useRef<{ key: string; proof: string } | null>(null);
  const acceptedProof = useRef<{ key: string; proof: string; expiresAt: number } | null>(null);
  const [addressConfirmation, setAddressConfirmation] = useState<TAddressConfirmationState>(null);
  const [acceptedSuggestedAddress, setAcceptedSuggestedAddress] = useState<SuggestedShippingAddress | null>(null);
  const [confirmedAddressRequestKey, setConfirmedAddressRequestKey] = useState<string | null>(null);
  const [formErrorMessage, setFormErrorMessage] = useState<string | null>(null);
  const [hasCheckoutSessionSucceeded, setHasCheckoutSessionSucceeded] = useState(false);
  const [pendingConfirmedCheckoutKey, setPendingConfirmedCheckoutKey] = useState<string | null>(null);
  const checkoutSessionSucceededRef = useRef(false);
  const [quoteState, setQuoteState] = useState<TQuoteState>({
    data: null,
    errorMessage: null,
    key: null,
    status: 'idle',
  });
  const authMode = auth.status === 'customer' ? 'customer' : 'guest';
  const isAuthResolved = auth.status === 'signedOut'
    || auth.status === 'customer';
  const authBlockingMessage = auth.status === 'conflict'
    ? 'We could not safely link this sign-in to your customer account. Open Account Help or sign out before checking out.'
    : auth.status === 'unavailable'
      ? 'We could not verify your signed-in account for checkout. Try again or sign out before continuing as a guest.'
      : null;
  const accountNames = useMemo(() => auth.status === 'customer' ? {
    firstName: auth.profile?.firstName ?? null,
    lastName: auth.profile?.lastName ?? null,
  } : undefined, [auth.profile?.firstName, auth.profile?.lastName, auth.status]);

  const form = useForm<CheckoutFormValues>({
    defaultValues: {
      customerNote: '',
      email: '',
      phone: '',
      shippingAddress: {
        city: '',
        countryCode: 'CA',
        fullName: '',
        line1: '',
        line2: '',
        postalCode: '',
        province: undefined,
      },
    },
    // Flag a field once the shopper leaves it, then re-check as they fix it.
    mode: 'onTouched',
    resolver: zodResolver(checkoutFormSchema),
  });

  const watchedValues = useWatch({ control: form.control });
  const watchedShippingAddress = watchedValues.shippingAddress;
  const watchedCustomerNote = watchedValues.customerNote ?? '';
  const watchedEmail = watchedValues.email ?? '';
  const watchedPhone = watchedValues.phone ?? '';
  const watchedShippingCity = watchedShippingAddress?.city ?? '';
  const watchedShippingFullName = watchedShippingAddress?.fullName ?? '';
  const watchedShippingLine1 = watchedShippingAddress?.line1 ?? '';
  const watchedShippingLine2 = watchedShippingAddress?.line2 ?? '';
  const watchedShippingPostalCode = watchedShippingAddress?.postalCode ?? '';
  const watchedShippingProvince = watchedShippingAddress?.province;
  const quoteCustomerInput = useMemo(
    () => createCheckoutCustomerInput({
      email: watchedEmail,
      phone: watchedPhone,
      shippingAddress: {
        city: watchedShippingCity,
        countryCode: 'CA',
        fullName: watchedShippingFullName,
        line1: watchedShippingLine1,
        line2: watchedShippingLine2,
        postalCode: watchedShippingPostalCode,
        province: watchedShippingProvince,
      },
    }, accountNames),
    [
      watchedEmail,
      watchedPhone,
      watchedShippingCity,
      watchedShippingFullName,
      watchedShippingLine1,
      watchedShippingLine2,
      watchedShippingPostalCode,
      watchedShippingProvince,
      accountNames,
    ],
  );
  const customerNoteLength = watchedCustomerNote.length;
  const baseRequestResult = useMemo(
    () => buildCheckoutRequest(items, quoteCustomerInput, {
      includeCustomerNote: false,
    }),
    [items, quoteCustomerInput],
  );
  const baseRequestKey = baseRequestResult.success ? createCheckoutRequestKey(baseRequestResult.data, authMode) : null;
  const requestResult = useMemo(
    () => buildCheckoutRequest(items, quoteCustomerInput, {
      confirmedAddress: Boolean(baseRequestKey && confirmedAddressRequestKey === baseRequestKey),
      includeCustomerNote: false,
    }),
    [baseRequestKey, confirmedAddressRequestKey, items, quoteCustomerInput],
  );
  const sessionRequestResult = useMemo(
    () => buildCheckoutRequest(items, { ...quoteCustomerInput, customerNote: watchedCustomerNote }, {
      confirmedAddress: Boolean(baseRequestKey && confirmedAddressRequestKey === baseRequestKey),
    }),
    [baseRequestKey, confirmedAddressRequestKey, items, quoteCustomerInput, watchedCustomerNote],
  );
  const sessionRequestResultRef = useRef(sessionRequestResult);
  const sessionPayload = sessionRequestResult.success ? JSON.stringify(sessionRequestResult.data) : null;
  const accountId = auth.status === 'customer' ? auth.user?.id : undefined;

  useEffect(() => {
    draftIdRef.current ??= getCheckoutDraftId();
  }, []);

  useEffect(() => {
    let current = true;
    if (sessionPayload) {
      const data = JSON.parse(sessionPayload) as CheckoutSessionRequest;
      void getResumableCheckout(data).then((attempt) => {
        if (current) setResumableRequest(attempt);
      });
    }
    return () => { current = false; };
  }, [getResumableCheckout, sessionPayload]);
  const canResume = Boolean(resumableRequest && sessionPayload && (
    JSON.stringify(resumableRequest) === sessionPayload ||
    JSON.stringify({ ...JSON.parse(sessionPayload) as CheckoutSessionRequest, confirmedAddress: true }) === JSON.stringify(resumableRequest)
  ));
  const currentRequestKey = requestResult.success ? createCheckoutRequestKey(requestResult.data, authMode) : null;
  const debouncedRequestKey = useDebouncedValue(currentRequestKey, 400);
  const isQuoteCurrent = quoteState.key === currentRequestKey;

  useEffect(() => {
    sessionRequestResultRef.current = sessionRequestResult;
  }, [sessionRequestResult]);

  // Runs before the account details below, which only fill what is still empty.
  useEffect(() => {
    if (!isAuthResolved || hasRestoredDetailsRef.current) {
      return;
    }

    hasRestoredDetailsRef.current = true;
    const saved = readSavedCheckoutDetails();
    // Details typed while signed in never show to a guest or to another account.
    if (!saved || (saved.customerId && saved.customerId !== accountId)) {
      return;
    }

    detailsOwnerRef.current = saved.customerId;
    form.reset(fillBlankCheckoutValues(form.getValues(), saved));
  }, [accountId, form, isAuthResolved]);

  useEffect(() => {
    if (!hasRestoredDetailsRef.current) {
      return;
    }

    detailsOwnerRef.current ??= accountId ?? null;
    const { customerNote, email, phone, shippingAddress } = form.getValues();
    saveCheckoutDetails({
      customerId: detailsOwnerRef.current,
      customerNote: customerNote ?? '',
      email,
      phone,
      shippingAddress: {
        fullName: shippingAddress.fullName,
        line1: shippingAddress.line1,
        line2: shippingAddress.line2 ?? '',
        city: shippingAddress.city,
        province: shippingAddress.province ?? '',
        postalCode: shippingAddress.postalCode,
      },
    });
  }, [accountId, form, isAuthResolved, watchedValues]);

  useEffect(() => {
    if (auth.status !== 'customer' || !auth.email) {
      return;
    }

    form.setValue('email', auth.email, { shouldDirty: false, shouldValidate: true });

    if (!form.getFieldState('phone').isDirty && !form.getValues('phone') && auth.profile?.phone) {
      form.setValue('phone', formatCanadianPhone(auth.profile.phone) ?? auth.profile.phone, {
        shouldDirty: false,
        // Touch it so a saved non-Canadian profile phone shows its error instead of silently blocking the quote.
        shouldTouch: true,
        shouldValidate: true,
      });
    }

    if (!form.getFieldState('shippingAddress.fullName').isDirty && !form.getValues('shippingAddress.fullName')) {
      const fullName = [auth.profile?.firstName, auth.profile?.lastName].filter(Boolean).join(' ');
      if (fullName) {
        form.setValue('shippingAddress.fullName', fullName, { shouldDirty: false, shouldValidate: true });
      }
    }
  }, [auth.email, auth.profile, auth.status, form]);
  const handleAddressConfirmationRequired = useCallback((
    source: 'quote' | 'session',
    suggestedAddress: SuggestedShippingAddress,
    request: CheckoutQuoteRequest,
  ) => {
    const requestMatchesSuggestion = !shouldConfirmSuggestedAddress(request.shippingAddress, suggestedAddress);
    const acceptedMatchesSuggestion = Boolean(
      acceptedSuggestedAddress
      && areShippingAddressesEquivalent(acceptedSuggestedAddress, suggestedAddress),
    );
    const currentAcceptedRequest = (
      acceptedSuggestedAddress
      && baseRequestResult.success
      && areShippingAddressesEquivalent(baseRequestResult.data.shippingAddress, acceptedSuggestedAddress)
    )
      ? baseRequestResult.data
      : null;
    const requestToConfirm = requestMatchesSuggestion
      ? request
      : acceptedMatchesSuggestion && currentAcceptedRequest
        ? currentAcceptedRequest
        : null;

    if (requestToConfirm) {
      const confirmedRequest = {
        ...requestToConfirm,
        confirmedAddress: true,
      };

      setConfirmedAddressRequestKey(createUnconfirmedCheckoutRequestKey(requestToConfirm, authMode));
      setPendingConfirmedCheckoutKey(
        source === 'session'
          ? createCheckoutRequestKey(confirmedRequest, authMode)
          : null,
      );
      setAddressConfirmation(null);
      setFormErrorMessage(null);
      return;
    }

    if (acceptedMatchesSuggestion) {
      setAddressConfirmation(null);
      setFormErrorMessage(null);
      return;
    }

    setAddressConfirmation({
      source,
      suggestedAddress,
    });
    setFormErrorMessage(null);
  }, [acceptedSuggestedAddress, authMode, baseRequestResult]);

  const { mutation: createCheckoutQuote } = useCustomizeMutation<
    CheckoutQuoteData,
    { data: CheckoutQuoteRequest; signal: AbortSignal }
  >({
    retry: false,
    mutationFn: async ({ data, signal }) => {
      const session = sessionRequestResultRef.current;
      // A checkout that is being created right now isn't outdated.
      if (session.success && !useCheckoutUiStore.getState().isCheckingOut) {
        await releaseOutdatedCheckout(session.data);
      }

      return auth.status === 'customer'
        ? MutationConfigs.createAuthenticatedCheckoutQuote(data, signal)
        : MutationConfigs.createCheckoutQuote(data, signal);
    },
  });

  const handleCheckoutSessionSuccess = useCallback(() => {
    checkoutSessionSucceededRef.current = true;
    setHasCheckoutSessionSucceeded(true);
    setFormErrorMessage(null);
    setAddressConfirmation(null);
    setPendingConfirmedCheckoutKey(null);
  }, []);

  // The cart is read again whenever a checkout ends. These keep an unchanged order from being quoted again then:
  // the stock held by the shopper's own unpaid checkout would come back as sold out.
  const confirmQuotedAddress = useEffectEvent(handleAddressConfirmationRequired);
  const startConfirmedCheckout = useEffectEvent(startCheckout);

  useEffect(() => {
    const draftId = draftIdRef.current;
    if (!draftId || !debouncedRequestKey || debouncedRequestKey !== currentRequestKey || !isAuthResolved) {
      return;
    }

    const request = (JSON.parse(debouncedRequestKey) as { request: CheckoutQuoteRequest }).request;
    const controller = new AbortController();
    const proofKey = addressProofKey(request, authMode, accountId);
    const pendingTimeoutId = window.setTimeout(() => {
      if (controller.signal.aborted) {
        return;
      }

      setQuoteState({
        data: null,
        errorMessage: null,
        key: debouncedRequestKey,
        status: 'pending',
      });
      setFormErrorMessage(null);
      if (!useCheckoutUiStore.getState().isCheckingOut) {
        // Back from Stripe with a changed order, so quotes count again.
        checkoutSessionSucceededRef.current = false;
        setHasCheckoutSessionSucceeded(false);
      }

      const accepted = acceptedProof.current;
      const clearance = submittedClearance.current;
      const proof = clearance?.key === debouncedRequestKey ? clearance.proof
        : accepted?.key === proofKey && accepted.expiresAt > Date.now() ? accepted.proof : undefined;
      createCheckoutQuote({ data: { ...request, checkoutDraftId: draftId, ...(proof && { addressProof: proof }) }, signal: controller.signal }, {
        onSuccess: (response) => {
          if (controller.signal.aborted || checkoutSessionSucceededRef.current) {
            return;
          }

          const data = response.data.data;

          if (!data) {
            setQuoteState({
              data: null,
              errorMessage: 'We couldn’t calculate checkout totals right now. Please try again.',
              key: debouncedRequestKey,
              status: 'error',
            });
            return;
          }

          if (data.addressProof && data.expiresAt) {
            acceptedProof.current = { key: proofKey, proof: data.addressProof, expiresAt: Date.parse(data.expiresAt) };
            submittedClearance.current = null;
          }
          setQuoteState({
            data,
            errorMessage: null,
            key: debouncedRequestKey,
            status: 'success',
          });

          if (
            pendingConfirmedCheckoutKey === debouncedRequestKey
            && !data.addressProof
            && request.confirmedAddress === true
            && sessionRequestResultRef.current.success
          ) {
            setPendingConfirmedCheckoutKey(null);
            startConfirmedCheckout(sessionRequestResultRef.current.data as CheckoutSessionRequest, {
              onAddressConfirmationRequired: (suggestedAddress, sessionRequest) => {
                confirmQuotedAddress('session', suggestedAddress, sessionRequest);
              },
              onSessionSuccess: handleCheckoutSessionSuccess,
              onAuthEmailMismatch: () => {
                setFormErrorMessage('Checkout must use the verified email for this signed-in account. Refresh your session or sign in again.');
                form.setFocus('email');
              },
            });
          }
        },
        onError: (error) => {
          if (controller.signal.aborted || checkoutSessionSucceededRef.current) {
            return;
          }

          const errorCode = getApiErrorCode(error);
          if (errorCode === 'CHECKOUT_QUOTE_REQUIRED' && proof) {
            acceptedProof.current = null;
            submittedClearance.current = null;
            setConfirmedAddressRequestKey(null);
            setQuoteRefresh((value) => value + 1);
            return;
          }
          // Their last checkout here was paid, but this tab never reached its confirmation page.
          if (errorCode === 'CHECKOUT_NOT_PAYABLE') {
            showCheckoutDialog({
              title: 'You already placed an order',
              message: 'Your last checkout in this tab was paid. Look for the confirmation email before you order again.',
            });
            setQuoteRefresh((value) => value + 1);
            return;
          }
          if (errorCode === 'AUTH_CHECKOUT_EMAIL_MISMATCH') {
            setQuoteState({
              data: null,
              errorMessage: 'Checkout must use the verified email for this signed-in account. Refresh your session or sign in again.',
              key: debouncedRequestKey,
              status: 'error',
            });
            form.setFocus('email');
            return;
          }

          const checkoutAddressError = getCheckoutAddressError(error as AxiosError<IBaseApiResponse<unknown>>);

          if (checkoutAddressError) {
            if (checkoutAddressError.addressProof && (checkoutAddressError.code === 'ADDRESS_MANUAL_CONFIRMATION_REQUIRED'
              || (checkoutAddressError.code === 'ADDRESS_NEEDS_CONFIRMATION' && checkoutAddressError.suggestedAddress))) {
              setAddressConfirmation({
                source: 'quote',
                kind: checkoutAddressError.code === 'ADDRESS_MANUAL_CONFIRMATION_REQUIRED' ? 'manual' : 'correction',
                proof: checkoutAddressError.addressProof,
                requestKey: debouncedRequestKey,
                suggestedAddress: checkoutAddressError.suggestedAddress ?? request.shippingAddress,
              });
              setQuoteState({ data: null, key: debouncedRequestKey, errorMessage: null, status: 'idle' });
              return;
            }
            if (
              checkoutAddressError.code === 'ADDRESS_NEEDS_CONFIRMATION'
              && checkoutAddressError.suggestedAddress
            ) {
              confirmQuotedAddress('quote', checkoutAddressError.suggestedAddress, request);
              return;
            }

            if (checkoutAddressError.field) {
              form.setError(`shippingAddress.${checkoutAddressError.field}`, { message: checkoutAddressError.message });
            }
            setQuoteState({
              data: null,
              errorMessage: checkoutAddressError.message,
              key: debouncedRequestKey,
              status: 'error',
            });
            return;
          }

          // Stock held by the checkout this shopper can reopen counts as sold, so this isn't a real problem.
          if (canResume && getCartItemErrorMessage(error)) {
            setQuoteState({ data: null, errorMessage: null, key: debouncedRequestKey, status: 'idle' });
            return;
          }

          setQuoteState({
            data: null,
            errorMessage: errorCode === 'CHECKOUT_PAYMENT_PENDING'
              ? CHECKOUT_PAYMENT_PENDING_MESSAGE
              : getCheckoutQuoteErrorMessage(error as AxiosError<IBaseApiResponse<unknown>>),
            key: debouncedRequestKey,
            status: 'error',
          });
        },
      });
    }, 0);

    return () => {
      controller.abort();
      window.clearTimeout(pendingTimeoutId);
    };
  }, [
    accountId,
    authMode,
    canResume,
    createCheckoutQuote,
    currentRequestKey,
    debouncedRequestKey,
    quoteRefresh,
    handleCheckoutSessionSuccess,
    isAuthResolved,
    form,
    pendingConfirmedCheckoutKey,
    showCheckoutDialog,
  ]);

  const activeConfirmation = addressConfirmation?.requestKey && addressConfirmation.requestKey !== currentRequestKey
    ? null : addressConfirmation;
  const canCheckout = isAuthResolved && (!activeConfirmation || canResume) && isCheckoutReady({
    canResume,
    currentRequestKey,
    hasHydrated,
    invalidItemCount: invalidItems.length,
    isCheckingOut,
    itemCount: items.length,
    quoteState,
    requestIsValid: requestResult.success && sessionRequestResult.success,
  });
  // An unfinished form shouldn't leave a dead button: pressing it validates, focuses the first
  // problem and lists what's left. Every other blocker (quote, confirmation, cart issues) still disables it.
  const isFormIncomplete = !requestResult.success || !sessionRequestResult.success;
  const canRevealFormProblems = isFormIncomplete
    && isAuthResolved
    && hasHydrated
    && items.length > 0
    && invalidItems.length === 0
    && !isCheckingOut
    && !activeConfirmation;
  const { submitCount } = form.formState;
  const incompleteFieldLabels = submitCount > 0
    ? CHECKOUT_FIELD_LABELS
      .filter(([name]) => form.getFieldState(name, form.formState).invalid)
      .map(([, label]) => label)
    : [];
  const blockingMessage = hasCheckoutSessionSucceeded
    ? checkoutErrorMessage
    : formErrorMessage
      || (isQuoteCurrent ? quoteState.errorMessage : null)
      || quoteNotice
      || authBlockingMessage
      || checkoutErrorMessage;
  const isQuoteErrorShown = isQuoteCurrent
    && quoteState.status === 'error'
    && !activeConfirmation
    && blockingMessage === quoteState.errorMessage;
  const blockingTitle = getBlockingAlertTitle(blockingMessage, { isQuoteErrorShown, quoteNotice });

  function clearAddressConfirmationForManualEdit() {
    checkoutSessionSucceededRef.current = false;
    setQuoteNotice(null);
    setHasCheckoutSessionSucceeded(false);
    setAddressConfirmation(null);
    setAcceptedSuggestedAddress(null);
    setConfirmedAddressRequestKey(null);
    setPendingConfirmedCheckoutKey(null);
    acceptedProof.current = null;
    submittedClearance.current = null;
  }

  function handleAcceptSuggestedAddress() {
    if (!activeConfirmation) {
      return;
    }

    const currentValues = form.getValues();
    const suggestedAddress = activeConfirmation.suggestedAddress;
    const nextCustomerInput = createCheckoutCustomerInput({
      ...currentValues,
      shippingAddress: {
        ...currentValues.shippingAddress,
        city: suggestedAddress.city,
        line1: suggestedAddress.line1,
        line2: suggestedAddress.line2 ?? '',
        postalCode: suggestedAddress.postalCode,
        province: suggestedAddress.province,
      },
    }, accountNames);
    const nextBaseRequest = buildCheckoutRequest(items, nextCustomerInput, {
      includeCustomerNote: false,
    });
    const nextConfirmedRequest = buildCheckoutRequest(items, nextCustomerInput, {
      confirmedAddress: true,
      includeCustomerNote: false,
    });

    if (!nextBaseRequest.success || !nextConfirmedRequest.success) {
      setFormErrorMessage('Enter a valid Canadian shipping address and wait for the latest checkout quote.');
      return;
    }

    setConfirmedAddressRequestKey(createCheckoutRequestKey(nextBaseRequest.data, authMode));
    setAcceptedSuggestedAddress(suggestedAddress);
    if (activeConfirmation.proof) {
      submittedClearance.current = { key: createCheckoutRequestKey(nextConfirmedRequest.data, authMode), proof: activeConfirmation.proof };
    }
    setPendingConfirmedCheckoutKey(
      activeConfirmation.source === 'session'
        ? createCheckoutRequestKey(nextConfirmedRequest.data, authMode)
        : null,
    );
    setAddressConfirmation(null);
    setFormErrorMessage(null);

    form.setValue('shippingAddress.line1', suggestedAddress.line1, { shouldDirty: true, shouldValidate: true });
    form.setValue('shippingAddress.line2', suggestedAddress.line2 ?? '', { shouldDirty: true, shouldValidate: true });
    form.setValue('shippingAddress.city', suggestedAddress.city, { shouldDirty: true, shouldValidate: true });
    form.setValue('shippingAddress.province', suggestedAddress.province, { shouldDirty: true, shouldValidate: true });
    form.setValue('shippingAddress.postalCode', suggestedAddress.postalCode, { shouldDirty: true, shouldValidate: true });
    form.setValue('shippingAddress.countryCode', suggestedAddress.countryCode, { shouldDirty: true, shouldValidate: true });
  }

  function handleEditSuggestedAddress() {
    clearAddressConfirmationForManualEdit();
    setFormErrorMessage(null);
    form.setFocus('shippingAddress.line1');
  }

  function handleSubmitCheckout() {
    if (!sessionRequestResult.success) {
      setFormErrorMessage(sessionRequestResult.message);
      return;
    }

    if (!canCheckout) {
      setFormErrorMessage('Enter a valid Canadian shipping address and wait for the latest checkout quote.');
      return;
    }

    checkoutSessionSucceededRef.current = false;
    setHasCheckoutSessionSucceeded(false);

    const draftId = draftIdRef.current;
    const data = sessionRequestResult.data;
    const currentQuote = quoteState.status === 'success' && isQuoteCurrent ? quoteState.data : null;
    const quoteProof = currentQuote?.addressProof;
    const { confirmedAddress: _confirmed, ...order } = data;
    const sessionRequest = canResume && resumableRequest
      ? { ...resumableRequest, ...(draftId && (!currentQuote || quoteProof) && { checkoutDraftId: draftId }), ...(quoteProof && { addressProof: quoteProof }) }
      : quoteProof && draftId ? { ...order, checkoutDraftId: draftId, addressProof: quoteProof } : data;
    setQuoteNotice(null);
    startCheckout(sessionRequest, {
      onAddressConfirmationRequired: (suggestedAddress, request) => {
        handleAddressConfirmationRequired('session', suggestedAddress, request);
      },
      onSessionSuccess: handleCheckoutSessionSuccess,
      onQuoteRequired: (code) => {
        if (code === 'CHECKOUT_QUOTE_REQUIRED') {
          acceptedProof.current = null;
          submittedClearance.current = null;
          setConfirmedAddressRequestKey(null);
        }
        if (code === 'CHECKOUT_QUOTE_CHANGED') setQuoteNotice('Checkout totals changed. Review the updated quote before paying.');
        if (code === 'CHECKOUT_EXPIRED') {
          setResumableRequest(null);
          setQuoteNotice(CHECKOUT_EXPIRED_MESSAGE);
        }
        setQuoteState({ data: null, errorMessage: null, key: null, status: 'idle' });
        setQuoteRefresh((value) => value + 1);
      },
      onAuthEmailMismatch: () => {
        setFormErrorMessage('Checkout must use the verified email for this signed-in account. Refresh your session or sign in again.');
        form.setFocus('email');
      },
    });
  }

  const quote = quoteState.status === 'success' && isQuoteCurrent ? quoteState.data : null;
  const summary = props.summary ?? getCartSummary();
  const isQuotePending = Boolean(
    currentRequestKey
    && (!isQuoteCurrent || quoteState.status === 'pending'),
  );
  const didQuoteRefreshPrices = Boolean(
    quote && quote.subtotalCents !== summary.subtotalCents,
  );

  return (
    <>
      <form
        className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[minmax(0,40rem)_22rem] lg:items-start lg:justify-center xl:grid-cols-[minmax(0,42rem)_23rem]"
        data-testid="cart-checkout-layout"
        noValidate
        onSubmit={(event) => {
          // React Hook Form focuses the first invalid field when validation fails.
          void form.handleSubmit(handleSubmitCheckout)(event);
        }}
      >
        <div className="space-y-6">
          {props.children}

          <section className="rounded-3xl border border-border/60 bg-card p-6 shadow-sm" aria-label="Checkout details">
            <div className="space-y-1.5">
              <h2 className="text-2xl font-semibold tracking-tight text-foreground">Checkout details</h2>
              {auth.status === 'signedOut' ? (
                <p className="text-sm text-muted-foreground">
                  <Link href="/account/sign-in?next=%2Fcart" className="font-medium text-foreground underline underline-offset-4 hover:text-primary-strong">
                    Sign in for order history
                  </Link>
                </p>
              ) : null}
            </div>

            <div className="mt-6 space-y-6">
              <FieldGroup>
                <div className="grid gap-5 sm:grid-cols-2">
                  <Controller
                    name="email"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid} className="sm:col-span-2">
                        <FieldLabel htmlFor="checkout-email">Email</FieldLabel>
                        <Input
                          {...field}
                          id="checkout-email"
                          type="email"
                          autoComplete="email"
                          disabled={isCheckingOut || auth.status === 'customer'}
                          aria-required="true"
                          aria-invalid={fieldState.invalid}
                          aria-describedby={fieldState.invalid ? 'checkout-email-error' : undefined}
                          className={cn(fieldState.invalid && invalidControlClassName)}
                        />
                        {fieldState.invalid ? <FieldError id="checkout-email-error" errors={[fieldState.error]} /> : null}
                      </Field>
                    )}
                  />

                  <Controller
                    name="phone"
                    control={form.control}
                    render={({ field, fieldState, formState }) => {
                      // Wait until the shopper leaves the field (or submits) before flagging a half-typed number.
                      const showError = fieldState.invalid && (fieldState.isTouched || formState.isSubmitted);

                      return (
                        <Field data-invalid={showError} className="sm:col-span-2">
                          <FieldLabel htmlFor="checkout-phone">Phone</FieldLabel>
                          <Input
                            {...field}
                            id="checkout-phone"
                            type="tel"
                            inputMode="tel"
                            autoComplete="tel"
                            disabled={isCheckingOut}
                            aria-required="true"
                            aria-invalid={showError}
                            aria-describedby={showError ? 'checkout-phone-error' : undefined}
                            className={cn(showError && invalidControlClassName)}
                            onBlur={() => {
                              const formattedPhone = formatCanadianPhone(field.value);
                              if (formattedPhone && formattedPhone !== field.value) {
                                field.onChange(formattedPhone);
                              }
                              field.onBlur();
                              void form.trigger('phone');
                            }}
                          />
                          {showError ? <FieldError id="checkout-phone-error" errors={[fieldState.error]} /> : null}
                        </Field>
                      );
                    }}
                  />
                </div>
              </FieldGroup>
              
              <h3 className="text-base font-semibold text-foreground">Shipping address</h3>

              <p className="text-sm leading-6 text-muted-foreground">
                We ship within Canada only.
              </p>

              <AddressConfirmationPrompt
                confirmation={activeConfirmation}
                onAccept={handleAcceptSuggestedAddress}
                onEdit={handleEditSuggestedAddress}
              />

              {quote?.addressValidationStatus === 'unverified' ? (
                <p className="text-sm text-muted-foreground" role="status">We’ll review this address before shipping.</p>
              ) : null}
              <FieldGroup>
                <Controller
                  name="shippingAddress.fullName"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="checkout-full-name">Full name</FieldLabel>
                      <Input
                        {...field}
                        id="checkout-full-name"
                        autoComplete="name"
                        disabled={isCheckingOut}
                        aria-required="true"
                        aria-invalid={fieldState.invalid}
                        aria-describedby={fieldState.invalid ? 'checkout-full-name-error' : undefined}
                        className={cn(fieldState.invalid && invalidControlClassName)}
                      />
                      {fieldState.invalid ? <FieldError id="checkout-full-name-error" errors={[fieldState.error]} /> : null}
                    </Field>
                  )}
                />

                <Controller
                  name="shippingAddress.line1"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="checkout-line1">Street address</FieldLabel>
                      <AddressAutocompleteInput
                        disabled={isCheckingOut}
                        field={field}
                        inputRef={field.ref}
                        invalid={fieldState.invalid}
                        onManualAddressChanged={clearAddressConfirmationForManualEdit}
                        onAddressSelected={(values) => {
                          if (values.countryCode !== 'CA') {
                            setFormErrorMessage('PopBox Studio currently only ships within Canada.');
                            return;
                          }

                          clearAddressConfirmationForManualEdit();
                          setFormErrorMessage(null);

                          if (values.line1) {
                            form.setValue('shippingAddress.line1', values.line1, { shouldDirty: true, shouldValidate: true });
                          }
                          if (values.line2) {
                            form.setValue('shippingAddress.line2', values.line2, { shouldDirty: true, shouldValidate: true });
                          }
                          if (values.city) {
                            form.setValue('shippingAddress.city', values.city, { shouldDirty: true, shouldValidate: true });
                          }
                          if (values.province) {
                            form.setValue('shippingAddress.province', values.province, { shouldDirty: true, shouldValidate: true });
                          }
                          if (values.postalCode) {
                            form.setValue('shippingAddress.postalCode', values.postalCode, { shouldDirty: true, shouldValidate: true });
                          }
                          form.setValue('shippingAddress.countryCode', values.countryCode, { shouldDirty: true, shouldValidate: true });
                        }}
                      />
                      {fieldState.invalid ? <FieldError id="checkout-line1-error" errors={[fieldState.error]} /> : null}
                    </Field>
                  )}
                />

                <Controller
                  name="shippingAddress.line2"
                  control={form.control}
                  render={({ field, fieldState }) => (
                    <Field data-invalid={fieldState.invalid}>
                      <FieldLabel htmlFor="checkout-line2">Apartment, suite, etc. (optional)</FieldLabel>
                      <Input
                        {...field}
                        id="checkout-line2"
                        autoComplete="address-line2"
                        disabled={isCheckingOut}
                        aria-invalid={fieldState.invalid}
                        className={cn(fieldState.invalid && invalidControlClassName)}
                        onChange={(event) => {
                          clearAddressConfirmationForManualEdit();
                          field.onChange(event.target.value);
                        }}
                      />
                      {fieldState.invalid ? <FieldError errors={[fieldState.error]} /> : null}
                    </Field>
                  )}
                />

                <div className="grid gap-5 sm:grid-cols-3">
                  <Controller
                    name="shippingAddress.city"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="checkout-city">City</FieldLabel>
                        <Input
                          {...field}
                          id="checkout-city"
                          autoComplete="address-level2"
                          disabled={isCheckingOut}
                          aria-required="true"
                          aria-invalid={fieldState.invalid}
                          aria-describedby={fieldState.invalid ? 'checkout-city-error' : undefined}
                          className={cn(fieldState.invalid && invalidControlClassName)}
                          onChange={(event) => {
                            clearAddressConfirmationForManualEdit();
                            field.onChange(event.target.value);
                          }}
                        />
                        {fieldState.invalid ? <FieldError id="checkout-city-error" errors={[fieldState.error]} /> : null}
                      </Field>
                    )}
                  />

                  <Controller
                    name="shippingAddress.province"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="checkout-province">Province</FieldLabel>
                        <select
                          ref={field.ref}
                          id="checkout-province"
                          name={field.name}
                          autoComplete="address-level1"
                          value={field.value ?? ''}
                          disabled={isCheckingOut}
                          aria-required="true"
                          aria-invalid={fieldState.invalid}
                          aria-describedby={fieldState.invalid ? 'checkout-province-error' : undefined}
                          className={cn(
                            'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-base ring-offset-background transition-colors md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
                            fieldState.invalid && invalidControlClassName,
                          )}
                          onBlur={field.onBlur}
                          onChange={(event) => {
                            clearAddressConfirmationForManualEdit();
                            field.onChange(event.target.value);
                            if (form.getFieldState('shippingAddress.postalCode').isTouched) {
                              void form.trigger('shippingAddress.postalCode');
                            }
                          }}
                        >
                          <option value="">Choose</option>
                          {CANADIAN_PROVINCES.map((province) => (
                            <option key={province.code} value={province.code}>
                              {province.code} - {province.label}
                            </option>
                          ))}
                        </select>
                        {fieldState.invalid ? <FieldError id="checkout-province-error" errors={[fieldState.error]} /> : null}
                      </Field>
                    )}
                  />

                  <Controller
                    name="shippingAddress.postalCode"
                    control={form.control}
                    render={({ field, fieldState }) => (
                      <Field data-invalid={fieldState.invalid}>
                        <FieldLabel htmlFor="checkout-postal-code">Postal code</FieldLabel>
                        <Input
                          {...field}
                          id="checkout-postal-code"
                          autoComplete="postal-code"
                          autoCapitalize="characters"
                          disabled={isCheckingOut}
                          aria-required="true"
                          aria-invalid={fieldState.invalid}
                          aria-describedby={fieldState.invalid ? 'checkout-postal-code-error' : undefined}
                          className={cn(fieldState.invalid && invalidControlClassName)}
                          onChange={(event) => {
                            clearAddressConfirmationForManualEdit();
                            field.onChange(event.target.value);
                          }}
                          onBlur={() => {
                            const formatted = formatCanadianPostalCode(field.value ?? '');
                            if (formatted !== field.value) field.onChange(formatted);
                            const postalProvince = getProvinceForPostalCode(formatted);
                            if (postalProvince && !form.getValues('shippingAddress.province')) {
                              form.setValue('shippingAddress.province', postalProvince, { shouldDirty: true, shouldValidate: true });
                            }
                            field.onBlur();
                          }}
                        />
                        {fieldState.invalid ? <FieldError id="checkout-postal-code-error" errors={[fieldState.error]} /> : null}
                      </Field>
                    )}
                  />
                </div>

                <Controller
                  name="shippingAddress.countryCode"
                  control={form.control}
                  render={({ field }) => (
                    <Field>
                      <FieldLabel htmlFor="checkout-country">Country</FieldLabel>
                      <Input
                        {...field}
                        id="checkout-country"
                        value="Canada"
                        disabled={true}
                      />
                    </Field>
                  )}
                />
              </FieldGroup>

              <CheckoutCustomerNoteField
                control={form.control}
                disabled={isCheckingOut}
                noteLength={customerNoteLength}
              />
            </div>
          </section>
        </div>

        <div className="space-y-4 lg:sticky lg:top-24" data-testid="cart-summary-column">
          <CartSummary
            summary={summary}
            note={props.summaryNote}
            quote={quote}
            isQuoteFailed={isQuoteCurrent && quoteState.status === 'error'}
            isQuotePending={isQuotePending}
          />

          {didQuoteRefreshPrices ? (
            <p
              className="rounded-2xl border border-border/60 bg-muted/40 px-4 py-3 text-sm text-muted-foreground"
              role="status"
            >
              Prices were refreshed to the current total.
            </p>
          ) : null}

          <ErrorAlert message={blockingMessage} title={blockingTitle} />
          {isQuoteErrorShown ? (
            <Button
              type="button"
              variant="outline"
              className="w-full rounded-full"
              onClick={() => setQuoteRefresh((value) => value + 1)}
            >
              Try again
            </Button>
          ) : null}

          <CheckoutButton
            size="lg"
            className="h-12 w-full rounded-full text-base font-semibold"
            data-testid="cart-checkout-submit"
            disabled={!canCheckout && !canRevealFormProblems}
            isPending={isCheckingOut}
            aria-describedby={incompleteFieldLabels.length > 0 ? 'cart-checkout-incomplete' : undefined}
          />

          <p
            id="cart-checkout-incomplete"
            className="px-2 text-center text-sm font-medium text-destructive empty:hidden"
            aria-live="polite"
            data-testid="cart-checkout-incomplete"
          >
            {incompleteFieldLabels.length > 0 ? `Complete: ${incompleteFieldLabels.join(', ')}.` : null}
          </p>

          <p className="px-2 text-center text-xs leading-5 text-muted-foreground" data-testid="cart-checkout-terms-notice">
            By placing your order, you agree to our{' '}
            <Link href="/legal/terms" className="underline underline-offset-2 transition-colors hover:text-foreground">
              Terms of Service
            </Link>
            {' '}and{' '}
            <Link href="/legal/shipping-returns" className="underline underline-offset-2 transition-colors hover:text-foreground">
              Shipping &amp; Returns Policy
            </Link>
            . All sales are final, including Kuji results.
          </p>
        </div>
      </form>

      <CheckoutHandoffOverlayMount isActive={isCheckingOut} />

      <Dialog
        open={checkoutDialog !== null}
        onOpenChange={(open) => {
          if (!open) {
            clearCheckoutDialog();
          }
        }}
      >
        <DialogContent
          title={checkoutDialog?.title ?? 'Checkout message'}
          showCloseButton={false}
          className="max-w-md rounded-2xl border-border/50 bg-card p-6 sm:max-w-md"
          onEscapeKeyDown={(event) => event.preventDefault()}
          onInteractOutside={(event) => event.preventDefault()}
          onPointerDownOutside={(event) => event.preventDefault()}
        >
          <DialogHeader className="space-y-3">
            <DialogTitle>{checkoutDialog?.title}</DialogTitle>
            <DialogDescription className="text-base leading-7">
              {checkoutDialog?.message}
            </DialogDescription>
          </DialogHeader>

          <DialogFooter className="mt-6 border-t border-border/20 pt-4">
            <Button type="button" className="w-full sm:w-auto" onClick={clearCheckoutDialog}>
              {checkoutDialog?.actionLabel ?? 'Okay'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
