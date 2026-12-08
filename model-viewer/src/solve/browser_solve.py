"""Build and solve one steady case inside Pyodide with the POUNCE solver.

The viewer's solve worker loads this module next to the multifidelity package.
`solve_case` takes and returns JSON text so nothing but strings crosses the
JavaScript boundary. It never raises for a modelling failure: the response
says which stage failed and why.
"""

import json
import os
import traceback

SOLVER_NAME = "pounce (wasm)"
# IDAES's Helmholtz external functions, compiled to a WebAssembly side module
# by model-viewer/wasm/build-helmholtz.sh. The worker writes it here.
HELMHOLTZ_LIBRARY = "/home/pyodide/.idaes/bin/general_helmholtz_external.so"


def enable_helmholtz():
    """Point IDAES and POUNCE at the WebAssembly Helmholtz library.

    IDAES looks the library up by name, and Pyomo's `find_library` knows no
    shared-library extension for emscripten, so the lookup fails even though
    the file loads. POUNCE finds it through AMPLFUNC, as Ipopt does; the
    in-process pyomo-pounce path does not set that variable itself.
    """
    if not os.path.exists(HELMHOLTZ_LIBRARY):
        return False
    import ctypes

    from idaes.models.properties.general_helmholtz import helmholtz_functions

    if helmholtz_functions._flib is None:
        ctypes.CDLL(HELMHOLTZ_LIBRARY)
        helmholtz_functions._flib = HELMHOLTZ_LIBRARY
    os.environ["AMPLFUNC"] = HELMHOLTZ_LIBRARY
    return True


class PounceSolver:
    """The solver object `initialize_model` expects, on POUNCE's in-process path.

    pyomo-pounce 0.20 loads a solution with `model.find_component(name)`, where
    the names are relative to the root model. For a sub-block, which is what
    bottom-up initialisation solves, every lookup misses and the solve reports
    optimal without changing a value. The solution is captured here and
    loaded through the root model instead.
    """

    name = "pounce"

    def solve(self, model, tee=False, options=None, **_ignored):
        from pyomo_pounce.sens import sens_solve

        captured = {}
        results = sens_solve(model, tee=tee, options=dict(options or {}), capture=captured)
        root = model.model()
        for name, value in zip(captured.get("var_names", ()), captured.get("x", ())):
            variable = root.find_component(name)
            if variable is not None:
                variable.set_value(float(value), skip_validation=True)
        return results


def _stage_summary(result):
    return [{"model_path": stage.model_path, "status": stage.status,
             "solver_termination": stage.solver_termination, "error": stage.error}
            for stage in result.stages]


def solve_case(request_text):
    """Solve `{block_id, model_document, resources, parameters?}`.

    Saved parameters are reused when given; otherwise they are selected from
    the resources in trust order. Returns `{ok, stage, error?, workspace?,
    selection?, initialization?, degrees_of_freedom?}` as JSON text.
    """
    response = {"ok": False, "stage": "load"}
    try:
        from idaes.core.util.model_statistics import degrees_of_freedom
        from pyomo.opt import check_optimal_termination

        from multifidelity.model_language import (
            BlockRegistry, ModelDocument, ParameterDocument, ResourceDocument,
            apply_parameters, build_model, export_workspace, initialize_model,
            register_standard_providers, select_parameters,
        )

        enable_helmholtz()
        request = json.loads(request_text)
        document = ModelDocument.model_validate(request["model_document"])
        resources = ResourceDocument.model_validate(request.get("resources") or [])

        response["stage"] = "build"
        registry = BlockRegistry()
        register_standard_providers(registry)
        model = build_model(request["block_id"], document, registry=registry)

        response["stage"] = "parameters"
        saved = request.get("parameters")
        if saved and saved.get("parameters"):
            parameters = ParameterDocument.model_validate(saved)
            response["selection"] = {"source": "saved"}
        else:
            selection = select_parameters(model, resources)
            parameters = selection.parameters
            response["selection"] = {
                "source": "selected", "complete": selection.complete,
                "skipped": {d["record_tag"]: d["reason"]
                            for d in selection.decisions if not d["selected"]},
            }
            if not selection.complete:
                raise ValueError("The resources do not fully specify this model. "
                                 "Add records for the remaining inputs, then solve again.")
        apply_parameters(model, parameters, resources)
        dof = degrees_of_freedom(model)
        response["degrees_of_freedom"] = dof
        if dof != 0:
            raise ValueError(f"Expected zero degrees of freedom after applying parameters, got {dof}.")

        response["stage"] = "initialize"
        solver = PounceSolver()
        initialization = initialize_model(model, solver=solver, resources=resources,
                                          parameters=parameters)
        response["initialization"] = {"success": initialization.success,
                                      "stages": _stage_summary(initialization)}

        response["stage"] = "solve"
        results = solver.solve(model, tee=True)
        optimal = check_optimal_termination(results)
        termination = str(results.solver.termination_condition)

        response["stage"] = "export"
        workspace = json.loads(export_workspace(
            model, resources, status="optimal" if optimal else "failed",
            solver=SOLVER_NAME, termination_condition=termination,
            parameters=parameters).model_dump_json())
        if workspace.get("feeds") is None:
            workspace.pop("feeds", None)
        response.update(ok=optimal, stage="done", workspace=workspace,
                        termination_condition=termination)
        if not optimal:
            response["error"] = f"POUNCE stopped with termination condition: {termination}."
    except Exception as error:  # reported to the page, with the stage that failed
        response["error"] = f"{type(error).__name__}: {error}"
        response["traceback"] = traceback.format_exc()
    return json.dumps(response)
