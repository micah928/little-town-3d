import { NAV_SECTIONS } from "./nav-sections";
import { NavIcon } from "./NavIcon";
import { useUiShellStore } from "./ui-shell-store";
import { requestOpeningTour } from "../tour/opening-tour-model";

/** Left navigation: nine sections, collapsible to an icon rail. */
export function NavRail({
  onPointerEnter,
  onPointerLeave,
}: {
  onPointerEnter: () => void;
  onPointerLeave: () => void;
}) {
  const section = useUiShellStore((s) => s.section);
  const setSection = useUiShellStore((s) => s.setSection);
  const mode = useUiShellStore((s) => s.mode);
  const setMode = useUiShellStore((s) => s.setMode);
  const leftOpen = useUiShellStore((s) => s.leftOpen);
  const leftLocked = useUiShellStore((s) => s.leftLocked);
  const toggleLeft = useUiShellStore((s) => s.toggleLeft);
  const photoMode = useUiShellStore((s) => s.photoMode);
  const togglePhotoMode = useUiShellStore((s) => s.togglePhotoMode);

  return (
    <nav
      className={leftOpen ? "app-nav" : "app-nav collapsed"}
      aria-label="卷目导航"
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
    >
      <div className="nav-head">
        <span>卷目</span>
        <button
          type="button"
          className="nav-collapse"
          onClick={toggleLeft}
          aria-label={leftOpen ? "锁定或收起卷目" : "展开并锁定卷目"}
          aria-pressed={leftLocked}
          title={leftOpen ? "锁定或收起卷目" : "展开并锁定卷目"}
        >
          {leftOpen ? "‹" : "›"}
        </button>
      </div>
      <ul className="nav-list">
        {NAV_SECTIONS.map((entry) => (
          <li key={entry.id}>
            <button
              type="button"
              title={entry.hint}
              className={section === entry.id ? "nav-item active" : "nav-item"}
              onClick={() => {
                // Choosing another section leaves the plan reading, so 营造 does
                // not stay lit over a page whose layers were just put back.
                if (mode === "design" && entry.id !== "analysis") setMode("manage");
                setSection(entry.id);
              }}
            >
              <NavIcon name={entry.icon} />
              <span className="nav-label">
                <span className="nav-ordinal">{entry.ordinal}</span>{entry.label}
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="nav-foot">
        <p>观览之图 · 不改城中事</p>
        <div className="nav-foot-actions">
          <button type="button" onClick={requestOpeningTour} title="重播入城导览">重播导览</button>
          <button type="button" onClick={togglePhotoMode} aria-pressed={photoMode} title="隐藏界面，只看城郭（快捷键 P）">
            {photoMode ? "退出观景" : "观景模式"}
          </button>
        </div>
      </div>
    </nav>
  );
}
