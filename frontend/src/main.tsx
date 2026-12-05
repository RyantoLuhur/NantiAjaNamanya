import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AccountPage } from "./pages/AccountPage";
import "./index.css";

const normalizedPath = window.location.pathname.replace(/\/+$/, "") || "/";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {normalizedPath === "/account" ? <AccountPage /> : <App />}
  </StrictMode>,
);
