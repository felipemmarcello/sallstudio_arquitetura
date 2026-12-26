import { useState, type ReactNode } from "react";
import { X } from "lucide-react";
import {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
export function DeleteDialog({
  label = "Excluir",
  description,
  onConfirm,
  accessibleLabel,
  confirmLabel = "Confirmar exclusão",
  busyLabel = "Excluindo…",
  disabled = false,
  iconOnly = false,
  children,
}: {
  label?: string;
  description: string;
  onConfirm: () => Promise<void>;
  accessibleLabel?: string;
  confirmLabel?: string;
  busyLabel?: string;
  disabled?: boolean;
  iconOnly?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <AlertDialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) {
          setOpen(value);
          setError("");
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button
          type="button"
          variant={iconOnly ? "ghost" : "outline"}
          disabled={disabled}
          className={"delete-button" + (iconOnly ? " delete-icon-button" : "")}
          aria-label={accessibleLabel || (iconOnly ? label : undefined)}
          title={iconOnly ? label : undefined}
        >
          {iconOnly ? <X size={18} aria-hidden="true" /> : label}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogTitle>{label}?</AlertDialogTitle>
        <AlertDialogDescription className="wrap-anywhere">{description}</AlertDialogDescription>
        {children && <fieldset disabled={busy}>{children}</fieldset>}
        {error && (
          <p role="alert" className="form-error">
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await onConfirm();
                setOpen(false);
              } catch (e) {
                setError(
                  e instanceof Error ? e.message : "Não foi possível concluir a operação.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? busyLabel : confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
