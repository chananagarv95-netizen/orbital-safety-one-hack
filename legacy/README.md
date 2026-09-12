# Legacy — kept deliberately, not shipped

Source from the earlier optical-tracking project that this product was built
out of. None of it is reachable from any page, so none of it reaches a user or
a bundle, but it is retained because parts of it are still useful reference:
the earlier Three.js renderer, its world modules, and the tracking simulation.

It lives outside `src/` so that it neither compiles nor ships, and `legacy/` is
excluded in `tsconfig.json` — these files import paths that no longer exist and
would not typecheck in place.

To consult something here, read it. To bring something back, copy it into
`src/` and fix its imports; do not add `legacy/` back to the build.
