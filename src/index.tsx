import { createRoot } from "react-dom/client";
import { HashRouter } from "react-router";

const root = createRoot(document.getElementById("root") as Element);
if (window.location.hash === "#desktop-lyrics") {
  const policy = document.createElement("meta");
  policy.httpEquiv = "Content-Security-Policy";
  policy.content =
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:";
  document.head.appendChild(policy);
  void import("./pages/desktop-lyrics").then(({ default: DesktopLyrics }) => root.render(<DesktopLyrics />));
} else {
  void import("./app").then(({ App }) =>
    root.render(
      <HashRouter>
        <App />
      </HashRouter>,
    ),
  );
}
