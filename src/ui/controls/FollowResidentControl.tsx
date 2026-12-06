import { useSimulationStore } from "../../render/store/useSimulationStore";
import { useTownStore } from "../../render/store/useTownStore";
import { usePedestrianUiStore } from "../stores/pedestrian-ui-store";

/** Focus options that reproduce the overview preset's framing (camera at ~112,96,128). */
const CITY_VIEW = { distance: 180, height: 96, y: 0 };

export function FollowResidentControl() {
  const selectedId = useSimulationStore((s) => s.selectedResidentId);
  const rows = useSimulationStore((s) => s.rows);
  const followResidentId = usePedestrianUiStore((s) => s.followResidentId);
  const setFollowResident = usePedestrianUiStore((s) => s.setFollowResident);

  const selectedName = rows.find((row) => row.id === selectedId)?.name;
  const followedName = followResidentId
    ? rows.find((row) => row.id === followResidentId)?.name ?? followResidentId
    : null;

  const followSelected = (): void => {
    if (selectedId) setFollowResident(selectedId);
  };
  const stopFollowing = (): void => setFollowResident(null);
  const backToCity = (): void => {
    setFollowResident(null);
    const town = useTownStore.getState();
    town.setCameraPreset("A");
    town.focusOn({ x: 0, z: 0 }, CITY_VIEW);
  };

  return (
    <div className="panel">
      <h2 className="panel-title">镜头跟随</h2>
      <p className="panel-note">
        {followResidentId ? `跟随中：${followedName}` : "未跟随任何居民"}
        {selectedName ? ` · 当前选中：${selectedName}` : " · 未选中居民"}
      </p>
      <div className="action-stack">
        <button
          type="button"
          className={
            followResidentId !== null && followResidentId === selectedId ? "action-btn active" : "action-btn"
          }
          disabled={!selectedId}
          onClick={followSelected}
        >
          跟随该居民
        </button>
        <button
          type="button"
          className="action-btn"
          disabled={!followResidentId}
          onClick={stopFollowing}
        >
          取消跟随
        </button>
        <button type="button" className="action-btn" onClick={backToCity}>
          回到城市视角
        </button>
      </div>
    </div>
  );
}
