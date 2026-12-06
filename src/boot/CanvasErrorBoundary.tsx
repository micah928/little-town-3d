import React from "react";
import { bootFail } from "./boot-progress";

interface State { failed: boolean }

/** A Canvas that cannot start must reach the splash error card, not a blank page. */
export class CanvasErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: unknown): void {
    bootFail(error);
  }

  render(): React.ReactNode {
    return this.state.failed ? <div className="canvas-error-fallback" aria-hidden="true" /> : this.props.children;
  }
}