# Data model

## Project aggregate

A project contains an identifier, name and timestamps; building dimensions and outline; editable items; zones; walls; settings; planning inputs; annotations; optional bulk layout groups; budget lines; and saved scenario data. The TypeScript definitions live in `src/lib/model/types.ts`.

## Main entities

| Entity | Purpose |
|---|---|
| Building | Outline and clear height used by drawing and calculations. |
| Item | A catalogue object such as rack, station, gate, truck, wall opening or route, with geometry and optional operational properties. |
| Rack specification | Bays, levels, pallet count, faces and load geometry used to derive storage positions. |
| Zone | Polygon with an operational kind, such as storage, picking, receiving, dispatch, circulation or office. |
| Wall | Segment with thickness, height and display properties. |
| Planning inputs | Demand, storage, labour, process-time, dock and finance assumptions. |
| Annotation | Labels and shapes used to explain a plan; they do not represent equipment capacity. |
| Scenario | A named set of operating assumptions associated with a layout for comparison. |
| Budget line | One-off or annual user-entered cost. |

## Persistence

`src/lib/io/storage.ts` serialises projects and versions to browser `localStorage`. The storage keys use the `wplan` prefix. There is no central database, sync or recovery service. Export project files regularly if their contents need to be retained or shared.

## Demo dataset

`src/lib/model/demo.ts` creates the synthetic “Northgate demo warehouse”. The code comments explicitly identify dimensions, volume and price as invented. It is generated in source and contains no customer records.

## Data handling

The app does not require credentials or network services. Project exports can contain the user's drawings, values and scenario names, so users should inspect a file before sharing it. Browser storage may be cleared by browser settings.
