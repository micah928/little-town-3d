/**
 * 节气详情 — a small paper card: the term, its ink-line drawing, one line of
 * phenology and how many days the next term still is.
 *
 * Purely presentational: opening it, Escape and the backdrop belong to the
 * board, so the card itself holds no state and can be rendered anywhere.
 */
import type { ReactElement } from "react";
import type { SolarTerm } from "../../simulation/calendar/calendar-types";
import { SolarTermGlyph, termOrdinal } from "../calendar/solar-term-visuals";
import { termNote } from "./term-notes";

export interface TermDetailCardProps {
  term: SolarTerm;
  /** The term that begins after this one. */
  nextTerm: SolarTerm;
  /** Days left in the running term, 1 … 15. */
  daysToNextTerm: number;
  onClose: () => void;
}

export function TermDetailCard({
  term,
  nextTerm,
  daysToNextTerm,
  onClose,
}: TermDetailCardProps): ReactElement {
  return (
    <div className="alm-term-backdrop" onClick={onClose}>
      <div
        className="alm-term-card"
        role="dialog"
        aria-modal="true"
        aria-label={`${term}节气`}
        onClick={(event) => event.stopPropagation()}
      >
        <div className="alm-term-card__head">
          <span className="alm-term-card__glyph">
            <SolarTermGlyph term={term} size={40} />
          </span>
          <span className="alm-term-card__title">
            <b className="alm-term-card__name">{term}</b>
            <span className="alm-term-card__meta">
              {`第 ${termOrdinal(term)} 节 · 距${nextTerm} ${daysToNextTerm} 日`}
            </span>
          </span>
          <button type="button" className="alm-term-card__close" onClick={onClose}>
            收起
          </button>
        </div>
        <p className="alm-term-card__note">{termNote(term)}</p>
      </div>
    </div>
  );
}