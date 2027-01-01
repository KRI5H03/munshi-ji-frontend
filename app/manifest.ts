import type { MetadataRoute } from "next";

/**
 * Makes the app installable from Chrome (Windows, Mac): its own icon and its own window.
 * Online only, on purpose: there is no service worker, so no bill, party or API reply is ever kept
 * for offline use. Do not add one that caches.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Munshi Ji",
    short_name: "Munshi Ji",
    description: "GST billing for your shop",
    lang: "en-IN",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f7f7",
    theme_color: "#3730a3",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
