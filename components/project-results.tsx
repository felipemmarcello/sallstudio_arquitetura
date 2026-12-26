import { Component, createRef, type ReactNode } from "react";
import { animateMotion, captureProjectPhoto, isOnScreen, reducedMotionQuery } from "@/lib/page-motion";

type Props = { category?: string; children: ReactNode };
type Card = { rect: DOMRect; photo: ReturnType<typeof captureProjectPhoto> };

export class ProjectResults extends Component<Props, unknown, Map<string, Card> | null> {
  private results = createRef<HTMLDivElement>();
  private reducedMotion = window.matchMedia(reducedMotionQuery);
  private motion?: AbortController;

  componentDidMount() {
    this.reducedMotion.addEventListener("change", this.cancelMotion);
  }

  componentWillUnmount() {
    this.reducedMotion.removeEventListener("change", this.cancelMotion);
    this.cancelMotion();
  }

  getSnapshotBeforeUpdate(previous: Props) {
    if (previous.category === this.props.category || this.reducedMotion.matches) return null;
    const previousCards = new Map<string, Card>();
    for (const card of this.cards()) {
      const rect = card.getBoundingClientRect();
      previousCards.set(card.href, {
        rect,
        photo: captureProjectPhoto(card.querySelector("[data-project-cover]"), 0),
      });
    }
    return previousCards;
  }

  componentDidUpdate(_previous: Props, _state: unknown, previousCards: Map<string, Card> | null) {
    if (!previousCards || !this.results.current) return;
    this.cancelMotion();
    const signal = (this.motion = new AbortController()).signal;
    const cards = this.cards();
    for (const card of cards) {
      const before = previousCards.get(card.href);
      previousCards.delete(card.href);
      const after = card.getBoundingClientRect();
      if (!isOnScreen(after)) continue;
      if (before) {
        const x = before.rect.x - after.x;
        const y = before.rect.y - after.y;
        if (x || y) animateMotion(card, [{ transform: `translate(${x}px, ${y}px)` }, { transform: "none" }], 300, signal);
      } else {
        animateMotion(card, [{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], 220, signal);
      }
    }
    if (!cards.length && this.results.current.firstElementChild instanceof HTMLElement) {
      animateMotion(this.results.current.firstElementChild, [{ opacity: 0 }, { opacity: 1 }], 180, signal);
    }
    const origin = this.results.current.getBoundingClientRect();
    for (const { photo } of previousCards.values()) {
      if (!photo) continue;
      const ghost = new Image();
      ghost.src = photo.src;
      ghost.alt = "";
      ghost.setAttribute("aria-hidden", "true");
      ghost.className = "project-result-exit";
      Object.assign(ghost.style, {
        left: `${photo.rect.x - origin.x}px`,
        top: `${photo.rect.y - origin.y}px`,
        width: `${photo.rect.width}px`,
        height: `${photo.rect.height}px`,
      });
      this.results.current.append(ghost);
      const animation = animateMotion(ghost, [{ opacity: 1 }, { opacity: 0 }], 150, signal);
      const remove = () => ghost.remove();
      if (animation) void animation.finished.then(remove, remove);
      else remove();
    }
  }

  private cards() {
    return Array.from(this.results.current?.querySelectorAll<HTMLAnchorElement>(".projects-grid-gallery > a.project-card") ?? []);
  }

  private cancelMotion = () => {
    this.motion?.abort();
    this.motion = undefined;
  };

  render() {
    return <div className="project-results" ref={this.results}>{this.props.children}</div>;
  }
}
