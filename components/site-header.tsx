import studioLogo from "@/components/images/logo/sallstudio.png?brand-logo";
import lightStudioLogo from "@/components/images/logo/sallstudio-claro.png?brand-logo";
import Link from "@/lib/navigation";
import { usePathname } from "@/lib/navigation";
import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";
const links = [
  ["/", "página inicial"],
  ["/projetos", "projetos"],
  ["/sobre-nos", "sobre nós"],
  ["/contato", "contato"],
];
export function Brand({
  siteName,
  light = false,
  switchable = false,
}: {
  siteName: string;
  light?: boolean;
  switchable?: boolean;
}) {
  return (
    <Link href="/" className={light ? "brand brand-light" : "brand"} aria-label={`${siteName} — página inicial`}>
      <span className="brand-images">
        {(switchable || !light) && <img className="brand-image-dark" {...studioLogo} alt="" decoding="sync" />}
        {(switchable || light) && <img className="brand-image-light" {...lightStudioLogo} alt="" decoding="sync" />}
      </span>
    </Link>
  );
}
export function SiteHeader({
  siteName,
}: {
  siteName: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [projectDetail, setProjectDetail] = useState(false);
  const [overSlideshow, setOverSlideshow] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const isHome = pathname === "/";
    const site = document.querySelector(".public-site");
    let frame = 0;

    const updateHeader = () => {
      frame = 0;
      if (!isHome) {
        setOverSlideshow(false);
        return;
      }
      const header = headerRef.current;
      if (!header) return;
      const slideshow = document
        .querySelector(".home-slideshow:not(.slideshow-empty), .route-loading-home")
        ?.getBoundingClientRect();
      setOverSlideshow(
        !!slideshow && slideshow.top <= 0 && slideshow.bottom >= header.getBoundingClientRect().height,
      );
    };

    const scheduleHeaderUpdate = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(updateHeader);
    };

    let observedMain: Element | null = null;
    const mainObserver = new MutationObserver(() => {
      setProjectDetail(!!site?.querySelector(":scope > .project-detail"));
      if (isHome) scheduleHeaderUpdate();
    });
    const syncMainObserver = () => {
      if (!site) return;
      const currentMain = site.querySelector(":scope > main");
      if (currentMain === observedMain) return;
      mainObserver.disconnect();
      observedMain = currentMain;
      if (observedMain) {
        mainObserver.observe(observedMain, {
          attributes: true,
          attributeFilter: ["class"],
          childList: isHome,
        });
      }
    };

    const updatePage = () => {
      syncMainObserver();
      setProjectDetail(!!site?.querySelector(":scope > .project-detail"));
      if (isHome) {
        updateHeader();
      } else {
        setOverSlideshow(false);
      }
    };

    updatePage();
    const observer = new MutationObserver(updatePage);
    if (site) observer.observe(site, { childList: true });
    if (isHome) {
      window.addEventListener("scroll", scheduleHeaderUpdate, { passive: true });
      window.addEventListener("resize", scheduleHeaderUpdate);
    }
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      observer.disconnect();
      mainObserver.disconnect();
      if (isHome) {
        window.removeEventListener("scroll", scheduleHeaderUpdate);
        window.removeEventListener("resize", scheduleHeaderUpdate);
      }
    };
  }, [pathname]);
  const active = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);
  const transparentHeader = pathname === "/" && overSlideshow;
  return (
    <header className={transparentHeader ? "site-header site-header-over-slideshow" : "site-header"} ref={headerRef}>
      <a href="#conteudo" className="skip-link">
        Pular para o conteúdo
      </a>
      <Brand siteName={siteName} light={projectDetail || transparentHeader} switchable />
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetTrigger
          className="mobile-menu icon-button"
          aria-label="Abrir menu"
        >
          <Menu size={25} aria-hidden="true" />
        </SheetTrigger>
        <SheetContent className={projectDetail ? "mobile-sheet mobile-sheet-project" : "mobile-sheet"} showCloseButton={false}>
          <SheetClose
            className="icon-button sheet-close"
            aria-label="Fechar menu"
          >
            <X aria-hidden="true" />
          </SheetClose>
          <SheetTitle className="sr-only">{siteName}</SheetTitle>
          <SheetDescription className="sr-only">
            Navegação principal
          </SheetDescription>
          <nav aria-label="Menu de navegação">
            {links.map(([href, label]) => (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active(href) ? "page" : undefined}
              >
                {label}
              </Link>
            ))}
          </nav>
        </SheetContent>
      </Sheet>
    </header>
  );
}
