import { Component, createRef, useLayoutEffect, type ReactNode } from "react";
import { Outlet, useLocation, useOutletContext, type Location } from "react-router-dom";
import { animateMotion, animateProjectPhoto, captureProjectPhoto, reducedMotionQuery } from "@/lib/page-motion";

type Cover = ReturnType<typeof captureProjectPhoto>;
type Ready = (path: string) => void;
type Navigation = {
  path: string;
  previousPath: string;
  cover?: Cover;
  scroll?: number;
};

const pages = ["/", "/projetos", "/sobre-nos", "/contato"];
const projectsList = /^\/projetos\/?$/i;

function findCard(main: HTMLElement | null, href: string) {
  return [...main?.querySelectorAll<HTMLAnchorElement>("a.project-card") ?? []]
    .find((card) => card.getAttribute("href") === href);
}

function headerBottom(site: HTMLElement | null) {
  return site?.querySelector(".site-header")?.getBoundingClientRect().bottom ?? 0;
}

export function PublicPageReady({ path }: { path: string }) {
  const ready = useOutletContext<Ready>();
  useLayoutEffect(() => {
    let active = true;
    // A retained page can be ready in the same commit that records the navigation.
    queueMicrotask(() => { if (active) ready(path); });
    return () => { active = false; };
  }, [path, ready]);
  return null;
}

export function PublicPageMotion({ header, footer }: { header: ReactNode; footer: ReactNode }) {
  const location = useLocation();
  return <PublicPageFrame location={location} header={header} footer={footer} />;
}

type FrameProps = { location: Location; header: ReactNode; footer: ReactNode };

class PublicPageFrame extends Component<FrameProps, unknown, Navigation | null> {
  private site = createRef<HTMLDivElement>();
  private reducedMotion = window.matchMedia(reducedMotionQuery);
  private motion?: AbortController;
  private pending?: Navigation;
  private projectsOrigin?: { key: string; projectPath: string; scroll: number };
  private browserScroll = window.history.scrollRestoration;

  componentDidMount() {
    window.history.scrollRestoration = "manual";
    this.reducedMotion.addEventListener("change", this.cancelMotion);
  }

  componentWillUnmount() {
    window.history.scrollRestoration = this.browserScroll;
    this.reducedMotion.removeEventListener("change", this.cancelMotion);
    this.cancelMotion();
  }

  getSnapshotBeforeUpdate(previous: FrameProps): Navigation | null {
    const location = this.props.location;
    const previousPath = previous.location.pathname;
    const path = location.pathname;
    if (path === previousPath) return null;

    const site = this.site.current;
    const main = site?.querySelector<HTMLElement>("main#conteudo") ?? null;
    const card = findCard(main, path);
    const returning = projectsList.test(path) && !projectsList.test(previousPath) && previousPath.startsWith("/projetos/");
    const cover = this.reducedMotion.matches ? undefined : captureProjectPhoto(
      (returning ? main : card)?.querySelector<HTMLElement>("[data-project-cover]") ?? null,
      headerBottom(site),
    );
    if (projectsList.test(previousPath) && card) {
      this.projectsOrigin = { key: previous.location.key, projectPath: path, scroll: window.scrollY };
    }
    const origin = returning && this.projectsOrigin?.key === location.key ? this.projectsOrigin : undefined;
    return { path, previousPath: origin?.projectPath ?? previousPath, cover, scroll: origin?.scroll };
  }

  componentDidUpdate(_previous: FrameProps, _state: unknown, navigation: Navigation | null) {
    if (!navigation) return;
    this.cancelMotion();
    this.pending = navigation;
  }

  private cancelMotion = () => {
    this.motion?.abort();
    this.motion = undefined;
  };

  private ready: Ready = (path) => {
    const site = this.site.current;
    const main = site?.querySelector<HTMLElement>("main#conteudo");
    const navigation = this.pending;
    if (!site || !main || !navigation || path !== navigation.path) return;
    this.pending = undefined;

    const returning = projectsList.test(path) && navigation.previousPath.startsWith("/projetos/");
    const card = returning ? findCard(main, navigation.previousPath) : undefined;
    if (navigation.scroll !== undefined) window.scrollTo({ top: navigation.scroll, behavior: "instant" });
    const focusTarget = card ?? main.querySelector<HTMLElement>("h1") ?? main;
    if (!card) focusTarget.tabIndex = -1;
    focusTarget.focus({ preventScroll: true });
    if (this.reducedMotion.matches || main.querySelector(".home-slideshow:not(.slideshow-empty)")) return;

    const signal = (this.motion = new AbortController()).signal;
    const detail = main.classList.contains("project-detail");
    const cover = (detail ? main : card)?.querySelector<HTMLElement>("[data-project-cover]");
    const shared = navigation.cover && cover && animateProjectPhoto(navigation.cover, cover, headerBottom(site), signal);
    if (detail) {
      const sections = shared
        ? ".page-heading, .project-description"
        : ".page-heading, .project-description, .project-gallery";
      main.querySelectorAll<HTMLElement>(sections).forEach((element) => {
        animateMotion(element, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], 245, signal);
      });
    } else if (!shared) {
      const direction = pages.indexOf(path) >= pages.indexOf(navigation.previousPath) ? 1 : -1;
      animateMotion(main, [{ opacity: 0.2, transform: `translateX(${direction * 20}px)` }, { opacity: 1, transform: "none" }], 245, signal);
    }
  };

  render() {
    return (
      <div className="public-site" ref={this.site}>
        {this.props.header}
        <Outlet context={this.ready} />
        {this.props.footer}
      </div>
    );
  }
}
