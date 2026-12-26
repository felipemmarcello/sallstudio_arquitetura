/// <reference types="vite/client" />

declare module "*?brand-logo" {
  const image: { src: string; width: number; height: number };
  export default image;
}

declare module "*?social-icon" {
  const image: { src: string; width: number; height: number };
  export default image;
}

declare module "*?footer-logo" {
  const image: { src: string; srcSet: string; width: number; height: number };
  export default image;
}
