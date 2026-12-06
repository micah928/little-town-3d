import { useMemo } from "react";
import { useTownStore } from "../../render/store/useTownStore";
import { venueDressingFor } from "../../world/venues/venue-plan-cache";
import { VENUE_PROFILES } from "../../world/venues/venue-profiles";
import { UI_TERMS } from "../labels/bianjing-labels";

const PROFILES = Object.values(VENUE_PROFILES);

const KIND_LABELS: Record<string, string> = {
  "market-street": "商业主街",
  "bridgehead-street": "桥头街",
  "connector-street": "连接街",
  "residential-lane": "宅前巷",
  "riverside-walk": "滨河步道",
  "dock-yard": "码头场院",
  "mansion-court": "宅邸庭院",
  "teahouse-front": "茶坊前场",
  "yamen-front": "官署前场",
  "school-court": "学堂庭院",
  "temple-court": "寺庙庭院",
  "public-park": "公共绿地",
};

/** Read-only view of the venue dressing plan for the current world. */
export function VenuePanel() {
  const world = useTownStore((s) => s.world);
  const plan = useMemo(() => venueDressingFor(world), [world]);

  const byKind = new Map<string, number>();
  for (const venue of plan.venues) {
    byKind.set(venue.kind, (byKind.get(venue.kind) ?? 0) + 1);
  }
  const surfaces = new Map<string, number>();
  for (const patch of plan.patches) {
    surfaces.set(patch.preset, (surfaces.get(patch.preset) ?? 0) + 1);
  }
  const kinds = [...byKind.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const rows = [...surfaces.entries()].sort((a, b) => b[1] - a[1]);

  return (
    <section className="panel">
      <div className="panel-header">
        <h2 className="panel-title">园林景致</h2>
        <span className="panel-tag">{PROFILES.length} 个风格预设</span>
      </div>
      <p className="panel-note">
        铺装、植被、街具与灯位全部由 seed 派生；板不写导航图，居民照旧从上面走。
      </p>

      <div className="stat-grid four">
        <div>
          <b>{plan.stats.venues}</b>
          <span>场地</span>
        </div>
        <div>
          <b>{plan.stats.patches}</b>
          <span>铺装块</span>
        </div>
        <div>
          <b>{plan.stats.props}</b>
          <span>街具与植被</span>
        </div>
        <div>
          <b>{plan.stats.lights}</b>
          <span>灯位</span>
        </div>
      </div>

      <h3 className="panel-subtitle">场地分类</h3>
      <ul className="mini-list">
        {kinds.map(([kind, count]) => (
          <li key={kind}>
            <div>
              <span>{KIND_LABELS[kind] ?? kind}</span>
              <em>{PROFILES.find((p) => p.venueType === kind)?.surfacePreset ?? "--"}</em>
            </div>
            <b>{count}</b>
          </li>
        ))}
      </ul>

      <h3 className="panel-subtitle">铺装</h3>
      <ul className="mini-list">
        {rows.map(([preset, count]) => (
          <li key={preset}>
            <div>
              <span>{preset}</span>
            </div>
            <b>{count}</b>
          </li>
        ))}
      </ul>

      <h3 className="panel-subtitle">{UI_TERMS.decorDensity}</h3>
      <ul className="mini-list">
        {PROFILES.map((profile) => (
          <li key={profile.id}>
            <div>
              <span>{KIND_LABELS[profile.venueType] ?? profile.venueType}</span>
              <em>
                陈设 {profile.decorationDensity.toFixed(2)} · 花木 {profile.vegetationDensity.toFixed(2)}
              </em>
            </div>
            <b>{profile.lightingPreset === "none" ? "无灯" : profile.lightingPreset}</b>
          </li>
        ))}
      </ul>
    </section>
  );
}