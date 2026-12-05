import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { AccountPage } from "./pages/AccountPage";
import { IS_DUMMY_MODE } from "./api/client";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {window.location.pathname === "/account" && !IS_DUMMY_MODE ? <AccountPage /> : <App />}
  </StrictMode>,
);
