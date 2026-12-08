# Model explorer

Separate React Flow app for the JSON model language. It is read-only apart from [solving in the browser](#solve-in-browser). From this directory:

```bash
npm install
npm run dev
```

Open the URL printed by Vite (normally http://localhost:5173). `npm run build`
creates a standalone static site in `dist`; `npm run preview` serves that build.
`npm test` verifies graph construction against the real block registry.

The registry is loaded directly from `../src/multifidelity/model_language/blocks/*.json`.
Select any definition and one of its alternative formulations. Click a child block
to drill down; breadcrumb buttons return to ancestors. Each level remembers its
formulation selection. Generic arguments propagate through concrete wrappers;
opening a generic definition directly displays its required interface and a warning
for unbound children. This browses definitions, rather than loading model
selection documents or constructing solver objects.

Input/output structs list all variables and units. Child model nodes expose their
structs and variable handles. Teal arrows represent named struct connections;
purple arrows join referenced variables to equations and equations to their
`determines` targets. These arrows describe declarations, not a numerical solve
order or proof of solvability. Click constraints or edges for details, drag nodes,
pan/zoom, and use the minimap and fit-view control to navigate larger graphs.
Click a struct header to collapse its variables, or the model's Structs toggle to
collapse its entire interface list. Links remain attached to the collapsed header;
expanding restores their individual variable endpoints. These toggles do not open
the child block; click its model header to drill down.

React Flow handles follow the [official handle API](https://reactflow.dev/learn/customization/handles).

Indexed/dynamic definitions are displayed at variable-family level: `flow[time]`
(or ordered multiple dimensions) appears on variable rows and in the sidebar.
Equation links retain authored subscripts such as `[t, j]` but connect to the
corresponding family port. Detailed equations display `for_each` loop bindings.
Derivative declarations appear as constraint nodes labelled DERIVATIVE, connecting
state/rate families according to their `determines` declaration. Their full
metadata is available on click. The sidebar lists index domains and child-to-parent
domain bindings when drilling down. The viewer does not expand numerical domain
members, simulate trajectories, or choose steady/dynamic solver modes.

See the [model-language glossary](../src/multifidelity/model_language/terminology.md) for the shared terminology.

Dragged node positions (including group moves) are saved in browser local storage
per model definition ID, formulation, and Summary/Detailed view. Opening the same
model through another parent or alias reuses its layout. Positions survive page
reloads; newly added nodes retain their automatic positions. Storage is local to
this browser and site origin. Summary rotations and flips are saved alongside positions.

### Sheet view

**Sheet** (next to Summary and Detailed) shows the selected formulation as a
spreadsheet. Each lettered column has name, value and equation sub-columns.
Column A holds the block's input structs, the last column its output structs,
and child blocks sit between them as cards showing only their public structs.
A struct is marked by a bar down the left of its variables.

Each equation appears on the variable it `determines`. A child's outputs read
"(determined by child)", and outputs of an external formulation read "External"
(click for the provider and dependencies). A connected struct collapses to one `≡` row, and outputs
copied from a child show `≡ child.struct.variable`. When you open a child (click
its card title or **Open ›**), inputs show the connection or equation in the
parent that supplies them. Child variables that the parent never references are
hidden behind each card's **+n unused** button.

Values come from the loaded results snapshot, or else a resource preview. A
time-indexed value shows a sparkline of the series and its last value; click it
for the full chart. Drag a card by its header to move it. Cards snap to whole
cells, push overlapping cards down, and dropping one to the right of the last
models column adds a column. Layouts are stored per block definition and
formulation in browser storage; **Reset layout** restores the default.
Solve-block shading and structural diagnostics are not shown yet.

### Resource overlays

Open **Resource** (or **Choose resources** in the sidebar) and drop an
resources-record JSON array onto its upload area, or choose a `.json` file.
The file attaches to the selected root definition, with paths relative to that
root. Switching roots keeps each root's file separate. Uploaded resources and
new records are saved in browser local storage and restored after reloading. Replace/Clear controls manage the active overlay.

Detailed variable rows show the highest-trust record's preview in its original
unit, with a count of alternatives. Clicking opens all candidate records, their
resource type, trust, uncertainty, full values and the model's declared unit. Ties
use record tag order. Summary model sidebar rows show the same previews. These
are resources records, not computed values or selected parameters, and
values do not propagate along connections. Series show sample counts or array
shape; no time coordinates are inferred. Paths preserve occurrence aliases when
exploring children, independently of shared layout storage. Unmatched paths are
listed; paths found in another alternative remain available when browsing it.

Loading validates record structure, unique IDs, finite scalar/rectangular numeric
values and metadata. It does not validate physical applicability, convert units,
check series against a solver grid, or apply `parameters.json` selections.

### Choosing a model

Open **Model** (or **Choose model** in the sidebar) to choose
formulations recursively for the selected root. The live summary groups remaining
input families by block occurrence and struct, excluding child inputs supplied by
parent equations or struct connections. Partially supplied structs list only their
remaining fields. Derivative initial-state families are listed separately.

Changing a formulation replaces that occurrence's subtree with default choices
for its newly selected children; siblings are preserved. Expand nested blocks to
change deeper choices. **View diagram** opens that occurrence using its selected
formulation. In the sidebar preview selector, the model choice is bold
and marked `(model_document)`. Other formulations can be previewed without editing
the model; **View selected model** returns to the chosen tree.

Upload/drop an existing model against the matching root, or download the
current choices as JSON. Documents contain `formulation` and recursive `subblocks`
only (the root block ID is deliberately not embedded, matching the Python API).
Malformed or incompatible uploads leave current choices unchanged. Incomplete
choices, unresolved generics and declaration coverage errors block export.
Model choices are saved per root in browser local storage and restored
across reloads; download keeps a portable copy. Layouts and resources overlays remain separate.

Input summaries follow the backend's declaration-coverage rules, including external
feeds' public interfaces. They do not compile equation expressions, establish
unit/generic compatibility or prove mathematical solvability. Final builds still
perform the backend's complete validation.

### Resource table and new records

The **Resource** tab uses the same per-root document as the diagram overlay.
Upload a document in that tab, filter the table by path/tag/source/
unit, and expand series rows to inspect full arrays. Every candidate remains a
separate row; the Preview badge follows trust rank and tag ordering. Path status
indicates whether a variable is in the chosen model, another available
formulation, or unmatched.

Use **Add resources record** to add a unique tag, root-relative variable
path, source type, constant or JSON numeric array, unit, optional uncertainty and
trust rank. Variable-path suggestions come from the selected model;
a recognized path initially suggests its declared unit, which can be overridden.
Unknown paths are allowed and marked unmatched. Additions validate the complete
document atomically and immediately update diagram previews. No units are converted,
no values propagated and no solver parameters applied. Download the resources
JSON to save the updated document. Changes are saved in browser local storage and do not modify the uploaded source
file.

### Results snapshots

The **Results** tab accepts the version 1 `ResultsDocument` JSON format exported
by Python. Drop a file or choose it; its model ID selects the root. Results are
saved per root in browser local storage, separately from resource documents. Replace,
Clear and Download controls manage the snapshot without modifying the source
file. Invalid uploads leave the current snapshot intact.

The tab shows run identity/time, the saved model, solve status and
termination, and a searchable table of every public variable family. Each value
has units, explicit index coordinates and export-time fixed/free state. Indexed
families expand to their full entries; unavailable values show `unset` or
`nonfinite`. A failed/not-solved snapshot is labelled as unconverged. Solver
status does not establish physical applicability of an operating point.

If the saved model differs from the current choice, the tab offers
**Use saved model**. Diagram previews stay hidden until the selections
match, and are also hidden when previewing another formulation. Matching diagram
rows show the saved value and units in blue when no green resources value is
shown. Where both are available, show only the green value, preferring the record
selected by the saved parameters over an unselected alternative. Clicking a
result opens its coordinate/value/fixity details. Solve
status is available in the tooltip and Results tab rather than repeated on each
row. No values are propagated or units converted.

Use `examples/steam_generating_heat_pump_system/results.json` for a complete
SGHP snapshot. `attempt_*_result.json` files contain diagnostic reports, which are distinct
from result documents. Current-registry path checks identify unmatched paths;
they do not prove that model definitions are identical to those used for the run.


Model, resources and results documents persist separately by root block,
including uploaded filenames and resources additions. Reloading also reopens the
last root block. Clearing resources or results removes its stored copy. Storage
is local to this browser and site origin; download JSON for portable backups.
Invalid stored documents are skipped with a message, and full or disabled storage
reports that the current document could not be saved. Incomplete model
drafts can be restored and completed in the editor.

### Open/save a workspace

**Open workspace** in the sidebar's model controls accepts one JSON bundle with
exactly `model_document`, `resources`, and `results`. It validates all three
before applying them, selects the root using the results snapshot's existing
`block_id`, and replaces the three documents for that root. Invalid or unknown-model
bundles leave the current case unchanged. The existing local-storage persistence
then saves each document as usual.

**Save workspace** downloads those three contents in one file, provided the results
match the selected model. Resource can be an empty record array. No
extra model/root field, model definitions, layout positions, rotations, flips,
current view or navigation state is included. Opening a bundle leaves local diagram
preferences intact. Individual file uploads/downloads remain available in their
tabs. Python can produce the identical format using `export_workspace` or
`WorkspaceDocument.from_results`; see the SGHP example's workspace files.

### Replacement feedback arrows

When matching results and resources are loaded, saved replacement pairs appear
as dotted orange arrows with open arrowheads in both diagram views. The arrow runs from the fixed
variable toward the canonical input it replaces. Descendant variables attach to
their containing visible model until you drill down; internal pairs form feedback
loops on that model. In summary view, replacement ports use the top and bottom
faces, perpendicular to the process inlet/outlet faces; this formulation is
preserved when a unit is flipped or rotated. Click an arrow to inspect both full paths and the selected
resources-record tag. These annotations do not change the process layout.

The Results table has a **Replaces input** column for fixed variables, using the
same saved pairs. Direct canonical fixes show **Direct input**; missing metadata
shows **Not recorded**. Initial conditions remain a separate scope. Load the
matching resource document (or a complete workspace) to resolve parameter tags
to fixed variable paths. Arrows require saved replacement pairs; missing pairs
are displayed as missing metadata rather than inferred from numerical values.

### Dynamic trajectories

For a matching dynamic results snapshot (including one opened from a workspace),
select a model in Summary to see charts below its time-indexed struct variables
in the left sidebar. Selecting a struct in Detailed also shows its variable charts.
Charts use actual saved time coordinates and the snapshot's time unit, rather
than assuming equal sample spacing. Scalars retain their normal value display.
Hover over a chart or focus it and use Left/Right/Home/End to inspect values and
export-time fixity. Missing values leave gaps; a flat series remains visible.
Families with additional dimensions provide a selector for each coordinate
combination. Model domain declarations identify the time axis, including locally
renamed time domains. No interpolation, solving or unit conversion is performed.
Expanded variable details in Results include the same chart. The selected-model
sidebar labels the saved snapshot status; failed snapshots remain failed.

The canvas uses a shared semantic palette: saturated teal for input interfaces,
neutral slate for blocks, violet for constraints, and muted blue for outputs.
In detailed view, input variable rows have teal accents and pale teal backgrounds;
output rows have muted blue accents and white backgrounds. Struct titles stay neutral. Green value badges identify
supplied resources; muted blue badges identify solved values, independently of
interface direction. Connections are blue with filled arrowheads, equation
references are violet with filled arrowheads, and replacements are orange with
open arrowheads and dotted lines. The legend and minimap share the node palette.

The canvas **Show arrows** controls independently toggle connections, constraint
dependencies (including `determines` arrows), and replacements. Their settings
are saved in browser local storage and shared across blocks and diagram views.
Hiding arrows preserves node layout, orientations, and port positions.

### Feeds

The **Feeds** tab loads a `FeedDocument`: an object with a `feeds` array. Each
entry contains an instance `name`, registered plugin `provider_type`, and JSON
`config`. It displays configured instances and provides a configuration editor.

The viewer checks JSON structure and unique instance names. Python resolves
plugin names through `FeedRegistry` and validates typed settings when
`registry.create_feeds(document)` constructs runtime feeds. Tags are discovered
by `get_tags()` in Python and are not stored in the document. The viewer never
imports or executes connector code.

Settings persist per root block and can be downloaded or included in a workspace's
optional `feeds` field. Opening a workspace restores its feed document, or clears
it when `feeds` is absent. Output channels and frontend execution are not included.

### Solve in browser

**Solve in browser** (under the workspace buttons) builds the selected root
model with the loaded resources, solves it and loads the values as results.
Everything runs in a web worker in the tab: [Pyodide](https://pyodide.org)
runs CPython with Pyomo, IDAES and this repository's `multifidelity` package,
and [POUNCE](https://github.com/jkitchin/pounce), a Rust port of Ipopt compiled
to WebAssembly, is the solver. The first run downloads about 40 MB of runtime
from jsDelivr and PyPI, which the browser then caches. The model is not uploaded.

The solve follows `src/solve/browser_solve.py`: build a steady model, apply
parameters, check for zero degrees of freedom, run `initialize_model`, solve
the whole model, then export a workspace. Parameters saved with the loaded
results are reused when they belong to the current model selection; untick
**Reuse parameters from loaded results** to select them from the resources
in trust order instead. An unconverged solve still loads its values, marked
as failed.

Limits:

- Steady models only. Dynamic cases need a time grid and case-specific
  seeding that the generic driver does not do.
- Helmholtz property blocks work through a WebAssembly build of IDAES's
  external functions (see below). `examples/ice_maker/workspace.json` solves
  and matches its saved IPOPT results. The steam generating heat pump
  workspaces build and iterate but do not converge with this generic recipe;
  they do not converge with it under native IPOPT either, because those cases
  rely on the staged scripts in their example folder.
- No custom Python providers beyond the bundled standard ones.
- `src/solve/versions.js` pins Pyodide, Pyomo, IDAES and pyomo-pounce.
  `public/wheels/` holds the POUNCE wheel from the POUNCE repository
  (`crates/pounce-wasm/web-python/wheels`, EPL-2.0), which is built for that
  one Pyodide release. Change them together.
- Pyodide runs Python 3.13, so the `multifidelity` package must stay
  importable there even though the project targets 3.14.

#### Helmholtz in WebAssembly

IDAES evaluates Helmholtz properties in a compiled library of AMPL external
functions, `general_helmholtz_external.so`. `public/wasm/` holds that library
built as an emscripten side module, so Pyodide can load it: IDAES through
`ctypes`, and POUNCE through `AMPLFUNC`, the same way Ipopt does natively.
`ahuora_property_packages` itself is pure Python and is installed from the
`ahuora-compounds` wheel that `uv.lock` pins.

Rebuild it with Docker:

```bash
wasm/build-helmholtz.sh
```

The script compiles the AMPL solver library and the `general_helmholtz` sources
from idaes-ext 3.4.2 (the binary release idaes-pse 2.8.0 expects) with
emscripten 4.0.9, the version Pyodide 0.28.3 was built with. The equation of
state data files come from the idaes-pse wheel. The library combines IDAES,
AMPL solver library and Boost code, each under its own permissive licence.
