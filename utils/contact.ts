import {
  type IContactRequestBody,
  type TContactInquiryType,
} from '@/interfaces/contact';

interface IContactFormSubmitValues {
  email: string;
  firstName: string;
  inquiryType: TContactInquiryType;
  lastName?: string;
  message: string;
  orderNumber?: string;
  requestedSeries?: string;
}

function trimOptionalString(value: string | undefined): string | undefined {
  const normalizedValue = value?.trim();
  return normalizedValue ? normalizedValue : undefined;
}

export function normalizeContactRequestBody(
  values: IContactFormSubmitValues,
): IContactRequestBody {
  const lastName = trimOptionalString(values.lastName);
  const orderNumber = values.inquiryType.endsWith('-support')
    ? trimOptionalString(values.orderNumber)
    : undefined;
  const requestedSeries = values.inquiryType === 'product-request'
    ? trimOptionalString(values.requestedSeries)
    : undefined;

  return {
    firstName: values.firstName.trim(),
    email: values.email.trim(),
    inquiryType: values.inquiryType,
    message: values.message.trim(),
    ...(lastName ? { lastName } : {}),
    ...(orderNumber ? { orderNumber } : {}),
    ...(requestedSeries ? { requestedSeries } : {}),
  };
}
