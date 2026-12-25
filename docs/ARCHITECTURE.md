# Architecture

## Runtime shape

The product is a Next.js 15 application with a client-rendered workspace. There is no application backend, API route, database, authentication or remote persistence requirement.

```mermaid
flowchart TB
  Browser --> App[Next.js route and React app]
  App --> Zustand[Zustand stores]
  Zustand --> Project[Project model]
  Project --> Plan2D[React Konva plan]
  Project --> Scene3D[React Three Fiber scene]
  Project --> Geometry[Polygon geometry and checks]
  Project --> Engine[Planning engine]
  Engine --> Simulator[Seeded queue simulator]
  Zustand --> Storage[localStorage adapter]
  Project --> Exporters[JSON / XLSX / PDF]
```

## Main modules

- `src/components/`: application shell, panels, six product screens, 2D/3D views and shared controls.
- `src/store/`: project state, derived values and saved-library state.
- `src/lib/model/`: typed project entities, catalogue, factories, routes, groups, annotations and demo scenario.
- `src/lib/geometry/`: polygon operations and wall geometry.
- `src/lib/calc/`: space reports, rack geometry, inputs, plan calculations, checks and simulation.
- `src/lib/io/`: local persistence, file/report export and capture helpers.

## State and data flow

The project model is the editable source of truth. Zustand exposes it to the UI; derived calculations recompute space and operating outputs from the model and inputs. Saving writes serialised project data and indexes to browser `localStorage`. JSON project files support portability. XLSX and PDF exports are generated client-side.

## Technology

Next.js, React, TypeScript, Zustand, React Konva/Konva, React Three Fiber/Three.js, polygon-clipping, ExcelJS, pdf-lib, Vitest and Figtree Variable. Exact versions are recorded in `package-lock.json`.

## Security and privacy surface

The runtime has no account or server-side data store. User projects stay in the browser unless the user exports a file. The public demo is a synthetic model bundled with the app. Environment files and local data directories are ignored. Review dependencies and update them through the lockfile workflow.
