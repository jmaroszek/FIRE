import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { useStore } from "./store";
import { startTheme } from "./theme";
import "./styles.css";

startTheme();

// Most actions are started from a click and not awaited, so a failed save, load or delete
// ends up here. Without this the click would seem to do nothing.
window.addEventListener("unhandledrejection", (event) => {
  useStore.getState().reportFailure(event.reason);
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
