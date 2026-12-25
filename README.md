# Warehouse Design Tool

Plan a warehouse in 2D, inspect it in 3D, and test the operating plan behind the drawing.

Warehouse Design Tool is an independent browser application for early warehouse design and planning. It links a spatial layout to indicative capacity, staffing, throughput, operating cost and scenario comparisons. It is intended to help a team shape a first plan and find questions to investigate before detailed engineering.

> **Planning tool:** results depend on the layout and assumptions entered. They are not engineering designs, safety approvals, compliance checks or guaranteed operating outcomes. Confirm site conditions and local requirements with qualified professionals.

## Contents

- [What it does](#what-it-does)
- [Screenshots](#screenshots)
- [How the estimates work](#how-the-estimates-work)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Try the demo](#try-the-demo)
- [Tests](#tests)
- [Limitations](#limitations)
- [Documentation](#documentation)
- [Credits and licence](#credits-and-licence)

## What it does

- **Design:** draw a building, walls and operating zones; place and arrange storage and equipment; switch between a 2D plan and a 3D view.
- **Capacity:** derive pallet positions from rack bays, faces, levels and pallet count; compare positions with stock, growth and a peak day.
- **Workforce:** estimate direct and indirect full-time equivalents by process from daily volume, task time, paid hours, breaks, productivity and absence.
- **Simulate:** run a seeded, repeatable queue simulation for receiving, checks, putaway, replenishment, picking, packing, loading and returns.
- **Finance:** combine labour, rent, energy, trucks, consumables, entered costs and income to estimate annual costs, unit costs, break-even and payback.
- **Compare:** compare saved operating scenarios without redrawing the facility.

The app also includes layout checks, a searchable equipment library, undo and redo, saved versions, project JSON import/export, spreadsheet export and a PDF planning report. It works in the browser and stores projects in browser local storage. There is no application server, account system or database.

## Screenshots

Screenshots are not included yet. A real 2D view was visually checked during preparation, but the image could not be saved into the repository from the browser capture session. Capture the 2D Design and 3D Design views before presenting this as a finished portfolio. The in-app tour/video recording and print-at-scale paths are also not verified in this publication pass.

## How the estimates work

The same editable project model feeds the drawing, checks and planning screens. Key methods include:

- **Space:** polygon unions and intersections measure zones, blocked areas, overlaps, routes, footprints and clearances without counting shared area twice.
- **Rack capacity:** positions are calculated from each rack's bays, storage faces, levels and pallets per bay. Maximum levels are limited by clear height, load height and the entered sprinkler gap.
- **Stock and slots:** Little's law estimates stock from inbound flow and dwell time. Required positions apply planned growth, a peak factor and a target occupancy.
- **People:** each process workload is volume × minutes per unit. Paid hours are reduced by breaks, time on task and absence before converting workload to FTE.
- **Docks:** estimated door-hours are divided by the arrival window and target door use, then rounded up to whole doors.
- **Throughput:** a discrete-event, first-come-first-served queue model samples service times and reports waits, queues, utilisation, work left and order completion. Seeded runs are reproducible; multiple runs show a range.
- **Costs:** annual labour, rent, energy, trucks, write-off, packaging, entered costs and other costs are combined with entered income. Break-even is undefined when price does not cover variable cost per order.

Input cards label defaults as sourced values or assumptions. Editing a value marks it as the user's figure. Many task-time and productivity inputs are placeholders and should be replaced with measured site data. See [calculation methodology](docs/CALCULATION-METHODOLOGY.md) for formulas and caveats.

## Architecture

```mermaid
flowchart LR
  UI[Next.js and React screens] --> Store[Zustand project state]
  Store --> Model[Typed warehouse project model]
  Model --> Geo[Polygon geometry and space checks]
  Model --> Calc[Capacity, workforce and finance engine]
  Calc --> Sim[Seeded queue simulation]
  Model --> Views[Konva 2D and Three.js 3D]
  Store --> Local[Browser localStorage]
  Model --> Export[JSON, XLSX and PDF exports]
```

The application is a client-side Next.js 15 app. React and Zustand manage the user interface and project state; React Konva renders the plan; React Three Fiber and Three.js render the 3D scene. Pure TypeScript modules implement geometry, planning and simulation. ExcelJS and pdf-lib produce exports in the browser. No database or remote service is required at runtime.

## Run it locally

Requirements: Node.js 24 and npm.

```bash
git clone https://github.com/Madapathi-Rajashekar/warehouse-studio.git
cd warehouse-studio
npm ci
npm run dev
```

Open [http://localhost:3240](http://localhost:3240). The development server uses port 3240. To check a production build:

```bash
npm run typecheck
npm test
npm run build
npm start
```

No environment variables, API keys, database setup or network integrations are required by the app. Dependencies are installed from the checked-in lockfile.

## Try the demo

The app opens with **Northgate demo warehouse**, an invented distribution-centre scenario. Building dimensions, demand, equipment, staffing and costs are synthetic planning values. Change the assumptions or use **Compare** to explore alternatives. The demo is illustrative and does not describe a real site or company.

## Tests

Vitest covers geometry, capacity and planning calculations, bulk layouts, routes, saved-library behaviour, the demo model, scenario planning and simulator results. The simulator tests compare queue waits with the Erlang C result for M/M/c queues. The current suite has **103 passing tests across 11 files**.

The suite does not establish that every browser interaction, recording workflow, print scale, engineering rule or real-world operating result is correct.

## Limitations

- Estimates use user inputs and explicit defaults; site measurements and operational data can materially change results.
- Layout warnings are geometric checks and simple planning prompts, not jurisdiction-specific safety or building-code certification.
- Rack dimensions and level limits are planning geometry, not structural rack specifications.
- The queue simulator is a simplified model with configured process times and staffing. It does not model every warehouse dependency, shift rule, failure mode or stochastic distribution.
- Saved projects live in one browser profile's local storage. They do not sync across devices and can be removed with browser data.
- Video/tour recording and printing to scale have not been tested for this release.
- There is no authentication, collaboration service or central database.

## Documentation

- [Product requirements](docs/PRD.md)
- [Product discovery](docs/PRODUCT-DISCOVERY.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Data model](docs/DATA-MODEL.md)
- [Calculation methodology](docs/CALCULATION-METHODOLOGY.md)
- [Workforce planning](docs/WORKFORCE-PLANNING.md)
- [Throughput simulation](docs/THROUGHPUT-SIMULATION.md)
- [Business case](docs/BUSINESS-CASE.md)
- [Product metrics](docs/PRODUCT-METRICS.md)
- [Testing](docs/TESTING.md)
- [Roadmap](docs/ROADMAP.md)

## Credits and licence

Product-specific layout, sample figures and scenarios are invented for this project. The demo includes no customer or employer dataset. Selected public reference inputs and methods are attributed in [calculation methodology](docs/CALCULATION-METHODOLOGY.md). Third-party software remains subject to its own licence; see the dependency manifests and upstream project notices. The project is distributed under the MIT License.

See [third-party notices](THIRD-PARTY-NOTICES.md) for direct dependency licence families and the bundled Figtree font attribution.
