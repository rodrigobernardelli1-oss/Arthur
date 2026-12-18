export default function manifest() {
  return {
    id: "/",
    name: "Arthur 3.0 · Mega Sul",
    short_name: "Arthur",
    description: "Sistema de gestão e assistente da Mega Sul",
    start_url: "/agente",
    scope: "/",
    display: "standalone",
    background_color: "#10141d",
    theme_color: "#10141d",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/512", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/arthur-icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any maskable"
      }
    ]
  };
}
