# Product requirements

## Summary

Warehouse Design Tool is a local-first browser application that connects a warehouse floor plan with early capacity, staffing, flow and cost estimates. It helps operations teams and solution designers explore a facility concept before commissioning detailed engineering.

## Users and jobs

- **Operations planner:** understand whether a proposed layout and operating plan can handle expected and peak demand.
- **Solution designer:** draw a concept, identify spatial conflicts and compare facility or process scenarios.
- **Product or finance lead:** see the operational assumptions behind indicative cost and throughput outputs.

Core job: “Given this building, equipment and demand, show me the implications and the assumptions I need to validate.”

## Scope shipped

1. Edit building outline, zones, walls, equipment, storage and annotations in the Design screen.
2. View the design as a 2D plan or 3D scene.
3. Derive space metrics and flag selected overlaps, clearance, route and boundary issues.
4. Estimate storage capacity, process staffing, dock requirements and costs.
5. Simulate a simplified, seeded multi-stage process and compare saved scenarios.
6. Save projects and versions in browser storage; import/export project data and export reports.

## Not in scope

Warehouse execution or inventory control; structural engineering; certified fire or life-safety design; legal compliance determinations; live integrations; multi-user editing; cloud persistence; guaranteed productivity forecasts.

## Product principles

- Keep the drawing and operating assumptions in one project model.
- Show units and identify defaults as sourced or assumed.
- Make user-entered values easy to change and compare.
- Treat warnings and outputs as prompts for review, not sign-off.
- Keep demo data synthetic and the app usable without credentials.

## Acceptance evidence

The project has 103 passing automated tests, passes TypeScript checking, and builds as a static Next.js application. The six screens and 2D/3D views exist in the interface. Video recording and print-to-scale have not been verified. See [testing](TESTING.md) and [roadmap](ROADMAP.md).
