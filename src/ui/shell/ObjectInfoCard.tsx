import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { formatMinuteOfDay } from "../../simulation/clock/clock-types";
import type { ScreenAnchor } from "./ui-shell-store";

/** Air between the anchor point and the card, in CSS pixels. */
export const CARD_GAP = 18;
/** Air between the card and the viewport edge, in CSS pixels. */
export const CARD_MARGIN = 12;

export interface CardSize {
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

export interface CardPlacement {
  x: number;
  y: number;
  /** Which side of the anchor the card ended up on. */
  side: "above" | "below";
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function round(value: number): number {
  return Math.round(value);
}

function join(parts: (string | null | undefined)[]): string {
  return parts.filter((part) => part !== null && part !== undefined && part !== "").join(" · ");
}

/**
 * Places one card next to its anchor: above when there is room (so it never
 * covers the object), otherwise below, and always clamped inside the viewport.
 */
export function placeCard(
  anchor: ScreenAnchor,
  size: CardSize,
  viewport: ViewportSize,
  gap: number = CARD_GAP,
  margin: number = CARD_MARGIN,
): CardPlacement {
  const maxX = Math.max(margin, viewport.width - size.width - margin);
  const maxY = Math.max(margin, viewport.height - size.height - margin);
  const above = anchor.y - gap - size.height;
  const side: CardPlacement["side"] = above >= margin ? "above" : "below";
  const wanted = side === "above" ? above : anchor.y + gap;
  return {
    x: clamp(anchor.x - size.width / 2, margin, maxX),
    y: clamp(wanted, margin, maxY),
    side,
  };
}

/** The few facts a selected building can offer without inventing any. */
export interface BuildingFacts {
  /** Chinese archetype name, so a boardless building still reads as a kind of building. */
  archetypeLabel?: string;
  floors: number;
  height: number;
  footprintArea: number;
  /** Shop board over the door, when the building carries a storefront. */
  board?: string;
  /** Extra measured note, e.g. the archetype label or a riverfront mark. */
  note?: string;
}

export interface ResidentFacts {
  name: string;
  age?: number;
  occupationName: string;
  householdName: string;
  activityLabel?: string;
  locationLabel?: string;
}

export interface BusinessFacts {
  name: string;
  statusLabel: string;
  staffCount: number;
  onDutyCount: number;
  openMinute: number;
  closeMinute: number;
}

export interface VehicleFacts {
  label: string;
  load: number;
  capacity: number;
  crew: number;
  hasRoute: boolean;
}

export interface VesselFacts {
  label: string;
  cargo: number;
  capacity: number;
  crew: number;
  hasRoute: boolean;
  mastHeight: number;
}

export interface EventFacts {
  name: string;
  statusLabel: string;
  participants: number;
  capacity: number;
  venueId: string;
}

export interface VenueFacts {
  /** Chinese venue kind, read from the venue id the world assigned. */
  label: string;
  /** The road, building, dock or green the venue was cut from. */
  referenceId?: string;
}

/** One selection plus whatever the caller managed to resolve for it. */
export type SummaryInput =
  | { type: "building" | "compound"; id: string; building?: BuildingFacts }
  | { type: "resident"; id: string; resident?: ResidentFacts }
  | { type: "business"; id: string; business?: BusinessFacts }
  | { type: "vehicle"; id: string; vehicle?: VehicleFacts }
  | { type: "vessel"; id: string; vessel?: VesselFacts }
  | { type: "event"; id: string; event?: EventFacts }
  | { type: "venue"; id: string; venue?: VenueFacts };

export interface InfoSummary {
  /** Chinese noun for the object kind, shown as the card eyebrow. */
  kind: string;
  title: string;
  facts: string[];
}

/**
 * Turns one resolved selection into the card summary. Every fact comes from
 * the world, the snapshot or the engine transform the caller passed in; an
 * unresolved object keeps its id as the title and says nothing else.
 */
export function buildObjectSummary(input: SummaryInput): InfoSummary {
  switch (input.type) {
    case "building":
    case "compound": {
      const kind = input.type === "building" ? "建筑" : "组团";
      const facts = input.building;
      if (!facts) return { kind, title: input.id, facts: [] };
      return {
        kind,
        title: facts.board ?? (facts.archetypeLabel ? `${facts.archetypeLabel} ${input.id}` : input.id),
        facts: [
          `${facts.floors} 层 · ${round(facts.height)} m`,
          `占地 ${round(facts.footprintArea)} ㎡`,
          facts.note ?? "",
        ].filter((fact) => fact !== ""),
      };
    }
    case "resident": {
      const facts = input.resident;
      if (!facts) return { kind: "居民", title: input.id, facts: [] };
      return {
        kind: "居民",
        title: facts.name,
        facts: [
          join([facts.age === undefined ? null : `${facts.age} 岁`, facts.occupationName]),
          join([facts.householdName, facts.activityLabel]),
          facts.locationLabel ? `所在 ${facts.locationLabel}` : "",
        ].filter((fact) => fact !== ""),
      };
    }
    case "business": {
      const facts = input.business;
      if (!facts) return { kind: "商铺", title: input.id, facts: [] };
      return {
        kind: "商铺",
        title: facts.name,
        facts: [
          join([facts.statusLabel, `在岗 ${facts.onDutyCount}/${facts.staffCount} 人`]),
          `营业 ${formatMinuteOfDay(facts.openMinute)}–${formatMinuteOfDay(facts.closeMinute)}`,
        ].filter((fact) => fact !== ""),
      };
    }
    case "vehicle": {
      const facts = input.vehicle;
      if (!facts) return { kind: "车马", title: input.id, facts: [] };
      return {
        kind: "车马",
        title: facts.label,
        facts: [
          join([facts.hasRoute ? "在途" : "待发", `载 ${facts.load}/${facts.capacity}`]),
          `随行 ${facts.crew} 人`,
        ].filter((fact) => fact !== ""),
      };
    }
    case "vessel": {
      const facts = input.vessel;
      if (!facts) return { kind: "舟船", title: input.id, facts: [] };
      return {
        kind: "舟船",
        title: facts.label,
        facts: [
          join([facts.hasRoute ? "在航" : "停泊", `载 ${facts.cargo}/${facts.capacity}`]),
          join([`船工 ${facts.crew} 人`, `桅高 ${round(facts.mastHeight)} m`]),
        ].filter((fact) => fact !== ""),
      };
    }
    case "event": {
      const facts = input.event;
      if (!facts) return { kind: "节庆", title: input.id, facts: [] };
      return {
        kind: "节庆",
        title: facts.name,
        facts: [
          join([facts.statusLabel, `到场 ${facts.participants}/${facts.capacity} 人`]),
          `场地 ${facts.venueId}`,
        ].filter((fact) => fact !== ""),
      };
    }
    case "venue": {
      const facts = input.venue;
      if (!facts) return { kind: "场地", title: input.id, facts: [] };
      return {
        kind: "场地",
        title: facts.label,
        facts: [facts.referenceId ? `取自 ${facts.referenceId}` : ""].filter((fact) => fact !== ""),
      };
    }
  }
}

export interface ObjectInfoCardProps {
  summary: InfoSummary;
  anchor: ScreenAnchor;
  onOpenDetail: () => void;
  onDismiss: () => void;
}

/**
 * The transparent paper tag that hangs next to the selected scene object. It
 * owns no data: the host resolves the summary and the projector the anchor.
 */
export function ObjectInfoCard({ summary, anchor, onOpenDetail, onDismiss }: ObjectInfoCardProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [size, setSize] = useState<CardSize>({ width: 0, height: 0 });
  const [viewport, setViewport] = useState<ViewportSize>(() =>
    typeof window === "undefined" ? { width: 0, height: 0 } : { width: window.innerWidth, height: window.innerHeight },
  );

  const measure = useCallback(() => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    setSize((previous) =>
      Math.abs(previous.width - rect.width) < 0.5 && Math.abs(previous.height - rect.height) < 0.5
        ? previous
        : { width: rect.width, height: rect.height },
    );
    setViewport((previous) =>
      previous.width === window.innerWidth && previous.height === window.innerHeight
        ? previous
        : { width: window.innerWidth, height: window.innerHeight },
    );
  }, []);

  const contentKey = summary.kind + summary.title + summary.facts.join("|");
  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
    // Re-measure whenever the card text changes length.
  }, [measure, contentKey]);

  const view = viewport.width > 0 && viewport.height > 0 ? viewport : { width: 1440, height: 900 };
  const placement = placeCard(anchor, size.width > 0 ? size : { width: 288, height: 132 }, view);

  return (
    <aside
      ref={ref}
      className="scene-card"
      data-side={placement.side}
      style={{ left: `${placement.x}px`, top: `${placement.y}px` }}
      aria-label="选中对象信息"
    >
      <div className="scene-card__head">
        <span className="scene-card__kind">{summary.kind}</span>
        <button type="button" className="scene-card__close" onClick={onDismiss} title="收起卡片并取消选中" aria-label="收起卡片">
          ×
        </button>
      </div>
      <b className="scene-card__title" title={summary.title}>
        {summary.title}
      </b>
      {summary.facts.map((fact) => (
        <p className="scene-card__fact" key={fact}>
          {fact}
        </p>
      ))}
      <button type="button" className="scene-card__more" onClick={onOpenDetail}>
        展开详情
      </button>
    </aside>
  );
}
