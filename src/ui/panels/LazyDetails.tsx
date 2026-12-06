import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

interface LazyDetailsProps {
  summary: ReactNode;
  children: ReactNode;
  className?: string;
}

/**
 * Native <details> whose body is mounted on first expand and kept afterwards.
 * A collapsed roster costs no nodes and no formatter calls, while toggle order,
 * keyboard activation and print behaviour stay the browser's own.
 */
export function LazyDetails({ summary, children, className }: LazyDetailsProps) {
  const ref = useRef<HTMLDetailsElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const reveal = (): void => {
      if (node.open) setRevealed(true);
    };
    node.addEventListener("toggle", reveal);
    return () => node.removeEventListener("toggle", reveal);
  }, []);

  return (
    <details className={className} ref={ref}>
      <summary onClick={() => setRevealed(true)}>{summary}</summary>
      {revealed ? children : null}
    </details>
  );
}
