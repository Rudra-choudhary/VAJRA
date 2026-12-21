import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./Welcome.js";
import "./index.css";
import "./workspace.css";

const rootElement = document.getElementById("root");
if (rootElement) {
  const root = ReactDOM.createRoot(rootElement);
  root.render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}
