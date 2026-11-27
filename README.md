# Shark Vacuum Card

A Lovelace card for Shark robot vacuums bridged to Home Assistant by
[shark2mqtt](https://github.com/s1dave-web/shark2mqtt) (the s1dave-web fork,
installed with the [Shark2MQTT (s1dave) add-on](https://github.com/s1dave-web/shark2mqtt-addon)).

- Live map from the shark2mqtt camera/image entity, in the SharkClean app's
  vacuum and mop colours
- Battery, next scheduled clean, suction and water flow at a glance
- Clean all, or pick rooms and clean them with the chosen clean mode
  (Vacuum, Mop, Vacuum + Mop)
- Clean settings (mode, suction, water flow) and robot settings (stain
  detection lights, under glow, button sounds, recharge/evacuate & resume,
  pad wash frequency, pad dry duration), status, schedule and lifetime stats
- Find robot, and alerts for errors, dock errors and the dock's water tanks

<p>
  <img src="images/01_docked.png" width="260" alt="Docked">
  <img src="images/04_vacuuming.png" width="260" alt="Vacuuming">
  <img src="images/05_mopping.png" width="260" alt="Mopping">
</p>
<p>
  <img src="images/02_rooms_selected.png" width="260" alt="Picking rooms">
  <img src="images/03_clean_settings.png" width="260" alt="Clean settings">
  <img src="images/06_settings.png" width="260" alt="Robot settings">
</p>
<p><img src="images/07_docked_dark.png" width="260" alt="Dark theme"></p>

## Install

**HACS:** HACS → ⋮ → Custom repositories → add
`https://github.com/s1dave-web/shark-vacuum-card` as type **Dashboard**,
then install **Shark Vacuum Card** and reload the browser.

**Manually:** copy `shark-vacuum-card.js` to `/config/www/`, then add
`/local/shark-vacuum-card.js?v=0.1.6` as a JavaScript module under
Settings → Dashboards → ⋮ → Resources. Bump `?v=` when you update the file.

## Use

```yaml
type: custom:shark-vacuum-card
entity: vacuum.sharkira
# optional:
title: Sharkira                  # defaults to the vacuum's name
map_height: 420px                # caps the map's height (it scales, never crops)
default_tab: all                 # all | rooms
room_icons: { Snug: mdi:sofa }   # override the guessed room icons
entities: { map: camera.x }      # override any entity the card finds itself
```

The card finds the robot's other entities through its device, so it
normally needs nothing but `entity`. For the map, set the add-on's
**Map style** to `app` and **Map entity type** to `camera`.
