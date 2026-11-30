/*
 * Shark Vacuum Card — a Lovelace card for robots bridged by shark2mqtt.
 *
 *   type: custom:shark-vacuum-card
 *   entity: vacuum.sharkira
 *   # optional:
 *   title: Sharkira                 # defaults to the vacuum's name
 *   map_height: 420px               # caps the map's height (it scales, never crops)
 *   default_tab: all                # all | rooms
 *   room_icons: { Snug: mdi:sofa }  # override the guessed room icons
 *   entities: { map: camera.x, ... } # override any entity the card finds itself
 *
 * Related entities are found through the vacuum's device, so the card
 * normally needs nothing but `entity`.
 */

const CARD_VERSION = "0.1.9";

// What the card looks for, by domain and the entity-ID suffixes shark2mqtt
// uses (newest first; older installs may have the name-derived IDs).
const ENTITY_KEYS = {
  map: [["camera", ["map"]], ["image", ["floor_plan"]]],
  battery: [["sensor", ["battery"]]],
  phase: [["sensor", ["cleaning_phase"]]],
  error: [["sensor", ["error_status", "error_text"]]],
  status_code: [["sensor", ["status_code", "warning", "warning_text"]]],
  dock_error: [["sensor", ["dock_error", "dock_error_code"]]],
  clean_mode: [["select", ["clean_mode"]]],
  suction: [["select", ["suction_power_level", "suction"]]],
  water_flow: [["select", ["water_flow_level", "water_flow"]]],
  clean_all: [["button", ["clean_all_areas"]]],
  next_clean: [["sensor", ["next_scheduled_clean"]]],
  pad_dry_finishes: [["sensor", ["pad_dry_finishes"]]],
  last_clean: [["sensor", ["last_clean_start"]]],
  last_clean_minutes: [["sensor", ["last_clean_minutes"]]],
  last_clean_result: [["sensor", ["last_clean_result"]]],
  schedule: [["sensor", ["schedule", "schedule_summary"]]],
  clean_tank: [["sensor", ["clean_water_tank", "clean_tank_status"]]],
  dirty_tank: [["sensor", ["dirty_water_tank", "dirty_tank_status"]]],
  mop_pad: [["sensor", ["mop_pad"]]],
  robot_tank: [["sensor", ["robot_water_tank"]]],
  battery_health: [["sensor", ["battery_health"]]],
  wifi: [["sensor", ["wifi_signal", "rssi"]]],
  total_cleans: [["sensor", ["total_cleans"]]],
  total_time: [["sensor", ["total_cleaning_time", "total_clean_minutes"]]],
  total_area: [["sensor", ["total_area_cleaned", "total_clean_area_sqft"]]],
  emptying: [["binary_sensor", ["emptying_bin"]]],
  stain_led: [["switch", ["stain_led"]]],
  stain_uv: [["switch", ["stain_uv"]]],
  under_glow: [["switch", ["under_glow_lights", "under_glow"]]],
  button_sounds: [["switch", ["button_sounds"]]],
  recharge_resume: [["switch", ["recharge_and_resume", "recharge_resume"]]],
  evacuate_resume: [["switch", ["evacuate_and_resume", "evacuate_resume"]]],
  pad_wash: [["select", ["pad_wash_frequency"]]],
  pad_dry: [["select", ["pad_dry_duration"]]],
  dnd: [["sensor", ["do_not_disturb"]]],
};

const SETTINGS_SECTIONS = [
  ["Robot", ["stain_led", "stain_uv", "under_glow", "button_sounds"]],
  ["Cleaning", ["recharge_resume", "evacuate_resume"]],
  ["Dock", ["pad_wash", "pad_dry", "pad_dry_finishes", "dnd"]],
  ["Status", ["clean_tank", "dirty_tank", "mop_pad", "robot_tank", "battery_health",
              "error", "dock_error", "status_code", "wifi"]],
  ["Last clean", ["last_clean", "last_clean_minutes", "last_clean_result"]],
  ["Schedule", ["schedule", "next_clean"]],
  ["Lifetime", ["total_cleans", "total_time", "total_area"]],
];

const CLEAN_MODES = {
  "Vacuum": { icons: ["mdi:broom"], clean_type: "dry" },
  "Mop": { icons: ["mdi:water"], clean_type: "wet" },
  "Vacuum + Mop": { icons: ["mdi:broom", "mdi:arrow-right-thin", "mdi:water"], clean_type: "deep" },
  // Older shark2mqtt option names
  "Dry": { icons: ["mdi:broom"], clean_type: "dry" },
  "Wet": { icons: ["mdi:water"], clean_type: "wet" },
  "Normal": { icons: ["mdi:broom"], clean_type: "dry" },
  "Matrix": { icons: ["mdi:grid"], clean_type: "dry" },
};

const ROOM_ICONS = [
  [/kitchen|galley/i, "mdi:silverware-fork-knife"],
  [/living|lounge|snug|family/i, "mdi:sofa"],
  [/dining/i, "mdi:table-chair"],
  [/hall|corridor|landing|entr/i, "mdi:shoe-print"],
  [/bed|nursery|guest/i, "mdi:bed"],
  [/bath|shower|toilet|wc|en.?suite/i, "mdi:shower"],
  [/office|study|den/i, "mdi:desk"],
  [/utility|laundry/i, "mdi:washing-machine"],
  [/play|kids/i, "mdi:toy-brick"],
  [/conserv|sun/i, "mdi:sofa-outline"],
];

// Colours follow the map: purple while vacuuming, teal while mopping.
const ACCENTS = { vacuum: "#7a1ff0", mop: "#0f86b0" };

const STATE_TEXT = {
  docked: "Docked", cleaning: "Cleaning", returning: "Returning to dock",
  paused: "Paused", idle: "Idle", error: "Error", unavailable: "Unavailable",
};

function escapeHtml(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

function batteryIconFor(level, charging) {
  // mdi: battery-outline, battery-10 … battery-90, battery (full);
  // battery-charging-outline, battery-charging-10 … -90, battery-charging-100
  if (level === null) return "mdi:battery-unknown";
  const base = charging ? "mdi:battery-charging" : "mdi:battery";
  if (level <= 0) return `${base}-outline`;
  if (level >= 100) return charging ? `${base}-100` : base;
  return `${base}-${level}`;
}

function relativeTime(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const mins = Math.round((t - Date.now()) / 60000);
  if (mins < -1) return null;
  if (mins < 1) return "now";
  if (mins < 60) return `in ${mins} min`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `in ${hours} h`;
  const days = Math.round(hours / 24);
  return `in ${days} day${days === 1 ? "" : "s"}`;
}

function pastTime(iso) {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return null;
  const mins = Math.round((Date.now() - t) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return `${days} day${days === 1 ? "" : "s"} ago`;
}

class SharkVacuumCard extends HTMLElement {
  static getStubConfig(hass) {
    const vac = Object.keys(hass.states).find((e) => e.startsWith("vacuum."));
    return { entity: vac || "vacuum.shark" };
  }

  static getConfigElement() {
    return null; // YAML only for now
  }

  setConfig(config) {
    if (!config || !config.entity || !config.entity.startsWith("vacuum.")) {
      throw new Error("Set `entity` to your shark2mqtt vacuum, e.g. vacuum.sharkira");
    }
    this._config = { default_tab: "all", map_height: "420px", ...config };
    this._tab = this._config.default_tab === "rooms" ? "rooms" : "all";
    this._selected = new Set();
    this._view = "main"; // main | settings | clean_settings
    this._ids = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._ids) this._ids = this._findEntities();
    // Re-render only when something the card shows has changed.
    const watched = [this._config.entity, ...Object.values(this._ids)];
    const sig = watched.map((id) => {
      const s = hass.states[id];
      return s ? `${s.state}|${s.last_updated}|${s.attributes.entity_picture || ""}` : "-";
    }).join(";");
    if (sig !== this._sig) {
      this._sig = sig;
      this._render();
    }
  }

  getCardSize() {
    return 9;
  }

  // ---- entities --------------------------------------------------------

  _findEntities() {
    const hass = this._hass;
    const vac = this._config.entity;
    const prefix = vac.split(".")[1];
    const deviceId = hass.entities?.[vac]?.device_id;
    const sameDevice = deviceId
      ? Object.values(hass.entities).filter((e) => e.device_id === deviceId).map((e) => e.entity_id)
      : [];
    const found = {};
    for (const [key, options] of Object.entries(ENTITY_KEYS)) {
      const override = this._config.entities?.[key];
      if (override) { found[key] = override; continue; }
      outer: for (const [domain, suffixes] of options) {
        for (const suffix of suffixes) {
          const byPrefix = `${domain}.${prefix}_${suffix}`;
          if (hass.states[byPrefix]) { found[key] = byPrefix; break outer; }
          const byDevice = sameDevice.find((id) => id.startsWith(`${domain}.`) && id.endsWith(`_${suffix}`));
          if (byDevice) { found[key] = byDevice; break outer; }
        }
      }
    }
    return found;
  }

  _st(key) {
    const id = this._ids?.[key];
    return id ? this._hass.states[id] : undefined;
  }

  _ok(key) {
    const s = this._st(key);
    return s && s.state !== "unavailable" && s.state !== "unknown";
  }

  // ---- actions ---------------------------------------------------------

  _call(domain, service, data) {
    return this._hass.callService(domain, service, data);
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId }, bubbles: true, composed: true,
    }));
  }

  _vacState() {
    return this._hass.states[this._config.entity]?.state || "unavailable";
  }

  _cleanMode() {
    const s = this._st("clean_mode");
    return s ? s.state : "Vacuum";
  }

  _startClean() {
    const vac = this._config.entity;
    if (this._tab === "rooms") {
      if (!this._selected.size) return;
      const cleanType = (CLEAN_MODES[this._cleanMode()] || CLEAN_MODES.Vacuum).clean_type;
      this._call("vacuum", "send_command", {
        entity_id: vac,
        command: "clean_rooms",
        params: { rooms: [...this._selected], clean_type: cleanType },
      });
      this._selected.clear();
    } else if (this._ids.clean_all) {
      // follows the Clean Mode select (Vacuum / Mop / Vacuum + Mop)
      this._call("button", "press", { entity_id: this._ids.clean_all });
    } else {
      this._call("vacuum", "start", { entity_id: vac });
    }
    this._render();
  }

  _onClick(ev) {
    const el = ev.target.closest("[data-action]");
    if (!el) return;
    const { action, value } = el.dataset;
    const vac = this._config.entity;
    switch (action) {
      case "start": this._startClean(); break;
      case "pause": this._call("vacuum", "pause", { entity_id: vac }); break;
      case "resume": this._call("vacuum", "start", { entity_id: vac }); break;
      case "stop": this._call("vacuum", "stop", { entity_id: vac }); break;
      case "dock": this._call("vacuum", "return_to_base", { entity_id: vac }); break;
      case "locate": this._call("vacuum", "locate", { entity_id: vac }); break;
      case "tab": this._tab = value; this._render(); break;
      case "room":
        if (this._selected.has(value)) this._selected.delete(value); else this._selected.add(value);
        this._render();
        break;
      case "view": this._view = value; this._render(); break;
      case "select": {
        const [key, option] = value.split("|");
        this._call("select", "select_option", { entity_id: this._ids[key], option });
        break;
      }
      case "toggle":
        this._call("switch", "toggle", { entity_id: this._ids[value] });
        break;
      case "more-info": this._moreInfo(value); break;
      default: break;
    }
  }

  // ---- rendering -------------------------------------------------------

  _render() {
    if (!this.shadowRoot || !this._config) return;
    if (!this._hass) {
      this.shadowRoot.innerHTML = `<ha-card><div class="pad">Loading…</div></ha-card>`;
      return;
    }
    const vac = this._hass.states[this._config.entity];
    if (!vac) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div class="pad warn">
        Entity ${escapeHtml(this._config.entity)} not found.</div></ha-card>`;
      return;
    }
    const phase = this._st("phase")?.state || "";
    const accent = ["Mopping", "UV stain check", "Washing mop pad", "Preparing to mop", "Drying mop pad"].includes(phase) ? ACCENTS.mop : ACCENTS.vacuum;
    let body;
    if (this._view === "settings") body = this._settingsView();
    else if (this._view === "clean_settings") body = this._cleanSettingsView();
    else body = this._mainView(vac);
    this.shadowRoot.innerHTML = `<style>${STYLES}</style>
      <ha-card style="--shark-accent:${this._config.accent || accent}"><div class="card">${body}</div></ha-card>`;
    this.shadowRoot.querySelector("ha-card").addEventListener("click", (e) => this._onClick(e));
    this.shadowRoot.querySelector("ha-card").addEventListener("change", (e) => {
      const key = e.target?.dataset?.select;
      if (key) this._call("select", "select_option", { entity_id: this._ids[key], option: e.target.value });
    });
  }

  _header(vac, back) {
    const name = this._config.title || vac.attributes.friendly_name || "Shark";
    const left = back
      ? `<button class="icon-btn" data-action="view" data-value="main" title="Back"><ha-icon icon="mdi:chevron-left"></ha-icon></button>`
      : `<button class="icon-btn" data-action="locate" title="Find robot"><ha-icon icon="mdi:map-marker-radius-outline"></ha-icon></button>`;
    const right = back
      ? `<span class="icon-btn spacer"></span>`
      : `<button class="icon-btn" data-action="view" data-value="settings" title="Settings"><ha-icon icon="mdi:cog-outline"></ha-icon></button>`;
    return `<div class="header">${left}
      <div class="title"><div class="name">${escapeHtml(name)}</div>
      <div class="status">${escapeHtml(this._statusText(vac))}</div></div>${right}</div>`;
  }

  _statusText(vac) {
    const state = vac.state;
    const err = this._st("error")?.state;
    if (state === "error" && err && err !== "No error") return err;
    const phase = this._st("phase")?.state;
    const rooms = vac.attributes.cleaning_rooms;
    const where = Array.isArray(rooms) && rooms.length ? ` · ${rooms.join(", ")}` : "";
    if (state === "cleaning" && phase && !["Docked", "Idle", "Cleaning"].includes(phase)) return `${phase}${where}`;
    if (state === "cleaning") return `Cleaning${where}`;
    if (["Washing mop pad", "Preparing to mop", "Emptying bin"].includes(phase)) return phase;
    if (phase === "Drying mop pad") {
      const end = new Date(this._st("pad_dry_finishes")?.state);
      return isNaN(end) ? phase
        : `${phase} · until ${end.toLocaleTimeString(this._hass?.locale?.language, { hour: "2-digit", minute: "2-digit" })}`;
    }
    if (state === "docked") {
      if (this._st("emptying")?.state === "on") return "Emptying bin";
      const charging = vac.attributes.is_charging;
      const battery = Number(this._st("battery")?.state ?? vac.attributes.battery_level);
      if (charging && battery < 100) return "Charging";
      return battery >= 100 ? "Docked · fully charged" : "Docked";
    }
    return STATE_TEXT[state] || state;
  }

  _stats(vac) {
    const battery = this._st("battery")?.state ?? vac.attributes.battery_level;
    const charging = vac.attributes.is_charging;
    const b = Number(battery);
    const level = Number.isFinite(b) ? Math.min(100, Math.max(0, Math.round(b / 10) * 10)) : null;
    const batteryIcon = batteryIconFor(level, charging);
    const items = [
      `<div class="stat" data-action="more-info" data-value="${this._ids.battery || this._config.entity}">
         <ha-icon icon="${batteryIcon}"></ha-icon><span>${level === null ? "–" : `${Math.round(b)} %`}</span></div>`,
    ];
    const next = this._st("next_clean");
    if (next) {
      const rel = relativeTime(next.state);
      if (rel) items.push(`<div class="stat" data-action="more-info" data-value="${this._ids.next_clean}">
        <ha-icon icon="mdi:calendar-clock"></ha-icon><span>${escapeHtml(rel)}</span></div>`);
    }
    const mode = this._cleanMode();
    const suction = this._st("suction")?.state;
    if (suction) items.push(`<div class="stat" data-action="view" data-value="clean_settings">
      <ha-icon icon="mdi:fan"></ha-icon><span>${escapeHtml(suction)}</span></div>`);
    const flow = this._st("water_flow");
    if (flow && mode !== "Vacuum" && this._ok("water_flow")) items.push(`<div class="stat" data-action="view" data-value="clean_settings">
      <ha-icon icon="mdi:water-percent"></ha-icon><span>${escapeHtml(flow.state)}</span></div>`);
    return `<div class="stats">${items.join("")}</div>`;
  }

  _alerts() {
    const out = [];
    const checks = [["error", "No error", "mdi:alert-circle"],
      ["dock_error", "No dock error", "mdi:home-alert"], ["clean_tank", "OK", "mdi:water-off"],
      ["dirty_tank", "OK", "mdi:water-alert"]];
    for (const [key, ok, icon] of checks) {
      const s = this._st(key);
      if (!s || ["unknown", "unavailable", ok, "0"].includes(s.state)) continue;
      const label = key === "clean_tank" ? `Clean water tank: ${s.state}`
        : key === "dirty_tank" ? `Dirty water tank: ${s.state}`
        : key === "dock_error" ? `Dock: ${s.state}` : s.state;
      out.push(`<div class="alert" data-action="more-info" data-value="${this._ids[key]}">
        <ha-icon icon="${icon}"></ha-icon><span>${escapeHtml(label)}</span></div>`);
    }
    return out.length ? `<div class="alerts">${out.join("")}</div>` : "";
  }

  _map() {
    const s = this._st("map");
    if (!s || !s.attributes.entity_picture) {
      return `<div class="map empty"><ha-icon icon="mdi:map-outline"></ha-icon>
        <span>No map yet — it appears once shark2mqtt has read the robot's map.</span></div>`;
    }
    const src = `${s.attributes.entity_picture}${s.attributes.entity_picture.includes("?") ? "&" : "?"}v=${encodeURIComponent(s.last_updated)}`;
    return `<div class="map" data-action="more-info" data-value="${this._ids.map}">
      <img src="${escapeHtml(src)}" alt="Map" style="max-height:${escapeHtml(this._config.map_height)}"></div>`;
  }

  _modeButton() {
    const mode = this._cleanMode();
    const icons = (CLEAN_MODES[mode] || CLEAN_MODES.Vacuum).icons
      .map((i) => `<ha-icon icon="${i}"></ha-icon>`).join("");
    const suction = this._st("suction")?.state;
    const flow = mode !== "Vacuum" && this._ok("water_flow") ? this._st("water_flow")?.state : null;
    const detail = [suction && `Suction ${suction}`, flow && `Water ${flow}`].filter(Boolean).join(" · ");
    return `<button class="mode" data-action="view" data-value="clean_settings">
      <span class="mode-icons">${icons}</span>
      <span class="mode-text"><span class="mode-name">${escapeHtml(mode)}</span>
      ${detail ? `<span class="mode-detail">${escapeHtml(detail)}</span>` : ""}</span>
      <ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button>`;
  }

  _rooms(vac) {
    const rooms = vac.attributes.rooms || [];
    if (!rooms.length) return `<div class="hint">No rooms reported by the robot.</div>`;
    const icons = this._config.room_icons || {};
    return `<div class="rooms">${rooms.map((room) => {
      const icon = icons[room] || (ROOM_ICONS.find(([re]) => re.test(room)) || [null, "mdi:floor-plan"])[1];
      const sel = this._selected.has(room);
      return `<button class="room ${sel ? "sel" : ""}" data-action="room" data-value="${escapeHtml(room)}">
        <ha-icon icon="${icon}"></ha-icon><span>${escapeHtml(room)}</span>
        ${sel ? `<ha-icon class="tick" icon="mdi:check-circle"></ha-icon>` : ""}</button>`;
    }).join("")}</div>`;
  }

  _actions(vac) {
    const state = vac.state;
    let primary;
    if (state === "cleaning") {
      primary = `<button class="primary" data-action="pause"><ha-icon icon="mdi:pause"></ha-icon>Pause</button>`;
    } else if (state === "paused") {
      primary = `<button class="primary" data-action="resume"><ha-icon icon="mdi:play"></ha-icon>Resume</button>`;
    } else if (this._tab === "rooms") {
      const n = this._selected.size;
      primary = `<button class="primary" data-action="start" ${n ? "" : "disabled"}>
        <ha-icon icon="mdi:play"></ha-icon>${n ? `Clean ${n} room${n === 1 ? "" : "s"}` : "Select rooms"}</button>`;
    } else {
      primary = `<button class="primary" data-action="start"><ha-icon icon="mdi:play"></ha-icon>Clean All</button>`;
    }
    const secondary = state === "paused"
      ? `<button class="secondary" data-action="stop"><ha-icon icon="mdi:stop"></ha-icon>Stop</button>`
      : `<button class="secondary" data-action="dock" ${state === "docked" ? "disabled" : ""}>
          <ha-icon icon="mdi:home-import-outline"></ha-icon>Dock</button>`;
    return `<div class="actions">${primary}${secondary}</div>`;
  }

  _mainView(vac) {
    const busy = ["cleaning", "paused", "returning"].includes(vac.state);
    return `${this._header(vac)}${this._stats(vac)}${this._alerts()}${this._map()}
      ${busy ? "" : `${this._modeButton()}
      <div class="tabs">
        <button class="${this._tab === "rooms" ? "on" : ""}" data-action="tab" data-value="rooms">Rooms</button>
        <button class="${this._tab === "all" ? "on" : ""}" data-action="tab" data-value="all">All</button>
      </div>${this._tab === "rooms" ? this._rooms(vac) : ""}`}
      ${this._actions(vac)}`;
  }

  _segmented(key, label) {
    const s = this._st(key);
    if (!s) return "";
    const available = this._ok(key);
    const options = s.attributes.options || [];
    return `<div class="setting"><div class="setting-label">${escapeHtml(label)}</div>
      ${available ? `<div class="segmented">${options.map((o) => `<button class="${o === s.state ? "on" : ""}"
        data-action="select" data-value="${escapeHtml(key)}|${escapeHtml(o)}">${escapeHtml(o)}</button>`).join("")}</div>`
        : `<div class="hint">Only used when the clean mode mops.</div>`}</div>`;
  }

  _cleanSettingsView() {
    const vac = this._hass.states[this._config.entity];
    return `${this._header(vac, true)}<div class="sheet">
      <div class="sheet-title">Cleaning settings</div>
      ${this._segmented("clean_mode", "Clean mode")}
      ${this._segmented("suction", "Suction power level")}
      ${this._segmented("water_flow", "Water flow level")}
      <div class="hint">Used by Clean All and room cleans started from this card.</div></div>`;
  }

  _row(key) {
    const id = this._ids[key];
    const s = this._st(key);
    if (!s) return "";
    const name = (s.attributes.friendly_name || id)
      .replace(new RegExp(`^${(this._hass.states[this._config.entity].attributes.friendly_name || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i"), "");
    const icon = s.attributes.icon || "mdi:information-outline";
    if (id.startsWith("switch.")) {
      const on = s.state === "on";
      return `<div class="row"><ha-icon icon="${icon}"></ha-icon><span class="row-name" data-action="more-info" data-value="${id}">${escapeHtml(name)}</span>
        <button class="toggle ${on ? "on" : ""}" data-action="toggle" data-value="${key}" ${this._ok(key) ? "" : "disabled"}
          aria-label="${escapeHtml(name)}"><span></span></button></div>`;
    }
    if (id.startsWith("select.")) {
      const opts = (s.attributes.options || []).map((o) =>
        `<option value="${escapeHtml(o)}" ${o === s.state ? "selected" : ""}>${escapeHtml(o)}</option>`).join("");
      return `<div class="row"><ha-icon icon="${icon}"></ha-icon><span class="row-name" data-action="more-info" data-value="${id}">${escapeHtml(name)}</span>
        <select class="row-select" data-select="${key}" ${this._ok(key) ? "" : "disabled"} aria-label="${escapeHtml(name)}">${opts}</select></div>`;
    }
    let value = s.state;
    if (s.attributes.device_class === "timestamp") value = relativeTime(s.state) || pastTime(s.state) || s.state;
    else if (s.attributes.unit_of_measurement) {
      const n = Number(s.state);
      value = `${Number.isFinite(n) ? Math.round(n * 10) / 10 : s.state} ${s.attributes.unit_of_measurement}`;
    }
    return `<div class="row" data-action="more-info" data-value="${id}"><ha-icon icon="${icon}"></ha-icon>
      <span class="row-name">${escapeHtml(name)}</span><span class="row-value">${escapeHtml(value)}</span></div>`;
  }

  _settingsView() {
    const vac = this._hass.states[this._config.entity];
    const sections = SETTINGS_SECTIONS.map(([title, keys]) => {
      const rows = keys.map((k) => this._row(k)).filter(Boolean).join("");
      return rows ? `<div class="section"><div class="section-title">${title}</div>${rows}</div>` : "";
    }).join("");
    return `${this._header(vac, true)}<div class="sheet">${sections ||
      `<div class="hint">No settings found for this robot.</div>`}</div>`;
  }
}

const STYLES = `
  :host { --shark-radius: 16px; }
  ha-card { overflow: hidden; }
  /* layout lives on our own container: HA's ha-card styles would override it */
  .card { padding: 16px; display: flex; flex-direction: column; gap: 14px; }
  button { font: inherit; color: inherit; cursor: pointer; border: none; background: none; }
  button:disabled { cursor: default; opacity: .45; }
  .pad { padding: 8px; } .warn { color: var(--error-color, #db4437); }
  .header { display: flex; align-items: center; gap: 8px; }
  .title { flex: 1; text-align: center; min-width: 0; }
  .name { font-size: 1.25rem; font-weight: 600; }
  .status { color: var(--secondary-text-color); margin-top: 2px; }
  .icon-btn { width: 40px; height: 40px; border-radius: 50%; display: grid; place-items: center;
    color: var(--secondary-text-color); }
  .icon-btn:hover { background: var(--secondary-background-color); }
  .icon-btn.spacer { visibility: hidden; }
  .stats { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px 20px; }
  .stat { display: flex; align-items: center; gap: 6px; font-weight: 500; cursor: pointer; }
  .stat ha-icon { color: var(--shark-accent); --mdc-icon-size: 22px; }
  .alerts { display: flex; flex-direction: column; gap: 6px; }
  .alert { display: flex; align-items: center; gap: 8px; padding: 8px 12px; border-radius: 12px; cursor: pointer;
    background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent); }
  .alert ha-icon { color: var(--warning-color, #ffa600); --mdc-icon-size: 20px; }
  .map { border-radius: var(--shark-radius); background: #fafafc; display: flex; justify-content: center;
    overflow: hidden; cursor: pointer; box-shadow: inset 0 0 0 1px var(--divider-color, #e0e0e0); }
  .map img { width: 100%; height: auto; object-fit: contain; display: block; }
  .map.empty { flex-direction: column; align-items: center; gap: 8px; padding: 32px 16px; text-align: center;
    color: var(--secondary-text-color); cursor: default; }
  .mode { width: 100%; display: flex; align-items: center; gap: 12px; padding: 12px 14px; border-radius: var(--shark-radius);
    background: var(--secondary-background-color); text-align: left; }
  .mode-icons { display: flex; align-items: center; color: var(--shark-accent); }
  .mode-icons ha-icon { --mdc-icon-size: 22px; }
  .mode-text { flex: 1; display: flex; flex-direction: column; }
  .mode-name { font-weight: 600; }
  .mode-detail { color: var(--secondary-text-color); font-size: .9em; }
  .chev { color: var(--secondary-text-color); }
  .tabs, .segmented { display: flex; padding: 4px; gap: 4px; border-radius: 14px; background: var(--secondary-background-color); }
  .tabs button, .segmented button { flex: 1; padding: 9px 6px; border-radius: 10px; color: var(--secondary-text-color); }
  .tabs button.on, .segmented button.on { background: var(--card-background-color, #fff); color: var(--primary-text-color);
    font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,.15); }
  .rooms { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
  .room { position: relative; display: flex; align-items: center; gap: 8px; padding: 12px; border-radius: 14px;
    background: var(--secondary-background-color); text-align: left; }
  .room ha-icon { color: var(--secondary-text-color); --mdc-icon-size: 20px; }
  .room.sel { background: color-mix(in srgb, var(--shark-accent) 16%, transparent);
    box-shadow: inset 0 0 0 2px var(--shark-accent); }
  .room.sel ha-icon { color: var(--shark-accent); }
  .room .tick { margin-left: auto; }
  .actions { display: flex; gap: 10px; margin-top: 2px; }
  .primary, .secondary { flex: 1; display: flex; align-items: center; justify-content: center; gap: 8px;
    padding: 14px; border-radius: var(--shark-radius); font-weight: 600; font-size: 1.05rem; }
  .primary { background: var(--shark-accent); color: #fff; }
  .secondary { background: var(--secondary-background-color); }
  .sheet { display: flex; flex-direction: column; gap: 14px; }
  .sheet-title, .section-title { font-weight: 600; color: var(--secondary-text-color); text-transform: uppercase;
    font-size: .8rem; letter-spacing: .04em; }
  .setting { display: flex; flex-direction: column; gap: 6px; }
  .setting-label { font-weight: 500; }
  .section { display: flex; flex-direction: column; }
  .row { display: flex; align-items: center; gap: 12px; padding: 10px 2px; cursor: pointer;
    border-bottom: 1px solid var(--divider-color, #eee); }
  .row:last-child { border-bottom: none; }
  .row ha-icon { color: var(--shark-accent); --mdc-icon-size: 20px; }
  .row-name { flex: 1; }
  .row-value { color: var(--secondary-text-color); text-align: right; }
  .row-select { font: inherit; color: var(--primary-text-color); background: var(--secondary-background-color, #f2f2f5);
    border: none; border-radius: 8px; padding: 6px 8px; cursor: pointer; }
  .toggle { width: 44px; height: 26px; border-radius: 13px; background: var(--disabled-color, #bdbdbd);
    position: relative; transition: background .2s; flex: none; }
  .toggle span { position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 50%;
    background: #fff; transition: left .2s; box-shadow: 0 1px 2px rgba(0,0,0,.3); }
  .toggle.on { background: var(--shark-accent); }
  .toggle.on span { left: 21px; }
  .hint { color: var(--secondary-text-color); font-size: .9em; text-align: center; }
`;

customElements.define("shark-vacuum-card", SharkVacuumCard);
window.customCards = window.customCards || [];
window.customCards.push({
  type: "shark-vacuum-card",
  name: "Shark Vacuum Card",
  description: "Map, rooms, clean modes and settings for Shark robots bridged by shark2mqtt.",
  preview: false,
});
console.info(`%c SHARK-VACUUM-CARD %c ${CARD_VERSION} `,
  "color:#fff;background:#7a1ff0;font-weight:700", "color:#7a1ff0;background:#fff");
