import "./globals.css";
import "./christmas.css";
export const metadata = {
  title: "Arthur 3.0 · Mega Sul",
  applicationName: "Arthur 3.0",
  description: "Sistema de gestão e assistente da Mega Sul",
  manifest: "/manifest.webmanifest",
  themeColor: "#10141d",
  icons: {
    icon: [{ url: "/arthur-icon.svg", type: "image/svg+xml", sizes: "any" }],
    shortcut: ["/arthur-icon.svg"],
    apple: [{ url: "/icons/180", type: "image/png", sizes: "180x180" }]
  }
};
export default function RootLayout({ children }) {
  return (<html lang="pt-BR"><body>{children}</body></html>);
}
