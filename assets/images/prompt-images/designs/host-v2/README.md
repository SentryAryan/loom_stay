# Host dashboard v2: design pass (ARY-156)

Mockups at 390 px wide, @2x PNG plus the self-contained HTML (exact values), light and dark. No app code.
Files are `<name>-light|dark.png|.html`.

| Name | Shows |
|---|---|
| host-stay-new | host/stay/new, full page: basics, place, guests and rooms, amenities, price, photos, save bar |
| host-stay-saving | Saving state (button locked) |
| host-stay-publishing | host/stay/[id] "Publishing…" (info banner, form dimmed) |
| host-stay-needs-changes | "Needs changes" with reasons that jump to the section, field errors |
| host-stay-paused | Paused, Resume |
| host-stay-live | Live, Pause and Blocked dates actions |
| host-stay-blocked-dates | Blocked dates: calendar, selection, list with remove |
| host-stay-blocked-conflict | Booked-night conflict message and empty list |
| host-stays-status | Stays tab: Live / Publishing / Needs changes / Paused chips, Add stay |
| host-stays-empty | "Add your first stay" empty state |
| host-bookings-overview | Overview strip: upcoming, nights this month, amount this month |
| stay-new-chip | "New" chip on Home card, search row, details title (rating hidden when 0 reviews) |

Photos and the map are marked placeholders (token gradients). Status chips, banners, fields, chips, steppers, switch reuse existing tokens.

## Proposed new tokens (not in global.css yet)
- `on-warning-container`: light `#92400e`, dark `#ffd798` (text on `warning-container`)
- `on-info-container`: light `#1e40af`, dark `#dfe5ff` (text on `info-container`)

Everything else maps to existing tokens (`secondary-container` for the New chip, `success/warning/info-container` for status, `surface-container-*`, `primary-container`, `error`).
Estimated values: 24 px chip height, 40 px mini buttons, 44 px calendar cells (copied from the booking calendar).
