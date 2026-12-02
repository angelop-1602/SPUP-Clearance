# Clearance homepage design review

- Reference is the supplied [Faculty Research Portfolio screenshot](image.png), 1912 × 948 image pixels including the scrollbar. Its CSS viewport and device scale were unspecified.
- Reviewed the homepage in Edge at the desktop window’s native width and in the 390 × 804 emulated viewport. The desktop rendering is recorded in the browser activity. The [mobile screenshot](ui-ux-evidence/homepage-reference-mobile.webp) was normalized from 780 × 1608 at 2× density.
- Both comparisons use the default landing state. The wide review compared the headline, logo and staff shortcut, spacing, button hierarchy, grid, and fade. The narrow review checked header wrapping, button stacking, and the route panel.

## Findings

- **Resolved.** The first implementation’s grid competed with text and controls. Reduced grid opacity and moved the fade lower. The updated mobile capture shows the tracking button above the transition.
- **Expected.** The title uses the portal’s existing Geist type with a bold, centered two-line headline. Title wrapping and font size adapt to the viewport. The green palette, crest, subtle grid, and white primary action carry over the reference’s design direction.
- **Expected.** The panel below the hero contains actual undergraduate, graduate, and staff links. The portal uses its own crest asset and concise clearance copy. Faculty metrics belong to the reference application.

## Validation

- Opened the submission shortcut in Edge and verified that it navigated to the academic-level section. The accessible document exposed tracking, both submission routes, coordinator lookup, and the administrator dashboard.
- Reviewed the development console during the viewport checks. The observed messages were React tooling and Fast Refresh output.
- Production build, lint, standalone TypeScript, and the four existing Node tests passed.

final result: passed
