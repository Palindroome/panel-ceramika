import { demoPanel, type PanelTables } from "../fixtures/panel.ts";
import { today } from "./config.ts";
import type { Viewer } from "./types.ts";

/**
 * Everything one member may read from the panel. Every row is filtered by the viewer from the token.
 * To use the real database, replace this function with Supabase queries that run with the member's own
 * token, so row-level security applies too.
 */
export function readPanel(viewer: Viewer) {
  const all: PanelTables = demoPanel(today());
  const studio = <T extends { pracownia_id: string }>(rows: T[]) => rows.filter((r) => r.pracownia_id === viewer.studioId);
  const own = <T extends { pracownia_id: string; czlonek_id: string | null }>(rows: T[]) => studio(rows).filter((r) => r.czlonek_id === viewer.id);
  return {
    works: own(all.prace),
    firings: own(all.wypaly),
    payments: own(all.oplaty),
    signups: own(all.zapisy_warsztaty),
    prices: studio(all.cennik)[0],
    glazes: studio(all.szkliwa_cennik),
    workshops: studio(all.warsztaty),
  };
}
