import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

interface IErrorAlertProps {
  className?: string;
  id?: string;
  message: string | null | undefined;
  /** Defaults to "Something went wrong"; pass a specific one when the cause is known. */
  title?: string;
}

export function ErrorAlert({ className, id, message, title = 'Something went wrong' }: IErrorAlertProps) {
  if (!message) {
    return null;
  }

  return (
    <Alert id={id} variant="destructive" className={className}>
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}
