'use client';

import { Dispatch, SetStateAction, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Save } from 'lucide-react';
import { toast } from 'sonner';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { IAdminProductEditor, ICollection, ITag, productStatus } from '@/interfaces/product';
import {
  ADMIN_TEXT_LIMITS,
  mergeAdminProductIntoEditor,
  normalizeTagId,
  parsePriceToCents,
  parseRequiredPriceToCents,
  PRICE_REQUIRED_MESSAGE,
  toNullableText,
} from '@/utils/admin';
import { getFriendlyErrorMessage } from '@/utils/api-errors';
import { ProductCollectionsField } from './product-collections-field';
import { adminCollectionKeys, adminProductKeys, adminTagKeys } from '@/lib/admin-query-keys';

type ProductCoreFormData = {
  name: string;
  description: string;
  status: productStatus;
  priceStr: string;
  sku: string;
  collectionIds: string[];
  tagIds: string[];
};

function createInitialFormData(product: IAdminProductEditor): ProductCoreFormData {
  return {
    name: product.name,
    description: product.description ?? '',
    status: product.status,
    priceStr: (product.priceCents / 100).toFixed(2),
    sku: product.sku ?? '',
    collectionIds: product.collectionIds.map((collectionId) => String(collectionId)),
    tagIds: product.tagIds.map((tagId) => String(tagId)),
  };
}

function hasSameIds(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((id) => right.includes(id));
}

function hasUnsavedChanges(formData: ProductCoreFormData, product: IAdminProductEditor): boolean {
  const saved = createInitialFormData(product);

  return formData.name.trim() !== saved.name.trim()
    || formData.description.trim() !== saved.description.trim()
    || formData.status !== saved.status
    || (product.productType === 'kuji' && (
      parsePriceToCents(formData.priceStr) !== product.priceCents
      || formData.sku.trim() !== saved.sku.trim()
    ))
    || !hasSameIds(formData.collectionIds, saved.collectionIds)
    || !hasSameIds(formData.tagIds, saved.tagIds);
}

interface IProductCoreFormProps {
  product: IAdminProductEditor;
  onProductChange: Dispatch<SetStateAction<IAdminProductEditor | null>>;
}

export function ProductCoreForm({ product, onProductChange }: IProductCoreFormProps) {
  const queryClient = useQueryClient();
  const [formData, setFormData] = useState(() => createInitialFormData(product));
  const [requestErrorMessage, setRequestErrorMessage] = useState<string | null>(null);

  useUnsavedChangesGuard(hasUnsavedChanges(formData, product));

  const { data: collectionsRes } = useCustomizeQuery<ICollection[]>({
    queryKey: adminCollectionKeys.list(),
    queryFn: QueryConfigs.fetchAdminCollections,
  });

  const { data: tagsRes } = useCustomizeQuery<ITag[]>({
    queryKey: adminTagKeys.list(),
    queryFn: QueryConfigs.fetchAdminTags,
  });

  const collections = collectionsRes?.data?.data || [];
  const tags = tagsRes?.data?.data || [];

  const { mutation: updateProduct, isPending } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminProduct,
    onSuccess: (response) => {
      setRequestErrorMessage(null);

      const nextCollectionIds = formData.collectionIds.map((collectionId) => String(collectionId));
      const nextTagIds = formData.tagIds.map((tagId) => String(tagId));
      const nextPriceCents = parsePriceToCents(formData.priceStr);
      const selectedCollections = collections
        .filter((collection) => nextCollectionIds.includes(String(collection.id)))
        .map((collection) => ({
          id: collection.id,
          name: collection.name,
          slug: collection.slug,
        }));
      const selectedTags = tags.filter((tag) => nextTagIds.includes(normalizeTagId(tag.id)));
      const updatedProduct = response.data.data;

      onProductChange((currentProduct) => {
        if (!currentProduct) {
          return currentProduct;
        }

        return {
          ...mergeAdminProductIntoEditor(currentProduct, updatedProduct),
          name: formData.name,
          description: toNullableText(formData.description),
          status: formData.status,
          ...(product.productType === 'kuji'
            ? {
              priceCents: nextPriceCents,
              sku: toNullableText(formData.sku),
            }
            : {}),
          collections: selectedCollections,
          collectionIds: nextCollectionIds,
          tags: selectedTags,
          tagIds: nextTagIds,
        };
      });

      void queryClient.invalidateQueries({ queryKey: adminProductKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.detail(product.id) });
      toast.success('Product info saved.');
    },
    onError: (error) => {
      setRequestErrorMessage(getFriendlyErrorMessage(error, 'Unable to save product details. Please try again.'));
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setRequestErrorMessage(null);

    const priceCents = parseRequiredPriceToCents(formData.priceStr);

    if (product.productType === 'kuji' && priceCents === null) {
      setRequestErrorMessage(PRICE_REQUIRED_MESSAGE);
      return;
    }

    updateProduct({
      productId: product.id,
      data: {
        name: formData.name,
        description: toNullableText(formData.description),
        status: formData.status,
        ...(product.productType === 'kuji' && priceCents !== null
          ? {
            priceCents,
            currency: product.currency,
            sku: toNullableText(formData.sku),
          }
          : {}),
        collectionIds: formData.collectionIds,
        tagIds: formData.tagIds,
      },
    });
  };

  const toggleTag = (tagId: string) => {
    const normalizedTagId = normalizeTagId(tagId);

    setFormData((prev) => ({
      ...prev,
      tagIds: prev.tagIds.includes(normalizedTagId)
        ? prev.tagIds.filter((id) => id !== normalizedTagId)
        : [...prev.tagIds, normalizedTagId],
    }));
  };

  const inputClasses = 'flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <form onSubmit={handleSubmit} className="rounded-xl border border-border/30 bg-card p-6 shadow-sm">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h2 className="text-sm font-semibold text-foreground uppercase tracking-wider">Core Information</h2>
        <Button
          type="submit"
          disabled={isPending}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium transition-colors sm:w-auto"
        >
          <Save className="h-3.5 w-3.5" />
          {isPending ? 'Saving...' : 'Save Info'}
        </Button>
      </div>

      <ErrorAlert className="mb-6" message={requestErrorMessage} />

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label
            htmlFor="admin-product-name"
            className="mb-1.5 block text-sm font-medium text-foreground"
          >
            Name
          </label>
          <Input
            id="admin-product-name"
            maxLength={ADMIN_TEXT_LIMITS.productName}
            required
            value={formData.name}
            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
          />
        </div>

        <div className="sm:col-span-2">
          <label
            htmlFor="admin-product-description"
            className="mb-1.5 block text-sm font-medium text-foreground"
          >
            Description
          </label>
          <textarea
            id="admin-product-description"
            className={inputClasses + ' min-h-25 resize-y py-3'}
            value={formData.description}
            onChange={(e) => setFormData({ ...formData, description: e.target.value })}
          />
        </div>

        <div>
          <label
            htmlFor="admin-product-status"
            className="mb-1.5 block text-sm font-medium text-foreground"
          >
            Status
          </label>
          <select
            id="admin-product-status"
            className={inputClasses}
            value={formData.status}
            onChange={(e) => setFormData({ ...formData, status: e.target.value as productStatus })}
          >
            <option value="draft">Draft</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </select>
        </div>

        {product.productType === 'kuji' ? (
          <>
            <div>
              <label
                htmlFor="admin-product-price"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Price (CAD)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-2.5 text-sm text-muted-foreground">$</span>
                <Input
                  id="admin-product-price"
                  type="text"
                  inputMode="decimal"
                  required
                  className="pl-7"
                  value={formData.priceStr}
                  onChange={(e) => {
                    const value = e.target.value;

                    if (!/^\d*\.?\d*$/.test(value)) return;

                    setFormData((prev) => ({
                      ...prev,
                      priceStr: value,
                    }));
                  }}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-product-sku"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                SKU
              </label>
              <Input
                id="admin-product-sku"
                maxLength={ADMIN_TEXT_LIMITS.sku}
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
              />
            </div>
          </>
        ) : (
          <p className="text-sm text-muted-foreground sm:col-span-2">
            Standard-product prices and SKUs are managed per variant below.
          </p>
        )}

        <div className="sm:col-span-2">
          <ProductCollectionsField
            collections={collections}
            selectedCollectionIds={formData.collectionIds}
            onSelectedCollectionIdsChange={(collectionIds) => setFormData({ ...formData, collectionIds })}
          />
        </div>

        <div role="group" aria-labelledby="admin-product-tags-label" className="sm:col-span-2">
          <p id="admin-product-tags-label" className="mb-1.5 text-sm font-medium text-foreground">Tags</p>
          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto rounded-xl border border-border bg-background p-3">
            {tags.length === 0 ? (
              <p className="p-2 text-xs text-muted-foreground">No tags available.</p>
            ) : (
              tags.map((tag) => {
                const normalizedTagId = normalizeTagId(tag.id);
                const isSelected = formData.tagIds.includes(normalizedTagId);

                return (
                  <label
                    key={tag.id}
                    // The checkbox itself is visually hidden, so the chip carries its focus ring and `scroll-my-6` keeps the whole chip in view.
                    className={`relative flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background md:cursor-pointer ${
                      isSelected
                        ? 'border-primary/30 bg-primary/10 text-primary-strong shadow-sm'
                        : 'border-border/50 bg-card text-muted-foreground hover:border-border hover:bg-[#F7F4F6]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleTag(tag.id)}
                      className="sr-only scroll-my-6"
                    />
                    <span>{tag.name}</span>
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wider ${isSelected ? 'bg-primary/10 text-primary-strong' : 'bg-muted text-muted-foreground/70'}`}>
                      {tag.tagType}
                    </span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      </div>
    </form>
  );
}
