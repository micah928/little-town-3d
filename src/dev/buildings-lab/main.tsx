import { createRoot } from "react-dom/client";
import { BuildingLab } from "./BuildingLab";

const host = document.getElementById("lab");
if (!host) throw new Error("building lab: #lab host element is missing");
createRoot(host).render(<BuildingLab />);
