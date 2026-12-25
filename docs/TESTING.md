# Testing

## Automated checks

```bash
npm run typecheck
npm test
npm run build
```

The current clean checkout passes TypeScript checking, all 103 Vitest tests across 11 files, and the Next.js production build.

Coverage includes polygon geometry, walls, rack and space calculations, route and layout checks, bulk arrangements, planning formulas, saved-library behaviour, the demo model and simulator calculations. Simulator tests compare selected M/M/c cases with Erlang C waiting time.

## Manual checks before a release

- Open the Design screen and check both 2D and 3D views.
- Visit Capacity, Workforce, Simulate, Finance and Compare.
- Save a project, reload the browser and confirm it reopens.
- Export and re-import a project file; inspect XLSX and PDF outputs.
- Check a narrow viewport and a current supported browser.
- Capture release screenshots from the actual application.
- Test the 3D tour/video recording and print-to-scale separately; neither was verified for this publication pass.

## Meaning of a passing suite

Passing tests show that covered calculations and behaviours match their test cases. They are not a certification of compliance, physical design, operational forecast accuracy or all browser interactions.
