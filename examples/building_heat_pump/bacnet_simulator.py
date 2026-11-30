"""Expose the lumped building model as a virtual BACnet/IP device."""

import asyncio
from math import isfinite

from idaes.core.solvers import get_solver
import pyomo.environ as pyo

from multifidelity.model_language import (
    ParameterDocument, ResourceDocument, apply_parameters, get_variable,
)

if __package__:
    from .run import HERE, dynamic_model, prepare_model
else:
    from run import HERE, dynamic_model, prepare_model

DEFAULT_DUTY_KW = 6.0
MAX_DUTY_KW = 12.0
TEMPERATURES = {
    "Indoor Temperature": "building.thermal.temperature",
    "Outdoor Temperature": "building.boundary.outdoor_temperature",
    "Supply Water Temperature": "heat_pump.sink_outlet_state.properties.temperature",
    "Return Water Temperature": "heat_pump.sink_inlet_state.properties.temperature",
}


class BuildingSimulator:
    """Reuse one backward-Euler interval, carrying the zone state between solves."""

    def __init__(self, step_seconds):
        model = self.model = dynamic_model("lumped", horizon=step_seconds, nfe=1)
        resources = ResourceDocument.load_json(HERE / "lumped_resources.json")
        parameters = ParameterDocument.load_json(HERE / "lumped_parameters.json")
        apply_parameters(model, parameters, resources)
        prepare_model(model)
        self.initial = model.fs.time.first()
        self.final = model.fs.time.last()
        self.temperatures = {
            name: get_variable(model, path) for name, path in TEMPERATURES.items()
        }
        self.zone_temperature = self.temperatures["Indoor Temperature"]
        self.power = get_variable(model, "heat_pump.power_model.parameters.electrical_power")
        self.cop = get_variable(model, "heat_pump.cop_model.parameters.cop")
        self.solver = get_solver("ipopt")

    def readings(self, time):
        return {name: pyo.value(family[time]) - 273.15
                for name, family in self.temperatures.items()}

    def solve_interval(self, duty_kw):
        if not isfinite(duty_kw) or not 0 <= duty_kw <= MAX_DUTY_KW:
            raise ValueError(f"Heating duty must be between 0 and {MAX_DUTY_KW} kW")
        for time in self.model.fs.time:
            self.power[time].fix(duty_kw * 1000 / pyo.value(self.cop[time]))
        result = self.solver.solve(self.model, load_solutions=False)
        pyo.assert_optimal_termination(result)
        self.model.solutions.load_from(result)

    def step(self, duty_kw):
        self.solve_interval(duty_kw)
        readings = self.readings(self.final)
        self.zone_temperature[self.initial].fix(pyo.value(self.zone_temperature[self.final]))
        return readings


async def serve(args, simulator):
    from bacpypes3.app import Application
    from bacpypes3.errors import PropertyError
    from bacpypes3.local.analog import AnalogInputObject, AnalogValueObject
    from bacpypes3.local.cmd import Commandable
    from bacpypes3.primitivedata import Null

    class HeatingDuty(Commandable, AnalogValueObject):
        async def write_property(self, attr, value, index=None, priority=None):
            if isinstance(attr, int):
                attr = self._property_identifier_class(attr).attr
            if attr != "presentValue":
                raise PropertyError("writeAccessDenied")
            if not isinstance(value, Null):
                duty = float(value)
                if not isfinite(duty) or not 0 <= duty <= MAX_DUTY_KW:
                    raise PropertyError("valueOutOfRange")
            await super().write_property(attr, value, index, priority)

    class TemperatureSensor(AnalogInputObject):
        async def write_property(self, attr, value, index=None, priority=None):
            raise PropertyError("writeAccessDenied")

    # Solve at the relinquish default and publish the starting state.
    await asyncio.to_thread(simulator.solve_interval, DEFAULT_DUTY_KW)
    app = Application.from_args(args)
    try:
        command = HeatingDuty(
            objectIdentifier=("analogValue", 1), objectName="Heat Pump Heating Duty",
            presentValue=DEFAULT_DUTY_KW, relinquishDefault=DEFAULT_DUTY_KW,
            units="kilowatts",
            statusFlags=[0, 0, 0, 0], covIncrement=0.1,
        )
        app.add_object(command)
        sensors = {}
        for instance, (name, value) in enumerate(
            simulator.readings(simulator.initial).items(), start=1
        ):
            sensor = TemperatureSensor(
                objectIdentifier=("analogInput", instance), objectName=name,
                presentValue=value, units="degreesCelsius", outOfService=False,
                statusFlags=[0, 0, 0, 0], covIncrement=0.1,
            )
            sensors[name] = sensor
            app.add_object(sensor)
        print(f"Serving BACnet/IP building device {args.instance} on {args.address}",
              flush=True)
        loop = asyncio.get_running_loop()
        deadline = loop.time()
        while True:
            deadline += args.step_seconds
            await asyncio.sleep(max(0, deadline - loop.time()))
            readings = await asyncio.to_thread(simulator.step, float(command.presentValue))
            for name, value in readings.items():
                sensors[name].presentValue = value
            # Drop missed wall-clock ticks instead of running unbounded catch-up.
            now = loop.time()
            if now >= deadline + args.step_seconds:
                deadline = now
    finally:
        app.close()


def main():
    try:
        from bacpypes3.argparse import SimpleArgumentParser
    except ImportError as error:
        raise SystemExit(
            f"Cannot load BACpypes3: {error}\nSee the example README for installation."
        ) from error
    parser = SimpleArgumentParser(description=__doc__)
    parser.set_defaults(address="127.0.0.1/8:47808", instance=310001,
                        name="Virtual Building", vendoridentifier=999)
    parser.add_argument("--step-seconds", type=float, default=5.0)
    args = parser.parse_args()
    if not isfinite(args.step_seconds) or args.step_seconds <= 0:
        parser.error("--step-seconds must be finite and positive")
    try:
        asyncio.run(serve(args, BuildingSimulator(args.step_seconds)))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
