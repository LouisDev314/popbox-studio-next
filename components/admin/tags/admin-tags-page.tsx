'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Plus, Pencil } from 'lucide-react';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import { ITag } from '@/interfaces/product';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader } from '@/components/ui/dialog';
import { getTagTypeLabel, isTagType, TAG_TYPE_OPTIONS, TagType } from '@/lib/tag-types';
import { adminTagKeys } from '@/lib/admin-query-keys';
import { AdminLoadError } from '@/components/admin/admin-load-error';
import { AdminRowsSkeleton } from '@/components/admin/admin-skeletons';
import { getFriendlyErrorMessage } from '@/utils/api-errors';
import { ADMIN_TEXT_LIMITS } from '@/utils/admin';

type FormState = {
  id?: string;
  name: string;
  tagType: TagType | '';
  description: string;
};

const DEFAULT_FORM: FormState = { name: '', tagType: '', description: '' };

export default function AdminTagsPageClient() {
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [formData, setFormData] = useState<FormState>(DEFAULT_FORM);
  const [saveError, setSaveError] = useState<string | null>(null);
  const dialogTitle = formData.id ? 'Edit Tag' : 'Create Tag';

  const { data: fetchRes, isPending, isError, isFetching, refetch } = useCustomizeQuery<ITag[]>({
    queryKey: adminTagKeys.list(),
    queryFn: QueryConfigs.fetchAdminTags,
  });

  const tags = fetchRes?.data?.data || [];
  const sortedTags = [...tags].sort((a, b) => a.tagType.localeCompare(b.tagType) || a.name.localeCompare(b.name));

  const handleSaveError = (error: unknown) => {
    setSaveError(getFriendlyErrorMessage(error, 'The tag could not be saved. Please try again.'));
  };

  const { mutation: createTag, isPending: isCreating } = useCustomizeMutation({
    mutationFn: MutationConfigs.createAdminTag,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminTagKeys.list() });
      setIsDialogOpen(false);
    },
    onError: handleSaveError,
  });

  const { mutation: updateTag, isPending: isUpdating } = useCustomizeMutation({
    mutationFn: MutationConfigs.updateAdminTag,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: adminTagKeys.list() });
      setIsDialogOpen(false);
    },
    onError: handleSaveError,
  });

  const openCreateDialog = () => {
    setFormData(DEFAULT_FORM);
    setSaveError(null);
    setIsDialogOpen(true);
  };

  const openEditDialog = (tag: ITag) => {
    setFormData({
      id: tag.id,
      name: tag.name,
      tagType: isTagType(tag.tagType) ? tag.tagType : '',
      description: tag.description ?? '',
    });
    setSaveError(null);
    setIsDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);

    if (!isTagType(formData.tagType)) {
      return;
    }

    const payload = {
      name: formData.name,
      tagType: formData.tagType,
      description: formData.description.trim() || null,
    };

    if (formData.id) {
      updateTag({ id: formData.id, data: payload });
    } else {
      createTag(payload);
    }
  };

  return (
    <div>
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Tags</h1>
        <Button
          type="button"
          onClick={openCreateDialog}
          className="h-9 w-full justify-center gap-1.5 rounded-lg px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90 active:bg-primary/90 sm:w-auto"
        >
          <Plus className="h-4 w-4" />
          New Tag
        </Button>
      </div>

      <div className="rounded-xl border border-border/30 bg-card">
        {isPending ? (
          <AdminRowsSkeleton rows={8} label="Loading tags" />
        ) : isError && !fetchRes ? (
          <AdminLoadError
            message="Your tags could not be loaded."
            isRetrying={isFetching}
            onRetry={() => void refetch()}
          />
        ) : sortedTags.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm text-muted-foreground">No tags found. Create tags to organize products.</p>
          </div>
        ) : (
          <>
            <div className="space-y-3 p-4 sm:hidden" data-testid="admin-tags-mobile-list">
              {sortedTags.map((tag) => (
                <article key={tag.id} className="rounded-2xl border border-border/30 bg-background p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{tag.name}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{getTagTypeLabel(tag.tagType)}</p>
                      <code className="mt-2 inline-flex rounded bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">{tag.slug}</code>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => openEditDialog(tag)}
                      className="h-8 w-8 rounded-md p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      <Pencil className="h-4 w-4" />
                      <span className="sr-only">Edit</span>
                    </Button>
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-border/30 bg-muted/30 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <th className="px-4 py-3">Tag Type</th>
                    <th className="px-4 py-3">Name</th>
                    <th className="px-4 py-3">Slug</th>
                    <th className="px-4 py-3 text-right"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/30">
                  {sortedTags.map((t) => (
                    <tr key={t.id} className="transition-colors hover:bg-muted/40">
                      <td className="px-4 py-3 font-medium text-foreground">{getTagTypeLabel(t.tagType)}</td>
                      <td className="px-4 py-3 font-medium text-foreground">{t.name}</td>
                      <td className="px-4 py-3 text-muted-foreground"><code className="rounded bg-muted px-1.5 py-0.5 text-xs">{t.slug}</code></td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditDialog(t)}
                          className="h-8 w-8 rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                        >
                          <Pencil className="h-4 w-4" />
                          <span className="sr-only">Edit</span>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent title={dialogTitle} className="max-h-[calc(100vh-2rem)] overflow-y-auto rounded-2xl border-border/50 bg-card p-4 sm:max-w-md sm:p-6">
          <DialogHeader className="mb-4">
            <div className="text-xl font-semibold text-foreground">{dialogTitle}</div>
            <DialogDescription>
              {formData.id
                ? 'Renaming a tag keeps its slug, so existing links still work.'
                : 'The store generates the tag slug from its name.'}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="admin-tag-type" className="mb-1.5 block text-sm font-medium text-foreground">Tag Type</label>
              <select
                id="admin-tag-type"
                required
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                value={formData.tagType}
                onChange={(e) => setFormData((prev) => ({ ...prev, tagType: e.target.value as TagType | '' }))}
              >
                <option value="" disabled>Select tag type</option>
                {TAG_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-xs text-muted-foreground">Only supported storefront tag groups can be assigned here.</p>
            </div>
            <div>
              <label htmlFor="admin-tag-name" className="mb-1.5 block text-sm font-medium text-foreground">Name</label>
              <Input
                id="admin-tag-name"
                maxLength={ADMIN_TEXT_LIMITS.tagName}
                required
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                placeholder="e.g. Holographic"
              />
            </div>
            <div>
              <label htmlFor="admin-tag-description" className="mb-1.5 block text-sm font-medium text-foreground">Description (optional)</label>
              <Textarea
                id="admin-tag-description"
                aria-describedby="admin-tag-description-hint"
                rows={4}
                value={formData.description}
                onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
              />
              <p id="admin-tag-description-hint" className="mt-1 text-xs text-muted-foreground">
                Used by search engines, not shown on the tag’s page. Brands, series and characters get a page; categories don’t.
              </p>
            </div>
            <ErrorAlert message={saveError} />
            <DialogFooter className="mt-6 flex-col-reverse gap-2 border-t border-border/20 pt-4 sm:flex-row">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setIsDialogOpen(false)}
                className="w-full rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted sm:w-auto"
                disabled={isCreating || isUpdating}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isCreating || isUpdating}
                className="w-full rounded-lg bg-foreground px-4 py-2 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-50 sm:w-auto"
              >
                {isCreating || isUpdating ? 'Saving...' : 'Save Tag'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
