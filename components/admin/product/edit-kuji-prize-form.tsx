'use client';

import { useState } from 'react';
import Image from 'next/image';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AxiosError, HttpStatusCode } from 'axios';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { IBaseApiResponse } from '@/interfaces/api-response';
import { IKujiPrize } from '@/interfaces/product';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { FieldError } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectFieldLabel,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { uploadAdminProductKujiPrizeImage } from '@/lib/api/admin-client';
import {
  KUJI_PRIZE_TIERS,
  getAdminPrizeTierLabel,
  isKujiPrizeCode,
} from '@/lib/kuji-prize-codes';
import { cn } from '@/lib/utils';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { getApiErrorCode, getApiErrorNumber, getFriendlyErrorMessage } from '@/utils/api-errors';
import { adminPrizeKeys, adminProductKeys } from '@/lib/admin-query-keys';
import { ADMIN_TEXT_LIMITS } from '@/utils/admin';
import {
  EditableKujiPrizeField,
  EditableKujiPrizeTextField,
  KujiPrizeFieldErrors,
  KujiPrizeFormData,
  buildKujiPrizeUpdatePayload,
  createKujiPrizeFormData,
  getDuplicatePrizeCodeMessage,
  getFieldClasses,
  getPrizeFieldProps,
  hasDuplicatePrizeCode,
  mapKujiPrizeServerValidationErrors,
  normalizeKujiPrizeFormData,
  validateKujiPrizeFormData,
} from './kuji-prize-form-utils';

const INVALID_PRIZE_TIER_SELECT_VALUE = '__invalid_prize_tier__';

type EditKujiPrizeNotification = {
  type: 'success' | 'error';
  message: string;
};

interface ICurrentPrizeImagePanelProps {
  prize: IKujiPrize;
}

interface IReplacePrizeImageFieldProps {
  inputKey: number;
  selectedFile: File | null;
  disabled: boolean;
  onChange: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
}

interface IEditKujiPrizeFormProps {
  productId: string;
  prize: IKujiPrize;
  prizes: IKujiPrize[];
  onCancel: () => void;
  onSuccess: () => void;
  onNotify: (notification: EditKujiPrizeNotification) => void;
}

function CurrentPrizeImagePanel({ prize }: ICurrentPrizeImagePanelProps) {
  return (
    <div className="sm:col-span-2">
      <p className="mb-1.5 text-sm font-medium text-foreground">Current Image</p>
      {prize.imageUrl ? (
        <div className="rounded-xl border border-border/30 bg-background p-4">
          <div className="relative h-40 overflow-hidden rounded-lg bg-muted sm:h-48">
            <Image
              src={prize.imageUrl}
              alt={prize.name}
              fill
              sizes="(max-width: 639px) calc(100vw - 4rem), 24rem"
              className="object-cover"
              unoptimized
            />
          </div>
          <p className="mt-2 truncate text-xs text-muted-foreground">{prize.imageUrl}</p>
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border/40 bg-background px-4 py-6 text-sm text-muted-foreground">
          No image assigned yet.
        </div>
      )}
    </div>
  );
}

function ReplacePrizeImageField({
  inputKey,
  selectedFile,
  disabled,
  onChange,
  onClear,
}: IReplacePrizeImageFieldProps) {
  return (
    <div className="sm:col-span-2">
      <label htmlFor="edit-prize-image-file" className="mb-1.5 block text-sm font-medium text-foreground">Replace Image File</label>
      <Input
        id="edit-prize-image-file"
        aria-describedby={selectedFile ? undefined : 'edit-prize-image-file-help'}
        key={inputKey}
        type="file"
        accept="image/*"
        onChange={onChange}
        disabled={disabled}
        className="h-auto"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {selectedFile ? (
          <>
            <span className="font-medium text-foreground">Selected:</span>
            <span className="max-w-full truncate">{selectedFile.name}</span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClear}
              disabled={disabled}
              className="h-7 rounded-md px-2 text-xs"
            >
              Remove file
            </Button>
          </>
        ) : (
          <span id="edit-prize-image-file-help">Leave blank to keep the current image URL or use the manual URL field below.</span>
        )}
      </div>
    </div>
  );
}

// This form intentionally keeps related edit logic colocated for the modal workflow.
export function EditKujiPrizeForm({ productId, prize, prizes, onCancel, onSuccess, onNotify }: IEditKujiPrizeFormProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState<KujiPrizeFormData>(() => createKujiPrizeFormData(prize));
  // What the edits are compared with. Tickets drawn in the meantime update it (see onError below).
  const [savedPrize, setSavedPrize] = useState(prize);
  const [errors, setErrors] = useState<KujiPrizeFieldErrors>({});
  const [selectedImageFile, setSelectedImageFile] = useState<File | null>(null);
  const [imageInputKey, setImageInputKey] = useState(0);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const normalizedFormData = normalizeKujiPrizeFormData(formData);
  const basePayload = buildKujiPrizeUpdatePayload(savedPrize, normalizedFormData);
  const soldCount = normalizedFormData.initialQuantity !== null && normalizedFormData.remainingQuantity !== null
    ? normalizedFormData.initialQuantity - normalizedFormData.remainingQuantity
    : null;
  const isDirty = selectedImageFile !== null || Object.keys(basePayload).length > 0;

  useUnsavedChangesGuard(isDirty);

  const textareaClasses = cn(
    'flex min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
  );

  const { mutation: updatePrize, isPending } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminProductKujiPrize,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.detail(productId) });
      void queryClient.invalidateQueries({ queryKey: adminPrizeKeys.byProduct(productId) });
      onNotify({ type: 'success', message: 'Prize updated successfully.' });
      onSuccess();
    },
    onError: (error: AxiosError<IBaseApiResponse>) => {
      const message = getFriendlyErrorMessage(error, 'Failed to update prize.');
      const status = error.response?.status;

      if (status === HttpStatusCode.BadRequest) {
        setErrors(
          mapKujiPrizeServerValidationErrors(
            error.response?.data?.errors ?? message,
          ),
        );
        return;
      }

      const errorCode = getApiErrorCode(error);

      if (errorCode === 'KUJI_PRIZE_CODE_EXISTS') {
        setErrors((currentErrors) => ({
          ...currentErrors,
          prizeCode: getDuplicatePrizeCodeMessage(),
        }));
        return;
      }

      const currentRemaining = getApiErrorNumber(error, 'remainingQuantity');

      if (errorCode === 'KUJI_PRIZE_QUANTITY_CHANGED' && currentRemaining !== null) {
        setSavedPrize((currentPrize) => ({ ...currentPrize, remainingQuantity: currentRemaining }));
        setFormData((currentFormData) => ({ ...currentFormData, remainingQuantity: String(currentRemaining) }));
        setErrors({
          remainingQuantity: `Remaining changed from ${savedPrize.remainingQuantity} to ${currentRemaining} while you were editing, so your ${formData.remainingQuantity} was not saved. Enter the right number, then save again.`,
        });
        toast.warning(`Remaining changed from ${savedPrize.remainingQuantity} to ${currentRemaining}`, {
          description: `Your ${formData.remainingQuantity} was not saved. Check Remaining Quantity, then save again.`,
          duration: 10_000,
          // On phones it covers the dialog's close button, so it must catch taps itself.
          className: 'pointer-events-auto',
        });
        void queryClient.invalidateQueries({ queryKey: adminPrizeKeys.byProduct(productId) });
        return;
      }

      if (status === HttpStatusCode.NotFound) {
        setErrors((currentErrors) => ({
          ...currentErrors,
          form: 'Failed to update prize.',
        }));
        return;
      }

      setErrors((currentErrors) => ({
        ...currentErrors,
        form: message,
      }));
    },
  });

  const clearFieldError = (field: EditableKujiPrizeField) => {
    setErrors((currentErrors) => {
      if (!currentErrors[field] && !currentErrors.form) {
        return currentErrors;
      }

      const nextErrors = { ...currentErrors };
      delete nextErrors[field];
      delete nextErrors.form;
      return nextErrors;
    });
  };

  const handlePrizeCodeChange = (value: string) => {
    setFormData((currentFormData) => ({
      ...currentFormData,
      prizeCode: value,
    }));

    clearFieldError('prizeCode');
  };

  const handlePrizeTierChange = (value: string | null) => {
    if (!value || !isKujiPrizeCode(value)) {
      return;
    }

    setFormData((currentFormData) => ({
      ...currentFormData,
      prizeTier: value,
      invalidPrizeTier: null,
    }));

    clearFieldError('prizeTier');
  };

  const handleFieldChange = (field: EditableKujiPrizeTextField, value: string) => {
    setFormData((currentFormData) => ({
      ...currentFormData,
      [field]: value,
    }));

    clearFieldError(field);
  };

  const clearSelectedImageFile = () => {
    setSelectedImageFile(null);
    setImageInputKey((currentKey) => currentKey + 1);
  };

  const handleImageFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const nextFile = event.target.files?.[0] ?? null;
    setSelectedImageFile(nextFile);

    setErrors((currentErrors) => {
      if (!currentErrors.imageUrl && !currentErrors.form) {
        return currentErrors;
      }

      const nextErrors = { ...currentErrors };
      delete nextErrors.imageUrl;
      delete nextErrors.form;
      return nextErrors;
    });
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const nextErrors = validateKujiPrizeFormData(normalizedFormData, {
      skipImageUrlValidation: selectedImageFile !== null,
    });

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    if (hasDuplicatePrizeCode(prizes, normalizedFormData.prizeCode, prize.id)) {
      setErrors({
        prizeCode: getDuplicatePrizeCodeMessage(),
      });
      return;
    }

    setErrors({});

    if (!isDirty) {
      return;
    }

    let imageUrl = normalizedFormData.imageUrl;

    if (selectedImageFile) {
      setIsUploadingImage(true);

      try {
        const uploadResponse = await uploadAdminProductKujiPrizeImage(productId, selectedImageFile);
        imageUrl = uploadResponse.data.data.imageUrl;
      } catch (error) {
        const message = getFriendlyErrorMessage(error, 'Failed to upload image.');

        setErrors((currentErrors) => ({
          ...currentErrors,
          form: message,
        }));
        return;
      } finally {
        setIsUploadingImage(false);
      }
    }

    const payload = buildKujiPrizeUpdatePayload(savedPrize, {
      ...normalizedFormData,
      imageUrl,
    });

    if (Object.keys(payload).length === 0) {
      onSuccess();
      return;
    }

    updatePrize({
      productId,
      prizeId: prize.id,
      data: payload,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="edit-prize-code" className="mb-1.5 block text-sm font-medium text-foreground">Prize Code</label>
          <Input
            {...getPrizeFieldProps('edit-prize-code', errors.prizeCode, 'edit-prize-code-help')}
            required
            value={formData.prizeCode}
            maxLength={ADMIN_TEXT_LIMITS.prizeCode}
            onChange={(event) => handlePrizeCodeChange(event.target.value)}
            onBlur={(event) => handlePrizeCodeChange(event.target.value.trim().toUpperCase())}
            className={cn('uppercase', getFieldClasses(Boolean(errors.prizeCode)))}
            placeholder="A1"
          />
          <p id="edit-prize-code-help" className="mt-1 text-xs text-muted-foreground">Unique per product, e.g. A1, A2, B1, LO.</p>
          <FieldError id="edit-prize-code-error" className="mt-1 text-xs text-red-600">{errors.prizeCode}</FieldError>
        </div>

        <div>
          <Select
            value={formData.invalidPrizeTier ? INVALID_PRIZE_TIER_SELECT_VALUE : formData.prizeTier}
            onValueChange={handlePrizeTierChange}
            modal={false}
          >
            <SelectFieldLabel className="mb-1.5 text-sm font-medium text-foreground">Prize Tier</SelectFieldLabel>
            <SelectTrigger
              {...getPrizeFieldProps('edit-prize-tier', errors.prizeTier, formData.invalidPrizeTier ? 'edit-prize-tier-help' : undefined)}
              className={cn('w-full', getFieldClasses(Boolean(errors.prizeTier)))}
            >
              <SelectValue className={cn(!formData.prizeTier && !formData.invalidPrizeTier && 'text-muted-foreground')}>
                {formData.invalidPrizeTier
                  ? `${formData.invalidPrizeTier} (unsupported current value)`
                  : formData.prizeTier || 'Select tier'}
              </SelectValue>
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {formData.invalidPrizeTier ? (
                  <>
                    <SelectItem value={INVALID_PRIZE_TIER_SELECT_VALUE} disabled>
                      {formData.invalidPrizeTier} (unsupported current value)
                    </SelectItem>
                    <SelectSeparator />
                  </>
                ) : null}
                {KUJI_PRIZE_TIERS.map((tier) => (
                  <SelectItem key={tier} value={tier}>
                    {getAdminPrizeTierLabel(tier)}
                  </SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          {formData.invalidPrizeTier ? (
            <p id="edit-prize-tier-help" className="mt-1 text-xs text-amber-600">Choose a valid tier before saving this prize.</p>
          ) : null}
          <FieldError id="edit-prize-tier-error" className="mt-1 text-xs text-red-600">{errors.prizeTier}</FieldError>
        </div>

        <div>
          <label htmlFor="edit-prize-name" className="mb-1.5 block text-sm font-medium text-foreground">Prize Name</label>
          <Input
            {...getPrizeFieldProps('edit-prize-name', errors.name)}
            required
            value={formData.name}
            maxLength={ADMIN_TEXT_LIMITS.prizeName}
            onChange={(event) => handleFieldChange('name', event.target.value)}
            className={getFieldClasses(Boolean(errors.name))}
          />
          <FieldError id="edit-prize-name-error" className="mt-1 text-xs text-red-600">{errors.name}</FieldError>
        </div>

        <div className="sm:col-span-2">
          <label htmlFor="edit-prize-description" className="mb-1.5 block text-sm font-medium text-foreground">Description</label>
          <textarea
            {...getPrizeFieldProps('edit-prize-description', errors.description)}
            value={formData.description}
            onChange={(event) => handleFieldChange('description', event.target.value)}
            className={cn(textareaClasses, getFieldClasses(Boolean(errors.description)))}
            placeholder="Optional prize details"
          />
          <FieldError id="edit-prize-description-error" className="mt-1 text-xs text-red-600">{errors.description}</FieldError>
        </div>

        <CurrentPrizeImagePanel prize={prize} />

        <ReplacePrizeImageField
          inputKey={imageInputKey}
          selectedFile={selectedImageFile}
          disabled={isPending || isUploadingImage}
          onChange={handleImageFileChange}
          onClear={clearSelectedImageFile}
        />

        <div className="sm:col-span-2">
          <label htmlFor="edit-prize-image-url" className="mb-1.5 block text-sm font-medium text-foreground">Image URL</label>
          <Input
            {...getPrizeFieldProps('edit-prize-image-url', errors.imageUrl)}
            type="url"
            value={formData.imageUrl}
            maxLength={ADMIN_TEXT_LIMITS.imageUrl}
            onChange={(event) => handleFieldChange('imageUrl', event.target.value)}
            className={getFieldClasses(Boolean(errors.imageUrl))}
            placeholder="https://example.com/prize-image.jpg"
          />
          <FieldError id="edit-prize-image-url-error" className="mt-1 text-xs text-red-600">{errors.imageUrl}</FieldError>
        </div>

        <div>
          <label htmlFor="edit-prize-initial-quantity" className="mb-1.5 block text-sm font-medium text-foreground">Initial Quantity</label>
          <Input
            {...getPrizeFieldProps('edit-prize-initial-quantity', errors.initialQuantity)}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={formData.initialQuantity}
            onChange={(event) => handleFieldChange('initialQuantity', event.target.value)}
            className={getFieldClasses(Boolean(errors.initialQuantity))}
          />
          <FieldError id="edit-prize-initial-quantity-error" className="mt-1 text-xs text-red-600">{errors.initialQuantity}</FieldError>
        </div>

        <div>
          <label htmlFor="edit-prize-remaining-quantity" className="mb-1.5 block text-sm font-medium text-foreground">Remaining Quantity</label>
          <Input
            {...getPrizeFieldProps('edit-prize-remaining-quantity', errors.remainingQuantity)}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={formData.remainingQuantity}
            onChange={(event) => handleFieldChange('remainingQuantity', event.target.value)}
            className={getFieldClasses(Boolean(errors.remainingQuantity))}
          />
          <FieldError id="edit-prize-remaining-quantity-error" className="mt-1 text-xs text-red-600">{errors.remainingQuantity}</FieldError>
        </div>

        <div>
          <label htmlFor="edit-prize-sort-order" className="mb-1.5 block text-sm font-medium text-foreground">Sort Order</label>
          <Input
            {...getPrizeFieldProps('edit-prize-sort-order', errors.sortOrder)}
            type="number"
            min="0"
            step="1"
            inputMode="numeric"
            value={formData.sortOrder}
            onChange={(event) => handleFieldChange('sortOrder', event.target.value)}
            className={getFieldClasses(Boolean(errors.sortOrder))}
          />
          <FieldError id="edit-prize-sort-order-error" className="mt-1 text-xs text-red-600">{errors.sortOrder}</FieldError>
        </div>

        <div className="rounded-xl border border-border/30 bg-background p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">Sold Count</p>
          <p className="mt-2 text-2xl font-semibold text-foreground">{soldCount ?? '—'}</p>
          <p className="mt-1 text-xs text-muted-foreground">Calculated as initial quantity minus remaining quantity.</p>
        </div>
      </div>

      <ErrorAlert message={errors.form} />

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-muted-foreground">
          {isDirty ? 'Unsaved changes.' : 'No changes to save.'}
        </p>
        <div className="flex gap-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            onClick={onCancel}
            disabled={isPending || isUploadingImage}
            className="rounded-lg"
          >
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={isPending || isUploadingImage || !isDirty}
            className="rounded-lg"
          >
            {isUploadingImage ? 'Uploading...' : isPending ? 'Saving...' : 'Save Changes'}
          </Button>
        </div>
      </div>
    </form>
  );
}
