"""Check physical balances independently of the declarative zone equations."""
import math

import pyomo.environ as pyo
import pytest

from examples.building_heat_pump.run import simulate
from multifidelity.model_language import get_variable


@pytest.mark.parametrize('fidelity', ['lumped', 'floors'])
def test_building_energy_and_water_loops(fidelity):
    model, _, _ = simulate(fidelity, nfe=24)
    def val(path, t):
        return pyo.value(get_variable(model, path)[t])
    names = ['building'] if fidelity == 'lumped' else ['floor_1', 'floor_2', 'floor_3']
    times = list(model.fs.time)
    for name in names:
        family = get_variable(model, name + '.thermal.temperature')
        assert family[times[0]].fixed
        assert all(not family[t].fixed for t in times[1:])
    for previous, t in zip(times, times[1:]):
        stored = sum(val(n+'.parameters.capacity', t) * (
            val(n+'.thermal.temperature', t)-val(n+'.thermal.temperature', previous)
        ) for n in names)
        loss = sum(val(n+'.parameters.loss_coefficient', t) * (
            val(n+'.thermal.temperature', t)-val(n+'.boundary.outdoor_temperature', t)
        ) for n in names)
        assert stored == pytest.approx((6000-loss)*(t-previous), abs=1e-5)
        assert sum(val(n+'.boundary.interzone_heat', t) for n in names) == pytest.approx(0, abs=1e-7)
        for side, duty in [('source', -4500), ('sink', 6000)]:
            flow = val('heat_pump.'+side+'_inlet.flow', t)
            delta_h = val('heat_pump.'+side+'_outlet.enthalpy', t)-val('heat_pump.'+side+'_inlet.enthalpy', t)
            assert flow*delta_h == pytest.approx(duty, abs=1e-6)
    if fidelity == 'floors':
        assert val('floor_1.thermal.temperature', times[-1]) > val('floor_3.thermal.temperature', times[-1])


def test_no_disturbance_holds_equilibrium():
    model, _, _ = simulate(cold_step=0, nfe=12)
    temperatures = get_variable(model, 'building.thermal.temperature')
    assert all(pyo.value(v) == pytest.approx(293.15, abs=1e-7) for v in temperatures.values())


def test_lumped_response_matches_continuous_limit():
    coarse, _, _ = simulate(nfe=48)
    fine, _, _ = simulate(nfe=96)
    exact = 288.15 + 5*math.exp(-400*14400/3e7)
    def final(model):
        return pyo.value(get_variable(model, 'building.thermal.temperature')[model.fs.time.last()])
    assert abs(final(fine)-exact) < abs(final(coarse)-exact) < 0.003
