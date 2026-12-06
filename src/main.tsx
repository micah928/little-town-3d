import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./app/App";
import "./styles/index.css";
import "./styles/stage82-shell.css";
import "./styles/stage82-time.css";
import "./styles/stage9-shell.css";
import "./styles/stage13-audio.css";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
