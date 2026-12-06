import type { CSSProperties } from "react";
import type { NavSection } from "./ui-shell-store";
import { SCROLL_ASSETS, type ScrollArtKey } from "./scroll-assets";

const ART_BY_SECTION: Record<NavSection, ScrollArtKey> = {
  overview: "bridge",
  buildings: "market",
  residents: "market",
  economy: "market",
  transport: "river",
  events: "court",
  environment: "river",
  venues: "court",
  analysis: "bridge",
};

function band(asset: string, position: string): CSSProperties {
  return { backgroundImage: `url(${asset})`, backgroundPosition: position };
}

/**
 * 画卷底景：上下绫边、左右引首与一幅《清明上河图》意境的绢本长卷。
 * 只作装饰，不接收指针事件；面板以半透明纸色压在上面。
 */
export function ScrollBackdrop({ section }: { section: NavSection }) {
  const art = SCROLL_ASSETS[ART_BY_SECTION[section]];
  return (
    <div className="scroll-backdrop" aria-hidden="true">
      <div className="scroll-art" style={band(art, "center center")} />
      <div className="scroll-scene scroll-scene-left" style={band(SCROLL_ASSETS.left, "center center")} />
      <div className="scroll-scene scroll-scene-right" style={band(art, "center center")} />
      <div className="scroll-band scroll-band-top" style={band(SCROLL_ASSETS.top, "center 42%")} />
      <div className="scroll-band scroll-band-bottom" style={band(SCROLL_ASSETS.bottom, "center 58%")} />
      <div className="scroll-band scroll-band-left" style={band(SCROLL_ASSETS.left, "center center")} />
      <div className="scroll-band scroll-band-right" style={band(SCROLL_ASSETS.right, "center center")} />
      <div className="scroll-wash" />
      <div className="scroll-silk" />
      <div className="scroll-seal">汴</div>
    </div>
  );
}
