import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

type Turnstile = {
  render(element: HTMLElement, options: {
    sitekey: string;
    action: string;
    "response-field": false;
    callback: (token: string) => void;
    "expired-callback": () => void;
    "error-callback": () => void;
  }): string;
  remove(widget: string): void;
};

let scriptLoading: Promise<Turnstile> | undefined;
function loadTurnstile(): Promise<Turnstile> {
  scriptLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    script.async = true;
    const fail = () => {
      script.remove();
      reject(new Error("Widget indisponível."));
    };
    script.onload = () => {
      const turnstile = (window as Window & { turnstile?: Turnstile }).turnstile;
      if (turnstile) resolve(turnstile);
      else fail();
    };
    script.onerror = fail;
    document.head.append(script);
  });
  return scriptLoading.catch((error) => {
    scriptLoading = undefined;
    throw error;
  });
}

export function TurnstileChallenge({ siteKey, onToken }: { siteKey: string; onToken: (token: string) => void }) {
  const element = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let remove = () => {};
    const fail = () => {
      if (active) {
        onToken("");
        setFailed(true);
      }
    };
    loadTurnstile().then((turnstile) => {
      if (!active || !element.current) return;
      const widget = turnstile.render(element.current, {
        sitekey: siteKey,
        action: "admin_login",
        "response-field": false,
        callback: (token) => {
          if (active) {
            setFailed(false);
            onToken(token);
          }
        },
        "expired-callback": () => { if (active) onToken(""); },
        "error-callback": fail,
      });
      remove = () => turnstile.remove(widget);
    }).catch(fail);
    return () => {
      active = false;
      remove();
    };
  }, [siteKey, onToken, attempt]);

  return (
    <div>
      <div ref={element} />
      {failed && (
        <>
          <p className="form-error" role="alert">Não foi possível carregar a verificação de segurança.</p>
          <Button type="button" onClick={() => { setFailed(false); setAttempt((value) => value + 1); }}>
            Recarregar verificação
          </Button>
        </>
      )}
    </div>
  );
}
