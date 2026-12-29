'use client';

import { useRef, useState } from 'react';
import { useRouter, useParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { ArrowLeft, History, Pencil, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { ErrorAlert } from '@/components/ui/error-alert';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import QueryConfigs from '@/configs/api/query-config';
import MutationConfigs from '@/configs/api/mutation-config';
import useCustomizeQuery from '@/hooks/use-customize-query';
import useCustomizeMutation from '@/hooks/use-customize-mutation';
import type { IBaseApiResponse } from '@/interfaces/api-response';
import type {
  AdminLegalType,
  IAdminFaqCreate,
  IAdminFaqItem,
  IAdminFaqListResponse,
  IAdminFaqUpdate,
  IAdminLegalListResponse,
  IAdminLegalDocument,
  IAdminLegalCreate,
  IAdminLegalUpdate,
  LegalDocumentType,
} from '@/interfaces/legal';
import { cn } from '@/lib/utils';
import { AdminLoadError } from '@/components/admin/admin-load-error';
import { AdminDetailSkeleton } from '@/components/admin/admin-skeletons';
import { useUnsavedChangesGuard } from '@/hooks/use-unsaved-changes-guard';
import { LEAVE_MESSAGE } from '@/lib/unsaved-changes';
import { getFriendlyErrorMessage } from '@/utils/api-errors';
import { ADMIN_TEXT_LIMITS } from '@/utils/admin';
import { formatLocalDate } from '@/utils/store-date';

const CANONICAL_LABELS: Record<AdminLegalType, string> = {
  faq: 'FAQ',
  shipping_returns: 'Shipping & Returns',
  terms: 'Terms of Service',
  privacy: 'Privacy Policy',
};

const DEFAULT_FAQ_FORM = {
  question: '',
  answer: '',
  category: 'General',
  sortOrder: '0',
  isPublished: true,
};

function createDefaultFaqFormState() {
  return {
    ...DEFAULT_FAQ_FORM,
  };
}

function getFaqFormState(item: IAdminFaqItem) {
  return {
    question: item.question,
    answer: item.answer,
    category: item.category,
    sortOrder: String(item.sortOrder),
    isPublished: item.isPublished,
  };
}

function hasFaqChanges(formState: typeof DEFAULT_FAQ_FORM, item: IAdminFaqItem | undefined): boolean {
  if (!item) return Boolean(formState.question.trim() || formState.answer.trim());

  const saved = getFaqFormState(item);

  return formState.question.trim() !== saved.question.trim()
    || formState.answer.trim() !== saved.answer.trim()
    || formState.category.trim() !== saved.category.trim()
    || formState.sortOrder !== saved.sortOrder
    || formState.isPublished !== saved.isPublished;
}

export function AdminLegalEditorPage() {
  const params = useParams();
  const type = String(params.type ?? '') as AdminLegalType;

  if (type === 'faq') {
    return <AdminFaqEditor />;
  }

  return <AdminLegalDocumentEditor type={type as LegalDocumentType} />;
}

function AdminLegalDocumentEditor({ type }: { type: LegalDocumentType }) {
  const router = useRouter();
  const label = CANONICAL_LABELS[type];
  const queryClient = useQueryClient();
  const [saveError, setSaveError] = useState<string | null>(null);

  const {
    data: listData,
    isPending: isListPending,
    isError: isListError,
    isFetching: isListFetching,
    refetch: refetchList,
  } = useCustomizeQuery<IAdminLegalListResponse>({
    queryKey: ['admin', 'legal'],
    queryFn: () => QueryConfigs.fetchAdminLegalDocs(),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const allItems = listData?.data?.data?.items ?? [];
  const typeDocs = allItems.filter((i) => i.type === type);
  const activeDoc = typeDocs.find((i) => i.isActive) ?? typeDocs[0];
  const exists = !!activeDoc;

  const handleSaveError = (error: unknown) => {
    setSaveError(getFriendlyErrorMessage(error, 'This version could not be published. Please try again.'));
  };

  const { mutation: createDoc, isPending: isCreating } = useCustomizeMutation<
    IAdminLegalDocument,
    IAdminLegalCreate
  >({
    mutationFn: MutationConfigs.createAdminLegalDoc,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal'] });
      toast.success(`${label} published.`);
      router.push('/admin/legal');
    },
    onError: handleSaveError,
  });

  const { mutation: updateDoc, isPending: isUpdating } = useCustomizeMutation<
    IAdminLegalDocument,
    { id: string; data: IAdminLegalUpdate }
  >({
    mutationFn: MutationConfigs.updateAdminLegalDoc,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal'] });
      toast.success(`${label} published.`);
      router.push('/admin/legal');
    },
    onError: handleSaveError,
  });

  const isSubmitting = isCreating || isUpdating;

  const handleSubmit = (submittedContent: string, currentDoc?: IAdminLegalDocument) => {
    setSaveError(null);
    if (exists && currentDoc) {
      updateDoc({
        id: currentDoc.id,
        data: {
          content: submittedContent,
        },
      });
    } else {
      createDoc({
        type,
        content: submittedContent,
      });
    }
  };

  if (isListPending) {
    return (
      <AdminDetailSkeleton label="Loading document" />
    );
  }

  // Without this, a failed request would offer to publish a blank first version over the live page.
  if (isListError && !listData) {
    return (
      <AdminLoadError
        message={`${label} could not be loaded.`}
        isRetrying={isListFetching}
        onRetry={() => void refetchList()}
      />
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-16">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Go back"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0 text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {exists ? `Edit ${label}` : `Create ${label}`}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {exists 
              ? `Currently editing version ${activeDoc.version}. Saving will publish a new version.`
              : 'Create the first version of this document.'}
          </p>
        </div>
      </div>

      <LegalDocumentForm
        key={activeDoc?.id ?? type ?? 'legal-document'}
        exists={exists}
        activeDoc={activeDoc}
        isSubmitting={isSubmitting}
        saveError={saveError}
        onCancel={() => router.back()}
        onSubmit={(content) => {
          handleSubmit(content, activeDoc);
        }}
      />

      {/* Version History */}
      {typeDocs.length > 0 && (
        <div className="mt-16">
          <h2 className="mb-4 flex items-center gap-2 text-lg font-semibold text-foreground">
            <History className="h-5 w-5 text-muted-foreground" />
            Version History
          </h2>
          <div className="overflow-x-auto rounded-xl border border-border/40 bg-card shadow-sm">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-border/20 bg-muted/30 text-muted-foreground">
                  <th className="px-4 py-3 font-medium">Version</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/20">
                {typeDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td className="px-4 py-3 font-medium text-foreground">v{doc.version}</td>
                    <td className="px-4 py-3">
                      {doc.isActive ? (
                        <span className="inline-flex rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary-strong">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                          Archived
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {formatLocalDate(doc.createdAt, true)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminFaqEditor() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [formState, setFormState] = useState(createDefaultFaqFormState);
  const [saveError, setSaveError] = useState<string | null>(null);
  const formSectionRef = useRef<HTMLDivElement | null>(null);
  const questionInputRef = useRef<HTMLInputElement | null>(null);

  const { data, isPending, isError } = useCustomizeQuery<IAdminFaqListResponse>({
    queryKey: ['admin', 'legal', 'faq'],
    queryFn: () => QueryConfigs.fetchAdminFaqItems(),
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  const faqItems = [...(data?.data?.data?.items ?? [])].sort((left, right) => {
    if (left.sortOrder !== right.sortOrder) {
      return left.sortOrder - right.sortOrder;
    }

    return left.question.localeCompare(right.question);
  });

  const { mutation: createFaqItem, isPending: isCreating } = useCustomizeMutation<
    IAdminFaqItem,
    IAdminFaqCreate
  >({
    mutationFn: MutationConfigs.createAdminFaqItem,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal', 'faq'] });
      openForm();
      toast.success('FAQ item created.');
    },
    onError: handleSaveError,
  });

  const { mutationAsync: updateFaqItem, isPending: isUpdating } = useCustomizeMutation<
    IAdminFaqItem,
    { id: string; data: IAdminFaqUpdate }
  >({
    mutationFn: MutationConfigs.updateAdminFaqItem,
    onSuccess: (response) => {
      const savedItem = response.data.data;
      queryClient.setQueryData<AxiosResponse<IBaseApiResponse<IAdminFaqListResponse>>>(['admin', 'legal', 'faq'], (current) => current && {
        ...current,
        data: {
          ...current.data,
          data: { items: current.data.data.items.map((item) => (item.id === savedItem.id ? savedItem : item)) },
        },
      });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal'] });
      void queryClient.invalidateQueries({ queryKey: ['admin', 'legal', 'faq'] });
      toast.success('FAQ item saved.');
    },
  });

  const isSubmitting = isCreating || isUpdating;
  const isCreatingNewItem = editingItemId === null;
  const selectedItem = faqItems.find((item) => item.id === editingItemId);

  const isDirty = hasFaqChanges(formState, selectedItem);

  useUnsavedChangesGuard(isDirty);

  function handleSaveError(error: unknown) {
    setSaveError(getFriendlyErrorMessage(error, 'This FAQ item could not be saved. Please try again.'));
  }

  function focusFaqForm() {
    window.requestAnimationFrame(() => {
      formSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      questionInputRef.current?.focus();
    });
  }

  function openForm(item?: IAdminFaqItem) {
    setEditingItemId(item?.id ?? null);
    setSaveError(null);
    setFormState(item ? getFaqFormState(item) : createDefaultFaqFormState());
    focusFaqForm();
  }

  /** Opens another item, or a blank one, in the same form. */
  function switchForm(item?: IAdminFaqItem) {
    if (!isDirty || window.confirm(LEAVE_MESSAGE)) {
      openForm(item);
    }
  }

  function handleSubmit() {
    const sortOrder = Number.parseInt(formState.sortOrder, 10);
    setSaveError(null);

    if (!Number.isInteger(sortOrder) || sortOrder < 0) {
      return;
    }

    const payload = {
      question: formState.question.trim(),
      answer: formState.answer.trim(),
      category: formState.category.trim(),
      sortOrder,
      isPublished: formState.isPublished,
    };

    if (editingItemId) {
      updateFaqItem({
        id: editingItemId,
        data: payload,
      }).catch(handleSaveError);

      return;
    }

    createFaqItem(payload);
  }

  function handleTogglePublished(item: IAdminFaqItem) {
    updateFaqItem({
      id: item.id,
      data: {
        question: item.question,
        answer: item.answer,
        category: item.category,
        sortOrder: item.sortOrder,
        isPublished: !item.isPublished,
      },
    }).then(() => {
      if (item.id === editingItemId) {
        setFormState((current) => ({ ...current, isPublished: !item.isPublished }));
      }
    }).catch((error: unknown) => {
      toast.error(getFriendlyErrorMessage(
        error,
        `“${item.question}” could not be ${item.isPublished ? 'unpublished' : 'published'}. Please try again.`,
      ));
    });
  }

  if (isPending) {
    return (
      <AdminDetailSkeleton label="Loading document" />
    );
  }

  return (
    <div className="mx-auto max-w-4xl pb-16">
      <div className="flex items-center gap-4">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Go back"
          onClick={() => router.back()}
          className="h-8 w-8 shrink-0 text-muted-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Manage FAQ</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Create, edit, and publish FAQ items from the same legal admin area.
          </p>
        </div>
      </div>

      {isError && !data ? (
        <div className="mt-8 rounded-xl bg-destructive/5 py-16 text-center">
          <p className="font-medium text-destructive">
            Failed to load FAQ items. Please try again.
          </p>
        </div>
      ) : (
        <>
          <div className="mt-8 rounded-xl border border-border/40 bg-card p-6 shadow-sm">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-base font-semibold text-foreground">FAQ Items</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Published items appear on the storefront FAQ page in sort order.
                </p>
              </div>
              <Button type="button" variant="outline" onClick={() => switchForm()}>
                <Plus className="mr-2 h-4 w-4" />
                New FAQ Item
              </Button>
            </div>

            {faqItems.length === 0 ? (
              <div className="mt-6 rounded-xl border border-dashed border-border/60 bg-background px-6 py-10 text-center">
                <p className="text-sm font-medium text-foreground">No FAQ items yet.</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Create the first FAQ item below. Leave it unpublished until it is ready.
                </p>
              </div>
            ) : (
              <div className="mt-6 space-y-3">
                {faqItems.map((item) => {
                  const isEditingThisItem = item.id === editingItemId;

                  return (
                    <div
                      key={item.id}
                      className={cn(
                        'rounded-xl border px-4 py-4 transition-colors',
                        isEditingThisItem
                          ? 'border-primary/30 bg-primary/5'
                          : 'border-border/40 bg-background',
                      )}
                    >
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="font-medium text-foreground">{item.question}</h3>
                            <span
                              className={cn(
                                'inline-flex rounded-full px-2 py-0.5 text-xs font-medium',
                                item.isPublished
                                  ? 'bg-primary/10 text-primary-strong'
                                  : 'bg-muted text-muted-foreground',
                              )}
                            >
                              {item.isPublished ? 'Published' : 'Draft'}
                            </span>
                          </div>
                          <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
                            <span>Category: {item.category}</span>
                            <span>Sort Order: {item.sortOrder}</span>
                            <span>Updated: {formatLocalDate(item.updatedAt, true)}</span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => switchForm(item)}>
                            <Pencil className="mr-2 h-3.5 w-3.5" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant={item.isPublished ? 'outline' : 'default'}
                            size="sm"
                            onClick={() => handleTogglePublished(item)}
                            disabled={isSubmitting}
                          >
                            {item.isPublished ? 'Unpublish' : 'Publish'}
                          </Button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              handleSubmit();
            }}
            className="mt-8 space-y-8"
          >
            <div ref={formSectionRef} className="rounded-xl border border-border/40 bg-card p-6 shadow-sm">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-base font-semibold text-foreground">
                    {isCreatingNewItem ? 'Create FAQ Item' : 'Edit FAQ Item'}
                  </h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {selectedItem
                      ? `Editing ${selectedItem.question}.`
                      : 'Add a new FAQ item to the storefront list.'}
                  </p>
                </div>
                {!isCreatingNewItem ? (
                  <Button type="button" variant="outline" onClick={() => switchForm()}>
                    Create New Instead
                  </Button>
                ) : null}
              </div>

              <div className="mt-6 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="faq-question" className="mb-1.5 block text-sm font-medium text-foreground">
                    Question
                  </label>
                  <Input
                    id="faq-question"
                    ref={questionInputRef}
                    value={formState.question}
                    onChange={(event) => setFormState((current) => ({
                      ...current,
                      question: event.target.value,
                    }))}
                    placeholder="When will my order ship?"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="faq-category" className="mb-1.5 block text-sm font-medium text-foreground">
                    Category
                  </label>
                  <Input
                    id="faq-category"
                    maxLength={ADMIN_TEXT_LIMITS.faqCategory}
                    value={formState.category}
                    onChange={(event) => setFormState((current) => ({
                      ...current,
                      category: event.target.value,
                    }))}
                    placeholder="Shipping"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="faq-sort-order" className="mb-1.5 block text-sm font-medium text-foreground">
                    Sort Order
                  </label>
                  <Input
                    id="faq-sort-order"
                    type="number"
                    min="0"
                    value={formState.sortOrder}
                    onChange={(event) => setFormState((current) => ({
                      ...current,
                      sortOrder: event.target.value,
                    }))}
                    required
                  />
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="faq-answer" className="mb-1.5 block text-sm font-medium text-foreground">
                    Answer
                  </label>
                  <Textarea
                    id="faq-answer"
                    rows={8}
                    value={formState.answer}
                    onChange={(event) => setFormState((current) => ({
                      ...current,
                      answer: event.target.value,
                    }))}
                    placeholder="Orders will be shipped within 3–7 business days."
                    required
                  />
                </div>
              </div>

              <label className="mt-5 flex items-center gap-3 text-sm text-foreground">
                <input
                  type="checkbox"
                  checked={formState.isPublished}
                  onChange={(event) => setFormState((current) => ({
                    ...current,
                    isPublished: event.target.checked,
                  }))}
                  className="h-4 w-4 rounded border border-input"
                />
                Publish this FAQ item on save
              </label>
            </div>

            <ErrorAlert message={saveError} />

            <div className="flex items-center justify-end gap-4 border-t border-border/20 pt-6">
              <Button type="button" variant="outline" onClick={() => router.back()} disabled={isSubmitting}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={
                  isSubmitting
                  || !formState.question.trim()
                  || !formState.answer.trim()
                  || !formState.category.trim()
                  || !Number.isInteger(Number.parseInt(formState.sortOrder, 10))
                  || Number.parseInt(formState.sortOrder, 10) < 0
                }
              >
                {isSubmitting ? (
                  <span className="flex items-center gap-2">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    Saving...
                  </span>
                ) : isCreatingNewItem ? (
                  'Create FAQ Item'
                ) : (
                  'Save FAQ Item'
                )}
              </Button>
            </div>
          </form>
        </>
      )}
    </div>
  );
}

function LegalDocumentForm({
  exists,
  activeDoc,
  isSubmitting,
  saveError,
  onCancel,
  onSubmit,
}: {
  exists: boolean;
  activeDoc?: IAdminLegalDocument;
  isSubmitting: boolean;
  saveError: string | null;
  onCancel: () => void;
  onSubmit: (content: string, activeDoc?: IAdminLegalDocument) => void;
}) {
  const [content, setContent] = useState(activeDoc?.content ?? '');

  useUnsavedChangesGuard(content.trim() !== (activeDoc?.content ?? '').trim());

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(content.trim(), activeDoc);
      }}
      className="mt-8 space-y-8"
    >
      <div className="rounded-xl border border-border/40 bg-card p-6 shadow-sm">
        <h2 className="text-base font-semibold text-foreground">Document Content</h2>
        <div className="mt-4">
          <label htmlFor="content" className="sr-only">
            Content
          </label>
          <textarea
            id="content"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Enter document text here..."
            rows={25}
            required
            className="flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          />
        </div>
      </div>

      <ErrorAlert message={saveError} />

      <div className="flex items-center justify-end gap-4 border-t border-border/20 pt-6">
        <Button type="button" variant="outline" onClick={onCancel} disabled={isSubmitting}>
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting || !content.trim()}>
          {isSubmitting ? (
            <span className="flex items-center gap-2">
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
              Saving...
            </span>
          ) : exists ? (
            'Publish New Version'
          ) : (
            'Create and Publish'
          )}
        </Button>
      </div>
    </form>
  );
}
