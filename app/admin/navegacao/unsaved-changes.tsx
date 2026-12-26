import { useEffect } from "react";
import { useBlocker } from "react-router-dom";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

export function UnsavedChanges({ dirty, busy }: { dirty: boolean; busy: boolean }) {
  const active = dirty || busy;
  const blocker = useBlocker(({ currentLocation, nextLocation }) =>
    active && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search),
  );

  useEffect(() => {
    if (!active) return;
    const prevent = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [active]);

  if (blocker.state !== "blocked") return null;
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open) blocker.reset(); }}>
      <AlertDialogContent>
        <AlertDialogTitle>{busy ? "Aguarde a operação em andamento" : "Sair desta tela?"}</AlertDialogTitle>
        <AlertDialogDescription>
          {busy ? "Você poderá sair quando a operação terminar."
            : dirty ? "As alterações que você ainda não salvou serão descartadas."
            : "As alterações foram salvas. Você pode seguir para a tela escolhida."}
        </AlertDialogDescription>
        <AlertDialogFooter>
          <AlertDialogCancel>{busy ? "Voltar" : "Ficar nesta tela"}</AlertDialogCancel>
          {!busy && (
            <AlertDialogAction onClick={(event) => { event.preventDefault(); blocker.proceed(); }}>
              {dirty ? "Sair sem salvar" : "Sair"}
            </AlertDialogAction>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
