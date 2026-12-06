import React from "react";
import ReactDOM from "react-dom/client";
import { PanelsLab } from "./PanelsLab";
import "../../styles/index.css";
import "../../styles/stage82-shell.css";
import "../../styles/stage82-time.css";
import "../../styles/stage9-shell.css";

ReactDOM.createRoot(document.getElementById("lab")!).render(
  <React.StrictMode>
    <PanelsLab />
  </React.StrictMode>,
);
