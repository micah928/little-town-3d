import { createRoot } from "react-dom/client";
import { SkyLab } from "./SkyLab";

const host = document.getElementById("lab");
if (!host) throw new Error("sky lab: #lab host element is missing");
createRoot(host).render(<SkyLab />);
