import scrollTop from "../../assets/ui/qingming-scroll/scroll-top.webp?inline";
import scrollBottom from "../../assets/ui/qingming-scroll/scroll-bottom.webp?inline";
import scrollLeft from "../../assets/ui/qingming-scroll/scroll-left.webp?inline";
import scrollRight from "../../assets/ui/qingming-scroll/scroll-right.webp?inline";
import detailBridge from "../../assets/ui/qingming-scroll/detail-bridge.webp?inline";
import detailMarket from "../../assets/ui/qingming-scroll/detail-market.webp?inline";
import detailRiver from "../../assets/ui/qingming-scroll/detail-river.webp?inline";
import detailCourt from "../../assets/ui/qingming-scroll/detail-court.webp?inline";

/**
 * The scroll painting ships inside the bundle: the offline single-file build
 * forbids external ./assets references, so every crop is inlined as a data URI.
 */
export const SCROLL_ASSETS = {
  top: scrollTop,
  bottom: scrollBottom,
  left: scrollLeft,
  right: scrollRight,
  bridge: detailBridge,
  market: detailMarket,
  river: detailRiver,
  court: detailCourt,
} as const;

export type ScrollArtKey = keyof typeof SCROLL_ASSETS;
