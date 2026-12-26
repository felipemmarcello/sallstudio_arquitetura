import { forwardRef, type AnchorHTMLAttributes } from "react";
import { Link as RouterLink, useLocation } from "react-router-dom";

export default forwardRef<HTMLAnchorElement, AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }>(function Link({ href, ...props }, ref) {
  return <RouterLink ref={ref} to={href} {...props} />;
});
export function usePathname() { return useLocation().pathname; }
export class PageNotFound extends Error {}
export function notFound(): never { throw new PageNotFound(); }
