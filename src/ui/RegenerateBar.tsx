import { useState } from "react";
import { useTownStore } from "../render/store/useTownStore";

export function RegenerateBar() {
  const config = useTownStore((s) => s.config);
  const regenerate = useTownStore((s) => s.regenerate);
  const [seedInput, setSeedInput] = useState(config.seed);

  const apply = () => {
    regenerate({ seed: seedInput.trim() || config.seed });
  };

  return (
    <div className="regen-bar">
      <label className="regen-field">
        <span>城郭种子</span>
        <input
          type="text"
          aria-label="城郭种子"
          value={seedInput}
          onChange={(e) => setSeedInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && apply()}
          placeholder="little-town-001"
        />
      </label>
      <button className="btn-regen" onClick={apply}>
        ↻ 重新生成
      </button>
    </div>
  );
}
