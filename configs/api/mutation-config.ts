import type { AdminEvent, EventConfirmation, EventDraw, EventSettings } from '@/interfaces/event';
import httpClient from '@/api/http-client';
import { AxiosResponse } from 'axios';
import { IBaseApiResponse } from '@/interfaces/api-response';
import type { IEmailAlertConfirmation, TEmailAlertRequest } from '@/interfaces/email-alerts';
import {
  CheckoutQuoteData,
  CheckoutQuoteRequest,
  CheckoutSessionData,
  CheckoutSessionRequest,
} from '@/interfaces/checkout';
import { IOrderTicket, IGuestTicketView, IAdminOrderStatusUpdate, IAdminOrderShipmentUpdate, IAdminOrderDetail, IAdminPaymentRecoveryResponse, type ShippingAddressReviewReason } from '@/interfaces/order';
import {
  IAdminProduct,
  IAdminProductImagePatch,
  IAdminProductImageUploadResponse,
  IAdminCollectionCreateRequest,
  IAdminCollectionReorderRequest,
  IAdminCollectionUpdateRequest,
  IAdminKujiPrizeCreateRequest,
  IAdminKujiPrizeUpdateRequest,
  IAdminProductStatusUpdate,
  IAdminProductCreate,
  IAdminProductUpdate,
  IAdminProductVariant,
  IAdminProductVariantCreate,
  IAdminProductVariantUpdate,
  IAdminProductVariantInventoryUpdate,
  IAdminProductVariantInventoryResponse,
  IKujiPrize,
  ICollection,
  ITag,
  IAdminTagCreateRequest,
  IAdminTagUpdateRequest,
  IAdminFeaturedOrderResponse,
  IAdminFeaturedOrderUpdate,
} from '@/interfaces/product';
import {
  IAdminFaqCreate,
  IAdminFaqItem,
  IAdminFaqUpdate,
  IAdminLegalCreate,
  IAdminLegalUpdate,
  IAdminLegalDocument,
} from '@/interfaces/legal';
import { IMAGE_UPLOAD_TIMEOUT_MS, withAdminAuth } from '@/lib/api/admin-client';
import { IContactRequestBody } from '@/interfaces/contact';
import { IShippingSettings, IUpdateShippingSettingsPayload } from '@/interfaces/shipping';
import { IStoreBannerSettings, IUpdateStoreBannerSettingsPayload } from '@/interfaces/settings';
import type {
  IAccountKujiResult,
  IAccountKujiResultCollection,
  IAccountProfile,
  IAccountProfilePatch,
} from '@/interfaces/account';
import { customerPatch, customerPost } from '@/lib/api/customer-client';

const MutationConfigs = {
  unlockEvent: (password: string): Promise<AxiosResponse<IBaseApiResponse<null>>> =>
    httpClient.post('/api/v1/event/session', { password }),
  confirmEventDraw: (data: EventConfirmation): Promise<AxiosResponse<IBaseApiResponse<{ publicId: string }>>> =>
    httpClient.post('/api/v1/event/draw', data),
  revealEventDraw: (data: { publicId: string; ticketId?: string }): Promise<AxiosResponse<IBaseApiResponse<EventDraw>>> =>
    httpClient.post('/api/v1/event/draw/reveal', data),
  closeEventDraw: (publicId: string): Promise<AxiosResponse<IBaseApiResponse<null>>> =>
    httpClient.post('/api/v1/event/draw/next', { publicId }),
  saveEvent: async ({ id, data }: { id?: string; data: EventSettings }): Promise<AxiosResponse<IBaseApiResponse<AdminEvent>>> => {
    const config = await withAdminAuth();
    return id ? httpClient.patch(`/api/v1/admin/events/${id}`, data, config) : httpClient.post('/api/v1/admin/events', data, config);
  },

  createCheckoutQuote: (
    data: CheckoutQuoteRequest,
    signal?: AbortSignal,
  ): Promise<AxiosResponse<IBaseApiResponse<CheckoutQuoteData>>> => {
    return httpClient.post('/api/v1/checkout/quote', data, { signal });
  },
  createCheckoutSession: (
    data: CheckoutSessionRequest,
    idempotencyKey: string,
  ): Promise<AxiosResponse<IBaseApiResponse<CheckoutSessionData>>> => {
    return httpClient.post('/api/v1/checkout/session', data, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    });
  },
  releaseCheckoutSession: (idempotencyKey: string): Promise<AxiosResponse<IBaseApiResponse<null>>> => {
    return httpClient.post('/api/v1/checkout/session/release', null, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  },
  createAuthenticatedCheckoutQuote: (
    data: CheckoutQuoteRequest,
    signal?: AbortSignal,
  ): Promise<AxiosResponse<IBaseApiResponse<CheckoutQuoteData>>> => {
    return customerPost('/api/v1/checkout/quote', data, { signal });
  },
  createAuthenticatedCheckoutSession: (
    data: CheckoutSessionRequest,
    idempotencyKey: string,
  ): Promise<AxiosResponse<IBaseApiResponse<CheckoutSessionData>>> => {
    return customerPost('/api/v1/checkout/session', data, {
      headers: { 'Idempotency-Key': idempotencyKey },
    });
  },
  revealTicket: ({
    publicId,
    ticketId,
  }: {
    publicId: string;
    ticketId: string;
  }): Promise<AxiosResponse<IBaseApiResponse<IOrderTicket>>> => {
    return httpClient.post(`/api/v1/orders/${publicId}/tickets/${ticketId}/reveal`);
  },
  revealAllTickets: async (publicId: string): Promise<AxiosResponse<IBaseApiResponse<IGuestTicketView>>> => {
    return httpClient.post(`/api/v1/orders/${publicId}/tickets/reveal-all`);
  },
  patchAccountProfile: (
    data: IAccountProfilePatch,
  ): Promise<AxiosResponse<IBaseApiResponse<IAccountProfile>>> => {
    return customerPatch('/api/v1/account/profile', data);
  },
  revealAccountTicket: ({
    publicId,
    ticketId,
  }: {
    publicId: string;
    ticketId: string;
  }): Promise<AxiosResponse<IBaseApiResponse<IAccountKujiResult>>> => {
    return customerPost(`/api/v1/account/orders/${encodeURIComponent(publicId)}/tickets/${encodeURIComponent(ticketId)}/reveal`);
  },
  /** Opens every waiting ticket of one kuji in an order. */
  revealAllAccountTickets: ({ publicId, productId }: {
    publicId: string;
    productId: string;
  }): Promise<AxiosResponse<IBaseApiResponse<IAccountKujiResultCollection>>> => {
    return customerPost(`/api/v1/account/orders/${encodeURIComponent(publicId)}/tickets/reveal-all`, undefined, { params: { productId } });
  },
  patchAdminProductStatus: async ({
    productId,
    status,
  }: {
    productId: string;
    status: IAdminProductStatusUpdate['status'];
  }): Promise<AxiosResponse<IBaseApiResponse<IAdminProduct>>> => {
    return httpClient.patch(`/api/v1/admin/products/${productId}`, { status }, await withAdminAuth());
  },
  createAdminProduct: async (data: IAdminProductCreate): Promise<AxiosResponse<IBaseApiResponse<IAdminProduct>>> => {
    return httpClient.post('/api/v1/admin/products', data, await withAdminAuth());
  },
  updateAdminProduct: async ({ productId, data }: { productId: string; data: IAdminProductUpdate }): Promise<AxiosResponse<IBaseApiResponse<IAdminProduct>>> => {
    return httpClient.patch(`/api/v1/admin/products/${productId}`, data, await withAdminAuth());
  },
  createAdminProductVariant: async ({
    productId,
    data,
  }: {
    productId: string;
    data: IAdminProductVariantCreate;
  }): Promise<AxiosResponse<IBaseApiResponse<IAdminProductVariant>>> => {
    return httpClient.post(`/api/v1/admin/products/${productId}/variants`, data, await withAdminAuth());
  },
  updateAdminProductVariant: async ({
    productId,
    variantId,
    data,
  }: {
    productId: string;
    variantId: string;
    data: IAdminProductVariantUpdate;
  }): Promise<AxiosResponse<IBaseApiResponse<IAdminProductVariant>>> => {
    return httpClient.patch(
      `/api/v1/admin/products/${productId}/variants/${variantId}`,
      data,
      await withAdminAuth(),
    );
  },
  updateAdminProductVariantInventory: async ({
    productId,
    variantId,
    data,
  }: {
    productId: string;
    variantId: string;
    data: IAdminProductVariantInventoryUpdate;
  }): Promise<AxiosResponse<IBaseApiResponse<IAdminProductVariantInventoryResponse>>> => {
    return httpClient.patch(
      `/api/v1/admin/products/${productId}/variants/${variantId}/inventory`,
      data,
      await withAdminAuth(),
    );
  },
  deleteAdminProductVariant: async ({
    productId,
    variantId,
  }: {
    productId: string;
    variantId: string;
  }): Promise<AxiosResponse<IBaseApiResponse<{ id: string; deleted: boolean }>>> => {
    return httpClient.delete(
      `/api/v1/admin/products/${productId}/variants/${variantId}`,
      await withAdminAuth(),
    );
  },
  uploadAdminProductImage: async ({ productId, formData }: { productId: string; formData: FormData }): Promise<AxiosResponse<IBaseApiResponse<IAdminProductImageUploadResponse>>> => {
    return httpClient.post(`/api/v1/admin/products/${productId}/images`, formData, await withAdminAuth({ timeout: IMAGE_UPLOAD_TIMEOUT_MS }));
  },
  reorderAdminProductImages: async ({ productId, imageIds }: { productId: string; imageIds: string[] }): Promise<AxiosResponse<IBaseApiResponse<IAdminProductImagePatch[]>>> => {
    return httpClient.patch(`/api/v1/admin/products/${productId}/images/reorder`, { imageIds }, await withAdminAuth());
  },
  deleteAdminProductImage: async ({ productId, imageId }: { productId: string; imageId: string }): Promise<AxiosResponse<IBaseApiResponse<void>>> => {
    return httpClient.delete(`/api/v1/admin/products/${productId}/images/${imageId}`, await withAdminAuth());
  },
  createAdminProductKujiPrize: async ({ productId, data }: { productId: string; data: IAdminKujiPrizeCreateRequest }): Promise<AxiosResponse<IBaseApiResponse<IKujiPrize>>> => {
    return httpClient.post(`/api/v1/admin/products/${productId}/kuji-prizes`, data, await withAdminAuth());
  },
  updateAdminProductKujiPrize: async ({ productId, prizeId, data }: { productId: string; prizeId: string; data: IAdminKujiPrizeUpdateRequest }): Promise<AxiosResponse<IBaseApiResponse<IKujiPrize>>> => {
    return httpClient.patch(`/api/v1/admin/products/${productId}/kuji-prizes/${prizeId}`, data, await withAdminAuth());
  },
  deleteAdminProductKujiPrize: async ({ productId, prizeId }: { productId: string; prizeId: string }): Promise<AxiosResponse<IBaseApiResponse<void>>> => {
    return httpClient.delete(`/api/v1/admin/products/${productId}/kuji-prizes/${prizeId}`, await withAdminAuth());
  },
  createAdminCollection: async (data: IAdminCollectionCreateRequest): Promise<AxiosResponse<IBaseApiResponse<ICollection>>> => {
    return httpClient.post('/api/v1/admin/collections', data, await withAdminAuth());
  },
  updateAdminCollection: async ({ id, data }: { id: string; data: IAdminCollectionUpdateRequest }): Promise<AxiosResponse<IBaseApiResponse<ICollection>>> => {
    return httpClient.patch(`/api/v1/admin/collections/${id}`, data, await withAdminAuth());
  },
  reorderAdminCollections: async (data: IAdminCollectionReorderRequest): Promise<AxiosResponse<IBaseApiResponse<ICollection[]>>> => {
    return httpClient.patch('/api/v1/admin/collections/reorder', data, await withAdminAuth());
  },
  updateAdminFeaturedOrder: async (data: IAdminFeaturedOrderUpdate): Promise<AxiosResponse<IBaseApiResponse<IAdminFeaturedOrderResponse>>> => {
    return httpClient.put('/api/v1/admin/collections/featured/order', data, await withAdminAuth());
  },
  createAdminTag: async (data: IAdminTagCreateRequest): Promise<AxiosResponse<IBaseApiResponse<ITag>>> => {
    return httpClient.post('/api/v1/admin/tags', data, await withAdminAuth());
  },
  updateAdminTag: async ({ id, data }: { id: string; data: IAdminTagUpdateRequest }): Promise<AxiosResponse<IBaseApiResponse<ITag>>> => {
    return httpClient.patch(`/api/v1/admin/tags/${id}`, data, await withAdminAuth());
  },
  reviewAdminOrderAddress: async ({ adminOrderId, reason }: { adminOrderId: string; reason: ShippingAddressReviewReason }): Promise<AxiosResponse<IBaseApiResponse<IAdminOrderDetail>>> => {
    return httpClient.post(`/api/v1/admin/orders/${adminOrderId}/shipping-address/review`, { confirmed: true, reason }, await withAdminAuth());
  },
  updateAdminOrderStatus: async ({ adminOrderId, data }: { adminOrderId: string; data: IAdminOrderStatusUpdate }): Promise<AxiosResponse<IBaseApiResponse<IAdminOrderDetail>>> => {
    return httpClient.patch(`/api/v1/admin/orders/${adminOrderId}/status`, data, await withAdminAuth());
  },
  updateAdminOrderShipment: async ({ adminOrderId, data }: { adminOrderId: string; data: IAdminOrderShipmentUpdate }): Promise<AxiosResponse<IBaseApiResponse<IAdminOrderDetail>>> => {
    return httpClient.patch(`/api/v1/admin/orders/${adminOrderId}/shipment`, data, await withAdminAuth());
  },
  resendAdminOrderConfirmation: async (adminOrderId: string): Promise<AxiosResponse<IBaseApiResponse<void>>> => {
    return httpClient.post(`/api/v1/admin/orders/${adminOrderId}/resend-confirmation`, undefined, await withAdminAuth());
  },
  recoverAdminOrderPayment: async (adminOrderId: string): Promise<AxiosResponse<IBaseApiResponse<IAdminPaymentRecoveryResponse>>> => {
    return httpClient.post(`/api/v1/admin/orders/${adminOrderId}/recover-payment`, undefined, await withAdminAuth());
  },
  createAdminLegalDoc: async (data: IAdminLegalCreate): Promise<AxiosResponse<IBaseApiResponse<IAdminLegalDocument>>> => {
    return httpClient.post('/api/v1/admin/legal', data, await withAdminAuth());
  },
  updateAdminLegalDoc: async ({ id, data }: { id: string; data: IAdminLegalUpdate }): Promise<AxiosResponse<IBaseApiResponse<IAdminLegalDocument>>> => {
    return httpClient.patch(`/api/v1/admin/legal/${id}`, data, await withAdminAuth());
  },
  createAdminFaqItem: async (data: IAdminFaqCreate): Promise<AxiosResponse<IBaseApiResponse<IAdminFaqItem>>> => {
    return httpClient.post('/api/v1/admin/legal/faq', data, await withAdminAuth());
  },
  updateAdminFaqItem: async ({ id, data }: { id: string; data: IAdminFaqUpdate }): Promise<AxiosResponse<IBaseApiResponse<IAdminFaqItem>>> => {
    return httpClient.patch(`/api/v1/admin/legal/faq/${id}`, data, await withAdminAuth());
  },
  updateAdminShippingSettings: async (
    data: IUpdateShippingSettingsPayload,
  ): Promise<AxiosResponse<IBaseApiResponse<IShippingSettings>>> => {
    return httpClient.put('/api/v1/admin/settings/shipping', data, await withAdminAuth());
  },
  updateAdminStoreBannerSettings: async (
    data: IUpdateStoreBannerSettingsPayload,
  ): Promise<AxiosResponse<IBaseApiResponse<IStoreBannerSettings>>> => {
    return httpClient.put('/api/v1/admin/settings/store-banner', data, await withAdminAuth());
  },
  sendContactEmail: async (
    data: IContactRequestBody,
  ): Promise<AxiosResponse<IBaseApiResponse<null>>> => {
    return httpClient.post('/api/v1/contact', data);
  },
  requestEmailAlert: async (
    data: TEmailAlertRequest,
  ): Promise<AxiosResponse<IBaseApiResponse<null>>> => {
    return httpClient.post('/api/v1/email-alerts', data);
  },
  confirmEmailAlert: async (
    token: string,
  ): Promise<AxiosResponse<IBaseApiResponse<IEmailAlertConfirmation>>> => {
    return httpClient.post('/api/v1/email-alerts/confirm', { token });
  },
  unsubscribeEmailAlerts: async (
    token: string,
  ): Promise<AxiosResponse<IBaseApiResponse<null>>> => {
    return httpClient.post('/api/v1/email-alerts/unsubscribe', null, { params: { token } });
  },
};

export default MutationConfigs;
