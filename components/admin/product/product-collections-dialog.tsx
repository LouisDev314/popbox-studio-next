'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { AdminRowsSkeleton } from '@/components/admin/admin-skeletons';
import { ProductCollectionsField } from '@/components/admin/product/product-collections-field';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/ui/error-alert';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import type {
  IAdminProduct,
  IAdminProductListItem,
  IAdminProductUpdate,
  ICollection,
} from '@/interfaces/product';
import { adminCollectionKeys, adminProductKeys } from '@/lib/admin-query-keys';
import { getFriendlyErrorMessage } from '@/utils/api-errors';

interface IProductCollectionsFormProps {
  collections: ICollection[];
  isCollectionsError: boolean;
  isCollectionsLoading: boolean;
  onClose: () => void;
  product: IAdminProductListItem;
}

function ProductCollectionsForm({
  collections,
  isCollectionsError,
  isCollectionsLoading,
  onClose,
  product,
}: IProductCollectionsFormProps) {
  const queryClient = useQueryClient();
  const initialCollectionIds = product.collections.map((collection) => collection.id);
  const [selectedCollectionIds, setSelectedCollectionIds] = useState(initialCollectionIds);
  const isChanged = selectedCollectionIds.length !== initialCollectionIds.length
    || selectedCollectionIds.some((id) => !initialCollectionIds.includes(id));

  const { error, mutation: saveCollections, isPending } = useCustomizeMutation<
    IAdminProduct,
    { productId: string; data: IAdminProductUpdate }
  >({
    mutationFn: MutationConfigs.updateAdminProduct,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: adminProductKeys.detail(product.id), exact: true });
      void queryClient.invalidateQueries({ queryKey: adminCollectionKeys.all });
      toast.success(`Collections updated for ${product.name}.`);
      onClose();
    },
  });

  return (
    <>
      <DialogHeader className="border-b border-border/40 px-5 py-4 pr-16 sm:px-6 sm:pr-16">
        <DialogTitle className="text-xl font-semibold">Add to collection</DialogTitle>
        <DialogDescription className="line-clamp-2">{product.name}</DialogDescription>
      </DialogHeader>

      <div className="min-h-0 overflow-y-auto px-5 py-4 sm:px-6">
        {isCollectionsLoading ? (
          <AdminRowsSkeleton rows={4} label="Loading collections" />
        ) : isCollectionsError ? (
          <ErrorAlert message="Unable to load collections. Please refresh and try again." />
        ) : (
          <ProductCollectionsField
            collections={collections}
            selectedCollectionIds={selectedCollectionIds}
            onSelectedCollectionIdsChange={setSelectedCollectionIds}
          />
        )}
        {error ? (
          <ErrorAlert
            className="mt-3"
            message={getFriendlyErrorMessage(error, 'The collections could not be saved. Please try again.')}
          />
        ) : null}
      </div>

      <DialogFooter className="border-t border-border/40 px-5 py-4 sm:px-6">
        <Button type="button" variant="outline" disabled={isPending} onClick={onClose} className="w-full rounded-lg sm:w-auto">
          Cancel
        </Button>
        <Button
          type="button"
          disabled={isPending || !isChanged}
          onClick={() => saveCollections({ productId: product.id, data: { collectionIds: selectedCollectionIds } })}
          className="w-full rounded-lg sm:w-auto"
        >
          {isPending ? 'Saving...' : 'Save'}
        </Button>
      </DialogFooter>
    </>
  );
}

interface IProductCollectionsDialogProps extends Omit<IProductCollectionsFormProps, 'product'> {
  product: IAdminProductListItem | null;
}

export function ProductCollectionsDialog({ product, ...formProps }: IProductCollectionsDialogProps) {
  return (
    <Dialog open={product !== null} onOpenChange={(isOpen) => { if (!isOpen) formProps.onClose(); }}>
      <DialogContent className="max-w-lg grid-rows-[auto_minmax(0,1fr)_auto] gap-0 p-0">
        {product ? <ProductCollectionsForm key={product.id} product={product} {...formProps} /> : null}
      </DialogContent>
    </Dialog>
  );
}
