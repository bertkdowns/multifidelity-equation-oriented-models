"""Water-to-water heat pump and lumped/per-floor building thermal dynamics."""
import argparse
from pathlib import Path

import pyomo.environ as pyo
from idaes.core.solvers import get_solver
from pyomo.util.check_units import assert_units_consistent

from multifidelity.model_language import (
    ParameterDocument, ResourceDocument, apply_parameters, build_model,
    export_workspace, get_variable,
)

HERE = Path(__file__).parent


def dynamic_model(fidelity, *, horizon, nfe):
    model = build_model('building_heat_pump_system', HERE / f'{fidelity}.json',
                        mode='dynamic', domain_values={'time': [0, horizon]})
    pyo.TransformationFactory('dae.finite_difference').apply_to(
        model, wrt=model.fs.time, nfe=nfe, scheme='BACKWARD')
    return model


def prepare_model(model):
    from multifidelity.model_language.standard.initialization import seed_affine_state
    blocks = model.fs.root.formulation.blocks
    for name in ('source_inlet_state', 'source_outlet_state',
                 'sink_inlet_state', 'sink_outlet_state'):
        seed_affine_state(getattr(blocks.heat_pump.formulation.blocks, name),
                          200000, 150000)
    seed_affine_state(blocks.supply_state, 200000, 150000)
    assert_units_consistent(model)


def simulate(fidelity='lumped', *, nfe=48, cold_step=5):
    """Six hours, outdoor cooling after two hours; power and COP held constant."""
    model = dynamic_model(fidelity, horizon=21600, nfe=nfe)
    resources = ResourceDocument.load_json(HERE / f'{fidelity}_resources.json')
    # Make the disturbance part of the resource document exported with the run.
    records = []
    for record in resources.records:
        if record.tag.endswith('_outdoors'):
            record = type(record).model_validate({**record.model_dump(), 'type': 'series', 'value': [
                278.15 - (cold_step if t > 7200 else 0) for t in model.fs.time
            ]})
        records.append(record)
    resources = ResourceDocument(records)
    parameters = ParameterDocument.load_json(HERE / f'{fidelity}_parameters.json')
    apply_parameters(model, parameters, resources)
    prepare_model(model)
    pyo.assert_optimal_termination(get_solver('ipopt').solve(model))
    return model, resources, parameters


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fidelity', choices=['lumped', 'floors'], default='lumped')
    parser.add_argument('--nfe', type=int, default=48)
    args = parser.parse_args()
    model, resources, parameters = simulate(args.fidelity, nfe=args.nfe)
    export_workspace(model, resources, parameters=parameters, status='optimal',
                     solver='ipopt').write_json(HERE / f'{args.fidelity}_workspace.json')
    names = ['building'] if args.fidelity == 'lumped' else ['floor_1', 'floor_2', 'floor_3']
    for name in names:
        temperature = get_variable(model, f'{name}.thermal.temperature')
        print(f'{name}: {pyo.value(temperature[model.fs.time.last()])-273.15:.3f} °C')


if __name__ == '__main__':
    main()
