// 17 §1.6 — resuming a project in progress.
//
// The client's screen stack lives in memory, so a browser reload lands on the year hub with a
// half-shot film still open in the engine. Before Session.project_status() the client could not
// see it at all: the player was stranded, and — worse — nothing stopped them accepting a second
// role on top of the first.
//
// The resume point is derived from the counts rather than stored, so these pin the derivation.
// The fixture is a verbatim capture from a running Session (seed 11, mid-shoot).
import { describe, expect, it } from "vitest";

import { resumeVm } from "./viewmodel";

/** Session.project_status(), captured mid-shoot: prep done, one of three scenes played. */
const MID_SHOOT = {
  genre: "western",
  billing: "supporting",
  is_series: false,
  prep_chosen: true,
  scenes_played: 1,
  scenes_total: 3,
  scenes_per_pass: 3,
};

describe("17 §1.6 — where a reload puts the player back", () => {
  it("reports no project when the engine says there is none", () => {
    // project_status() returns None, which crosses JSON as null. Both it and an empty dict have to
    // read as "nothing in progress", never as a project with blank fields.
    for (const nothing of [null, undefined, {}]) {
      expect(resumeVm(nothing).active).toBe(false);
    }
  });

  it("reopens a project that hasn't chosen prep at the top of the chain", () => {
    const vm = resumeVm({ ...MID_SHOOT, prep_chosen: false, scenes_played: 0 });
    expect(vm.screenId).toBe("project/prep");
  });

  it("reopens a part-shot film at the NEXT scene, not the last one played", () => {
    // One scene played means scene index 1 is the one waiting. Off by one here replays a scene the
    // player already committed, which play_scene() would happily accept as a fourth.
    const vm = resumeVm(MID_SHOOT);
    expect(vm.screenId).toBe("project/scene");
    expect(vm.sceneIndex).toBe(1);
  });

  it("reopens a fully shot film at the cut", () => {
    const vm = resumeVm({ ...MID_SHOOT, scenes_played: 3 });
    expect(vm.screenId).toBe("project/rating");
  });

  it("never points past the last brief, whatever the counts say", () => {
    // Defensive: a scenes_played beyond the total must not index a brief that isn't there.
    const vm = resumeVm({ ...MID_SHOOT, scenes_played: 9, scenes_total: 3 });
    expect(vm.sceneIndex).toBeLessThan(3);
  });

  it("indexes a season's scene WITHIN its pass, not across the project", () => {
    // §5.18 — a season plays scene_names() twice, and scene_brief() is indexed within a pass. The
    // fifth played scene is brief 1 of the finale, NOT brief 4, which does not exist and raises.
    const vm = resumeVm({
      ...MID_SHOOT,
      is_series: true,
      scenes_played: 4,
      scenes_total: 6,
      scenes_per_pass: 3,
    });
    expect(vm.isSeries).toBe(true);
    expect(vm.screenId).toBe("project/scene");
    expect(vm.sceneIndex).toBe(1);
    expect(vm.sceneIndex).toBeLessThan(vm.scenesPerPass);
  });

  it("is total against a dict missing every field but one", () => {
    const vm = resumeVm({ genre: "drama" });
    expect(vm.active).toBe(true);
    expect(vm.genre).toBe("drama");
    expect(vm.billing).toBeTruthy();
    expect(vm.screenId).toBe("project/prep");
  });
});
