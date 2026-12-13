import { describe, expect, it } from "vitest";
import { VIEWER_HTML, VIEWER_JS } from "../src/viewer.js";

class FakeElement {
  constructor(tag = "div") {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.attributes = {};
    this.textContent = "";
    this.className = "";
    this.hidden = false;
    this.checked = true;
    this.value = "";
    this.classList = { toggle() {} };
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  setAttribute(name, value) { this.attributes[name] = value; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  focus() {}
}

function mount(events) {
  const ids = [...VIEWER_HTML.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  const elements = new Map(ids.map((id) => [id, new FakeElement()]));
  const document = {
    hidden: false,
    getElementById: (id) => elements.get(id) ?? null,
    createElement: (tag) => new FakeElement(tag),
    addEventListener() {},
  };
  const sessionStorage = { getItem: () => "view-token", setItem() {}, removeItem() {} };
  const requests = [];
  const fetch = async (path, init) => {
    requests.push([init.method, path]);
    const body = path === "/events" ? { ok: true, events } : { ok: true, event: events.find((e) => path === "/events/" + encodeURIComponent(e.id)) };
    return { status: 200, ok: true, json: async () => body };
  };
  new Function("document", "sessionStorage", "fetch", "setInterval", "clearInterval", "confirm", VIEWER_JS)(
    document, sessionStorage, fetch, () => 1, () => {}, () => true,
  );
  return { $: (id) => elements.get(id), requests };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function open(view, index) {
  await settle();
  await view.$("list").children[index].children[0].listeners.click();
  await settle();
}

const workoutEvent = {
  id: "evt:2026-11-26T10:00:01.000Z:pc-workout-0123456789ab",
  received_at: "2026-11-26T10:00:01.000Z",
  event_type: "workout",
  date: "2026-11-25",
  idempotency_key: "pc-workout-0123456789ab",
  bytes: 240,
  body: {
    schema_version: "1.0",
    event_type: "workout",
    date: "2026-11-25",
    idempotency_key: "pc-workout-0123456789ab",
    workout: { type: "outdoor_run", duration_minutes: 31 },
    workout_text: "Workout finished\nOutdoor Run\n31 min",
  },
};

const dailyEvent = {
  id: "evt:2026-11-26T10:00:00.000Z:pc-2026-11-25-000000000001",
  received_at: "2026-11-26T10:00:00.000Z",
  event_type: "daily_export",
  date: "2026-11-25",
  idempotency_key: "pc-2026-11-25-000000000001",
  bytes: 120,
  body: { event_type: "daily_export", date: "2026-11-25", summary: { steps: 1001 }, summary_markdown: "# Day 1" },
};

const testEvent = {
  id: "evt:2026-11-26T09:59:59.000Z:pc-test-1",
  received_at: "2026-11-26T09:59:59.000Z",
  event_type: "test",
  date: null,
  idempotency_key: "pc-test-1",
  bytes: 21,
  body: { event_type: "test" },
};

describe("viewer", () => {
  it("has every element id the script looks up", () => {
    const ids = new Set([...VIEWER_HTML.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
    for (const [, id] of VIEWER_JS.matchAll(/\$\("([^"]+)"\)/g)) expect(ids).toContain(id);
  });

  it("lists a workout event and shows workout_text and the body", async () => {
    const view = mount([workoutEvent, dailyEvent, testEvent]);
    await settle();
    const rows = view.$("list").children.map((li) => li.children[0].children.map((c) => c.textContent));
    expect(rows).toHaveLength(3);
    expect(rows[0][1]).toBe("workout");
    expect(rows[0][3]).toContain("pc-workout-0123456789ab");

    await open(view, 0);
    expect(view.requests).toContainEqual(["GET", "/events/" + encodeURIComponent(workoutEvent.id)]);
    expect(view.$("detail").hidden).toBe(false);
    expect(view.$("text-label").textContent).toBe("workout_text");
    expect(view.$("markdown").textContent).toBe("Workout finished\nOutdoor Run\n31 min");
    expect(JSON.parse(view.$("json").textContent)).toEqual(workoutEvent.body);
  });

  it("still shows summary_markdown for a daily export", async () => {
    const view = mount([workoutEvent, dailyEvent, testEvent]);
    await open(view, 0);
    await open(view, 1);
    expect(view.$("text-label").textContent).toBe("summary_markdown");
    expect(view.$("markdown").textContent).toBe("# Day 1");
  });

  it("shows a placeholder for an event with neither text field", async () => {
    const view = mount([workoutEvent, dailyEvent, testEvent]);
    await open(view, 2);
    expect(view.$("text-label").textContent).toBe("summary_markdown");
    expect(view.$("markdown").textContent).toBe("(no summary_markdown)");
    expect(JSON.parse(view.$("json").textContent)).toEqual({ event_type: "test" });
  });
});
