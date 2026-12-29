import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError, type AxiosResponse } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import AdminOrderDetailPageClient from '@/components/admin/orders/admin-order-detail-page';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type { IAdminOrderDetail, IAdminPaymentRecoveryResponse } from '@/interfaces/order';
import { createApiError } from '../api-error';
import { renderWithProviders } from '../test-utils';

function createResponse<T>(data: T): AxiosResponse<IBaseApiResponse<T>> {
  return {
    data: {
      status: 'success',
      code: 200,
      success: true,
      message: 'OK',
      data,
    },
    status: 200,
    statusText: 'OK',
    headers: {},
    config: { headers: {} },
  } as AxiosResponse<IBaseApiResponse<T>>;
}

function createOrder(overrides: Partial<IAdminOrderDetail> = {}): IAdminOrderDetail {
  return {
    id: 'order-1',
    publicId: 'PBX-1001',
    status: 'paid',
    attention: null,
    customerNote: null,
    currency: 'CAD',
    subtotalCents: 4999,
    discountCents: 0,
    taxCents: 0,
    shippingCents: 0,
    totalCents: 4999,
    placedAt: '2026-04-01T10:00:00.000Z',
    paidAt: '2026-04-01T10:01:00.000Z',
    cancelledAt: null,
    refundedAt: null,
    shippingAddress: {
      city: 'Toronto',
      countryCode: 'CA',
      fullName: 'Alex Chen',
      line1: '123 Queen St',
      line2: '',
      name: 'Alex Chen',
      postalCode: 'M5H 2N2',
      province: 'ON',
    },
    billingAddress: null,
    customer: {
      id: 'customer-1',
      email: 'alex@example.com',
      firstName: 'Alex',
      lastName: 'Chen',
      phone: null,
    },
    shipment: null,
    items: [
      {
        id: 'item-1',
        productId: 'product-1',
        productName: 'Ichiban Figure',
        productType: 'standard',
        unitPriceCents: 4999,
        quantity: 1,
        lineTotalCents: 4999,
        metadata: null,
        imageUrl: null,
        imageAltText: null,
      },
    ],
    tickets: [],
    ...overrides,
  };
}

function createAttentionOrder() {
  return createOrder({
    status: 'paid_needs_attention',
    attention: {
      reasonCode: 'payment_amount_mismatch',
      message: 'Payment needs authoritative reconciliation.',
      actionHint: 'Review this warning before reconciling the payment.',
      createdAt: '2026-04-01T10:30:00.000Z',
    },
  });
}

function createRecoveryResponse(emailStatus: IAdminPaymentRecoveryResponse['email']['status']) {
  return createResponse<IAdminPaymentRecoveryResponse>({
    order: { id: 'order-1', publicId: 'PBX-1001', status: 'paid' },
    reconciliation: {
      expectedBeforeDiscountCents: 4999,
      discountCents: 0,
      expectedAfterDiscountCents: 4999,
      stripeAmountTotalCents: 4999,
      stripeAmountReceivedCents: 4999,
    },
    finalization: {
      paymentUpdated: true,
      reservationsConverted: true,
      inventoryUpdated: true,
      ticketsCreated: 0,
    },
    email: { status: emailStatus },
  });
}

describe('AdminOrderDetailPageClient', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders backend-provided paid order attention details', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({
        status: 'paid_needs_attention',
        attention: {
          reasonCode: 'kuji_ticket_reveal_failed',
          message: 'Backend says ticket assignment needs review.',
          actionHint: 'Open the order and inspect the ticket draw.',
          createdAt: '2026-04-01T10:30:00.000Z',
        },
      })),
    );

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByRole('heading', { name: 'Needs attention' })).toBeInTheDocument();
    expect(screen.getByText('Backend says ticket assignment needs review.')).toBeInTheDocument();
    expect(screen.getByText('Open the order and inspect the ticket draw.')).toBeInTheDocument();
    expect(screen.getByText('kuji_ticket_reveal_failed')).toBeInTheDocument();
    expect(screen.getByText(new Date('2026-04-01T10:30:00.000Z').toLocaleString())).toBeInTheDocument();
  });

  it('does not render the attention section when attention is absent', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({
        status: 'paid_needs_attention',
        attention: null,
      })),
    );

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await screen.findByRole('heading', { name: 'Order #PBX-1001' });
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).not.toBeInTheDocument();
  });

  it.each([
    { status: 'packed', name: 'Ship Order' },
    { status: 'shipped', name: 'Edit Shipment' },
    { status: 'delivered', name: 'Edit Shipment' },
  ] as const)('names the $name dialog and labels its tracking inputs', async ({ status, name }) => {
    const user = userEvent.setup();
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status })));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name }));
    const dialog = within(await screen.findByRole('dialog', { name }));
    expect(dialog.getByRole('textbox', { name: 'Carrier' })).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: 'Tracking Number' })).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: 'Tracking URL (Optional)' })).toBeInTheDocument();
  });

  it('shows payment reconciliation only for paid_needs_attention orders', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createAttentionOrder()));
    const { unmount } = renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByRole('button', { name: 'Reconcile payment' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Packed' })).not.toBeInTheDocument();

    unmount();
    vi.mocked(QueryConfigs.fetchAdminOrder).mockResolvedValue(createResponse(createOrder({ status: 'paid' })));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);
    await screen.findByRole('heading', { name: 'Order #PBX-1001' });
    expect(screen.queryByRole('button', { name: 'Reconcile payment' })).not.toBeInTheDocument();
  });

  it('requires confirmation before reconciling and disables actions while pending', async () => {
    const user = userEvent.setup();
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createAttentionOrder()));
    let resolveRecovery!: (value: AxiosResponse<IBaseApiResponse<IAdminPaymentRecoveryResponse>>) => void;
    const recoveryPromise = new Promise<AxiosResponse<IBaseApiResponse<IAdminPaymentRecoveryResponse>>>((resolve) => {
      resolveRecovery = resolve;
    });
    const recoverySpy = vi.spyOn(MutationConfigs, 'recoverAdminOrderPayment').mockReturnValue(recoveryPromise);
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Reconcile payment' }));
    expect(recoverySpy).not.toHaveBeenCalled();
    expect(screen.getByText('Review this warning before reconciling the payment.')).toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Reconcile payment?' });
    expect(dialog).toHaveAccessibleDescription(/This verifies the payment with Stripe/);

    await user.click(within(dialog).getByRole('button', { name: 'Confirm reconciliation' }));
    expect(recoverySpy).toHaveBeenCalledWith('order-1', expect.any(Object));
    expect(screen.getByRole('button', { name: 'Reconciling...' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();

    resolveRecovery(createRecoveryResponse('sent'));
    expect(await screen.findByText('Payment reconciled successfully. Confirmation email sent.')).toBeInTheDocument();
  });

  it('shows backend reconciliation failures without refreshing the order', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createAttentionOrder()));
    vi.spyOn(MutationConfigs, 'recoverAdminOrderPayment').mockRejectedValue(new AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      { ...createResponse(null), status: 409, data: { ...createResponse(null).data, message: 'Stripe payment amount does not match the order.', errors: { code: 'PAYMENT_AMOUNT_MISMATCH' } } },
    ));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Reconcile payment' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reconciliation' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Stripe payment amount does not match the order.');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('reports a committed recovery when confirmation email delivery fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createAttentionOrder()));
    vi.spyOn(MutationConfigs, 'recoverAdminOrderPayment').mockResolvedValue(createRecoveryResponse('failed'));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Reconcile payment' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reconciliation' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Payment reconciled successfully, but the confirmation email failed to send.');
  });

  it('refreshes the order detail query after successful recovery', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createAttentionOrder()));
    vi.spyOn(MutationConfigs, 'recoverAdminOrderPayment').mockResolvedValue(createRecoveryResponse('already_sent'));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Reconcile payment' }));
    await user.click(screen.getByRole('button', { name: 'Confirm reconciliation' }));

    expect(await screen.findByText('Payment reconciled successfully. Confirmation email was already sent.')).toBeInTheDocument();
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
  });

  it('renders the backend-provided customer note when present', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({
        customerNote: 'Please pack this away from heavy items.',
      })),
    );

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByRole('heading', { name: 'Customer note' })).toBeInTheDocument();
    expect(screen.getByText('Please pack this away from heavy items.')).toBeInTheDocument();
  });

  it('shows where the shopper came from', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({ visitSource: { source: 'tiktok', medium: 'social', campaign: 'bio', content: null } })),
    );

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByRole('heading', { name: 'Came from' })).toBeInTheDocument();
    expect(screen.getByText('TikTok')).toBeInTheDocument();
    expect(screen.getByText('Campaign: bio')).toBeInTheDocument();
    expect(screen.queryByText(/^Link:/)).not.toBeInTheDocument();
  });

  it('shows the recipient name on the shipping address', async () => {
    const { name: _name, ...shippingAddress } = createOrder().shippingAddress!;
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ shippingAddress })));

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    const addressCard = (await screen.findByRole('heading', { name: 'Shipping Address' })).parentElement;
    expect(addressCard).toHaveTextContent('Alex Chen');
  });

  it('says when the source was not recorded', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ visitSource: null })));

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByText('Not recorded')).toBeInTheDocument();
  });

  it('omits the customer note section when no note exists', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({
        customerNote: null,
      })),
    );

    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await screen.findByRole('heading', { name: 'Order #PBX-1001' });
    expect(screen.queryByRole('heading', { name: 'Customer note' })).not.toBeInTheDocument();
  });

  it('requires a verification reason before releasing a paid shipping-address hold', async () => {
    const pending = createOrder({ shippingAddressReview: {
      validationStatus: 'unverified', reviewedAt: null, reviewedBy: null, reason: null,
    } });
    const reviewed = createOrder({ shippingAddressReview: {
      validationStatus: 'unverified', reviewedAt: '2026-04-01T12:00:00.000Z', reviewedBy: 'admin-1', reason: 'carrier_verified',
    } });
    const fetchOrder = vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(pending));
    const review = vi.spyOn(MutationConfigs, 'reviewAdminOrderAddress').mockImplementation(async () => {
      fetchOrder.mockResolvedValue(createResponse(reviewed));
      return createResponse(reviewed);
    });
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);
    const approve = await screen.findByRole('button', { name: 'Approve saved address' });
    expect(approve).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Mark Packed' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Delivered' })).not.toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText('Verification reason'), 'carrier_verified');
    await userEvent.click(approve);
    await waitFor(() => expect(review.mock.calls[0]?.[0]).toEqual({ adminOrderId: 'order-1', reason: 'carrier_verified' }));
    expect(await screen.findByText('Carrier verified the exact address')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark Packed' })).toBeEnabled();
  });

  it.each(['paid', 'packed', 'shipped'] as const)('offers Mark Delivered for %s orders', async (status) => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status })));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect(await screen.findByRole('button', { name: 'Mark Delivered' })).toBeEnabled();
  });

  it.each(['pending_payment', 'delivered', 'refunded', 'cancelled', 'paid_needs_attention'] as const)(
    'hides Mark Delivered for %s orders',
    async (status) => {
      vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status })));
      renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

      await screen.findByRole('heading', { name: 'Order #PBX-1001' });
      expect(screen.queryByRole('button', { name: 'Mark Delivered' })).not.toBeInTheDocument();
    },
  );

  it('confirms the destination before marking a hand delivery delivered', async () => {
    const user = userEvent.setup();
    const deliveredAt = '2026-04-03T18:00:00.000Z';
    const delivered = createOrder({
      status: 'delivered',
      shipment: { carrierName: null, trackingNumber: null, trackingUrl: null, shippedAt: deliveredAt, deliveredAt },
    });
    const fetchOrder = vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status: 'packed' })));
    const updateStatus = vi.spyOn(MutationConfigs, 'updateAdminOrderStatus').mockImplementation(async () => {
      fetchOrder.mockResolvedValue(createResponse(delivered));
      return createResponse(delivered);
    });
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Mark Delivered' }));
    expect(updateStatus).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: 'Mark order as delivered?' });
    expect(dialog).toHaveAccessibleDescription(/Confirm you handed this order to the customer\. This emails the customer/);
    expect(within(dialog).getByText('123 Queen St')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Mark delivered' }));

    await waitFor(() => expect(updateStatus.mock.calls[0]?.[0]).toEqual({ adminOrderId: 'order-1', data: { status: 'delivered' } }));
    expect(await screen.findByText('Order marked delivered.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mark order as delivered?' })).not.toBeInTheDocument());
    expect(await screen.findByText('Hand delivered')).toBeInTheDocument();
    expect(screen.getByText(new Date(deliveredAt).toLocaleDateString('en-CA', { dateStyle: 'medium' }))).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark Delivered' })).not.toBeInTheDocument();
  });

  it('leaves the order alone when the delivery confirmation is cancelled', async () => {
    const user = userEvent.setup();
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status: 'paid' })));
    const updateStatus = vi.spyOn(MutationConfigs, 'updateAdminOrderStatus');
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Mark Delivered' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mark order as delivered?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

    expect(updateStatus).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mark order as delivered?' })).not.toBeInTheDocument());
  });

  it('shows the backend reason when marking delivered fails', async () => {
    const user = userEvent.setup();
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status: 'shipped' })));
    vi.spyOn(MutationConfigs, 'updateAdminOrderStatus').mockRejectedValue(new AxiosError(
      'Conflict',
      'ERR_BAD_REQUEST',
      undefined,
      undefined,
      { ...createResponse(null), status: 409, data: { ...createResponse(null).data, message: 'This order has a pending Stripe refund. Retry after the refund is resolved.' } },
    ));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Mark Delivered' }));
    await user.click(screen.getByRole('button', { name: 'Mark delivered' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('This order has a pending Stripe refund.');
    // The order may have changed, so the page loads it again.
    await waitFor(() => expect(QueryConfigs.fetchAdminOrder).toHaveBeenCalledTimes(2));
  });

  it('asks before cancelling an unpaid order', async () => {
    const user = userEvent.setup();
    const unpaid = createOrder({ status: 'pending_payment', paidAt: null });
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(unpaid));
    const updateStatus = vi.spyOn(MutationConfigs, 'updateAdminOrderStatus').mockRejectedValue(
      createApiError(409, 'ORDER_PAYMENT_COMPLETED', 'The customer has just paid for this order.'),
    );
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Cancel order' }));
    let dialog = within(await screen.findByRole('dialog', { name: 'Cancel this order?' }));
    await user.click(dialog.getByRole('button', { name: 'Keep order' }));
    expect(updateStatus).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Cancel order' }));
    dialog = within(await screen.findByRole('dialog', { name: 'Cancel this order?' }));
    await user.click(dialog.getByRole('button', { name: 'Cancel order' }));

    await waitFor(() => expect(updateStatus.mock.calls[0]?.[0]).toEqual({ adminOrderId: 'order-1', data: { status: 'cancelled' } }));
    expect(await screen.findByText('The customer has just paid for this order.')).toBeInTheDocument();
    // The order may have changed, so the page loads it again.
    await waitFor(() => expect(QueryConfigs.fetchAdminOrder).toHaveBeenCalledTimes(2));
  });

  it('keeps the shipment form open and explains an unusable tracking link', async () => {
    const user = userEvent.setup();
    const shipment = {
      carrierName: 'Canada Post', trackingNumber: '123', trackingUrl: null, shippedAt: '2026-04-02T10:00:00.000Z', deliveredAt: null,
    };
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder({ status: 'shipped', shipment })));
    const updateShipment = vi.spyOn(MutationConfigs, 'updateAdminOrderShipment').mockResolvedValue(
      createResponse(createOrder({ status: 'shipped' })),
    );
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await user.click(await screen.findByRole('button', { name: 'Edit Shipment' }));
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit Shipment' }));
    const link = dialog.getByRole('textbox', { name: 'Tracking URL (Optional)' });
    expect(link).toHaveAttribute('maxLength', '500');
    await user.type(link, 'canadapost.ca/track');
    await user.keyboard('{Enter}');

    expect(link).toBeInvalid();
    expect(link).toHaveAccessibleDescription(/Enter the full tracking link, starting with https/);
    expect(updateShipment).not.toHaveBeenCalled();

    await user.clear(link);
    await user.type(link, 'https://www.canadapost.ca/track?id=123{Enter}');
    await waitFor(() => expect(updateShipment).toHaveBeenCalledOnce());
  });

  it('shows the discount so the totals add up', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({ discountCents: 1000, totalCents: 3999 })),
    );
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    expect((await screen.findByText('Discount')).parentElement).toHaveTextContent('-$10.00');
  });

  it.each([
    { name: 'a paid order that never got it', order: { confirmationEmailSentAt: null }, shown: true },
    { name: 'an order that got it', order: { confirmationEmailSentAt: '2026-04-01T10:31:00.000Z' }, shown: false },
    { name: 'an unpaid order', order: { status: 'pending_payment' as const, confirmationEmailSentAt: null }, shown: false },
  ])('says whether the confirmation email is missing for $name', async ({ order, shown }) => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder(order)));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await screen.findByRole('heading', { name: 'Order #PBX-1001' });
    expect(screen.queryAllByText('The confirmation email hasn’t been sent.')).toHaveLength(shown ? 1 : 0);
  });

  it('says in plain words that the email service is down', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(createResponse(createOrder()));
    vi.spyOn(MutationConfigs, 'resendAdminOrderConfirmation').mockRejectedValue(createApiError(502, null, 'Bad gateway'));
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await userEvent.click(await screen.findByRole('button', { name: 'Resend confirmation email' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Email delivery is temporarily unavailable. Please try again shortly.');
    expect(screen.queryByText('Bad gateway')).not.toBeInTheDocument();
  });

  it('only offers the confirmation email for paid orders', async () => {
    vi.spyOn(QueryConfigs, 'fetchAdminOrder').mockResolvedValue(
      createResponse(createOrder({ status: 'cancelled', paidAt: null })),
    );
    renderWithProviders(<AdminOrderDetailPageClient adminOrderId="order-1" />);

    await screen.findByRole('heading', { name: 'Order #PBX-1001' });
    expect(screen.queryByRole('button', { name: 'Resend confirmation email' })).not.toBeInTheDocument();
    expect(screen.queryByText('Discount')).not.toBeInTheDocument();
  });
});
