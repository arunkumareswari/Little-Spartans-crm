# Module 5: Equipment (EQP-01..04)

Status: backend built 2026-12-02 (items, stock per centre, requests). Not built: stored-equipment photo audits (`equipment_audits`, EQP-04) and request photos, both need the media module.

## Model
- `equipment_items`: master list (name unique ignoring case, category, unit, ACTIVE/INACTIVE). Admin writes (`master:write`).
- `center_equipment`: counts per centre and item by condition: good, needs maintenance, damaged, missing, plus `last_verified_at`. Counts cannot go below zero (DB check).
- `equipment_requests`: coach, centre, item, type `NEW | ADDITIONAL | REPLACEMENT | DAMAGED | MISSING`, qty, approved qty, status `PENDING_REVIEW → APPROVED → FULFILLED`, or `REJECTED` / `CANCELLED`.

## Rules
| ID | Rule |
|---|---|
| E-01 | Only a coach raises a request, for a centre they have a live assignment at, and an ACTIVE item (`NOT_YOUR_CENTRE`, `ITEM_NOT_AVAILABLE`). |
| E-02 | Only a Super Coach reviews: approve (quantity may change) or reject (note required, `REASON_REQUIRED`). Only a pending request (`REQUEST_NOT_PENDING`, 409). |
| E-03 | Only an Admin fulfils an approved request (`REQUEST_NOT_APPROVED`). The approved quantity is added to good stock; for REPLACEMENT or DAMAGED it also leaves the damaged count, for MISSING the missing count (never below zero). Happens once. |
| E-04 | The coach who raised a pending request can cancel it. |
| E-05 | Admin and Super Coach set counts of an item at a centre with `{confirm, reason}`; old and new counts are audited. Setting `verified: true` stamps `last_verified_at`. |
| E-06 | A coach sees only their own requests and the stock of their centres; Admin and Super Coach see all; parents get 403. |

## API
`GET/POST /equipment-items`, `PATCH /equipment-items/:id` · `GET /equipment-stock?centerId` · `PUT /centers/:id/equipment/:itemId` · `GET/POST /equipment-requests`, `POST /equipment-requests/:id/review|fulfil|cancel`. Events: `EQUIPMENT_REQUESTED`, `EQUIPMENT_REVIEWED`, `EQUIPMENT_FULFILLED`.

Deviation from the LLD: the stock list is `/equipment-stock` (one call for all centres) instead of `/centers/:id/equipment`.

## Screens (2026-12-02)
- **Super Coach > Equipment**: inventory (set counts), requests (approve / reject).
- **Admin > Equipment**: Requests (fulfil approved), Inventory (set counts), Equipment List (add, edit, deactivate types).
- **Coach > Equipment**: centre stock (read only, with a quick "Request"), My Requests (cancel while pending), Request Equipment form.
- The old mock module `portals/common/EquipmentManagementModule.jsx` is no longer used by any portal.

## Added 2026-12-05 for the new screen
Stock rows keep `purchaseDate`, `remarks`, `imageUrl`. E-07: `DELETE /centers/:id/equipment/:itemId {confirm, reason}` takes an item off a centre (audited). `GET /equipment-stock/history` lists stock changes from the audit log (`equipment:master`). `common/EquipmentManagementModule` is mounted again for the Admin and uses the API.

## Added 2026-12-14: coach confirms the equipment check (E-08)
The coach screen has a "Confirm Equipment Check" button. It is not one of EQP-01..04, so it stays small: no new table.
`POST /centers/:id/equipment/check` (`equipment:check`, coach only). E-08: the centre must be one the coach has a live assignment at (`NOT_YOUR_CENTRE`) and must have equipment (`NOTHING_TO_CHECK`). Every item stocked there gets `last_verified_at` = now and `updated_by` = the coach; the counts do not change. One audit row `equipment_stock.check` per item, so each item's history shows "Equipment Check Confirmed". Admin and Super Coach keep setting counts with `verified: true` (E-05).
