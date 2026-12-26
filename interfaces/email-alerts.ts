export interface IEmailAlertSettings {
  enabled: boolean;
}

export type TEmailAlertTarget =
  | { topic: 'new_kuji'; source: 'footer' | 'home' | 'subscribe' }
  | { topic: 'back_in_stock'; productId: string };

export type TEmailAlertRequest = TEmailAlertTarget & { email: string };

export interface IEmailAlertConfirmation {
  topic: TEmailAlertTarget['topic'];
  /** Null for new-kuji alerts. */
  product: { name: string; slug: string } | null;
}
